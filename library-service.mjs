import {mkdir,readFile,writeFile,readdir,rename,rm,stat,open} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';

const MAX_AUDIO=256*1024*1024,MAX_METADATA=8*1024*1024;
const failure=(message,status=400)=>Object.assign(new Error(message),{status});
function validResult(result){
  if(!result||typeof result.source!=='string'||result.source.length>2000||!Number.isFinite(result.duration)||result.duration<=0||result.duration>1800||!Array.isArray(result.chords)||!result.chords.length||result.chords.length>100000)throw failure('Data chord tidak valid.');
  for(const chord of result.chords)if(typeof chord.chord!=='string'||chord.chord.length>32||!Number.isFinite(chord.time)||chord.time<0||chord.time>result.duration+.1||!Number.isFinite(chord.duration)||chord.duration<0||chord.duration>result.duration+.1)throw failure('Segmen chord tidak valid.');
}
const send=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};

export function createLibraryHandler(directory){
  const queues=new Map();
  const folder=id=>path.join(directory,createHash('sha256').update(id).digest('hex'));
  async function read(id){try{return JSON.parse(await readFile(path.join(folder(id),'record.json'),'utf8'));}catch(error){if(error.code==='ENOENT')return null;throw error;}}
  async function commit(record){
    const dir=folder(record.id);await mkdir(dir,{recursive:true});
    const temp=path.join(dir,`record-${randomUUID()}.tmp`);
    try{await writeFile(temp,JSON.stringify(record));await rename(temp,path.join(dir,'record.json'));}finally{await rm(temp,{force:true});}
  }
  function locked(id,action){
    const next=(queues.get(id)||Promise.resolve()).catch(()=>{}).then(action);queues.set(id,next);
    return next.finally(()=>{if(queues.get(id)===next)queues.delete(id);});
  }
  const publicRecord=record=>({id:record.id,title:record.title,created:record.created,updated:record.updated,result:record.result,audio:record.audioFile?`/api/library/song/${encodeURIComponent(record.id)}/audio`:null,audioType:record.audioType,audioSize:record.audioSize});
  async function list(){
    await mkdir(directory,{recursive:true});const records=[];
    for(const name of await readdir(directory)){
      if(!/^[a-f0-9]{64}$/.test(name))continue;
      try{const record=JSON.parse(await readFile(path.join(directory,name,'record.json'),'utf8'));if(!record.deleted)records.push(record);}catch(error){if(error.code!=='ENOENT')throw error;}
    }
    return records.sort((a,b)=>b.updated-a.updated);
  }
  async function receive(req,id){
    const dir=folder(id);await mkdir(dir,{recursive:true});
    const temp=path.join(dir,`upload-${randomUUID()}.tmp`);let file;
    let prefix=Buffer.alloc(0),remaining=null,parts=[],metadata,audioSize=0;
    const hash=createHash('sha256');
    try{
      for await(let chunk of req){
        if(remaining===null){const take=Math.min(4-prefix.length,chunk.length);prefix=Buffer.concat([prefix,chunk.subarray(0,take)]);chunk=chunk.subarray(take);if(prefix.length<4)continue;remaining=prefix.readUInt32BE();if(!remaining||remaining>MAX_METADATA)throw failure('Metadata terlalu besar.',413);}
        if(remaining>0){const take=Math.min(remaining,chunk.length);parts.push(chunk.subarray(0,take));remaining-=take;chunk=chunk.subarray(take);if(remaining)continue;metadata=JSON.parse(Buffer.concat(parts).toString('utf8'));parts=[];validResult(metadata.result);if(metadata.id!==id)throw failure('ID tidak cocok.');}
        if(chunk.length){if(!metadata.hasAudio)throw failure('Audio tidak diharapkan.');audioSize+=chunk.length;if(audioSize>MAX_AUDIO)throw failure('Audio maksimal 256 MB.',413);file??=await open(temp,'wx');hash.update(chunk);await file.writeFile(chunk);}
      }
      if(!metadata||remaining||Boolean(metadata.hasAudio)!==Boolean(audioSize))throw failure('Upload belum lengkap.');
      if(file){await file.sync();await file.close();file=null;}
      return {metadata,temp,audioSize,audioHash:hash.digest('hex')};
    }catch(error){await file?.close();await rm(temp,{force:true});throw error;}
  }
  return async function handleLibrary(req,res,url){
    if(!url.pathname.startsWith('/api/library'))return false;
    try{
      if(url.pathname==='/api/library'&&req.method==='GET'){
        const records=await list();const key=url.searchParams.get('source');
        send(res,200,{songs:(key?records.filter(r=>r.result.sourceIdentity?.key===key):records).map(publicRecord)});return true;
      }
      const match=/^\/api\/library\/song\/(.+?)(\/audio)?$/.exec(url.pathname);
      if(!match){send(res,404,{error:'Endpoint Library tidak ditemukan.'});return true;}
      const id=decodeURIComponent(match[1]);if(!id||id.length>512)throw failure('ID tidak valid.');
      if(match[2]&&(req.method==='GET'||req.method==='HEAD')){
        const record=await read(id);if(!record||record.deleted||!record.audioFile)throw failure('Audio tidak ditemukan.',404);
        const file=path.join(folder(id),record.audioFile),info=await stat(file);let start=0,end=info.size-1,status=200;
        const headers={'Content-Type':record.audioType||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':'no-store'};
        if(req.headers.range){const range=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);if(!range||(!range[1]&&!range[2]))throw failure('Range tidak valid.',416);if(range[1]){start=Number(range[1]);if(range[2])end=Math.min(end,Number(range[2]));}else start=Math.max(0,info.size-Number(range[2]));if(start>end||start>=info.size)throw failure('Range di luar audio.',416);headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;status=206;}
        headers['Content-Length']=end-start+1;res.writeHead(status,headers);if(req.method==='HEAD')res.end();else await pipeline(createReadStream(file,{start,end}),res);return true;
      }
      if(match[2])throw failure('Metode tidak diizinkan.',405);
      if(req.method==='HEAD'){res.writeHead((await read(id))?204:404,{'Cache-Control':'no-store'});res.end();return true;}
      if(req.method==='GET'){const record=await read(id);if(!record||record.deleted)throw failure('Lagu tidak ditemukan.',404);send(res,200,publicRecord(record));return true;}
      if(req.method==='DELETE'){
        await locked(id,async()=>{const record=await read(id);if(record)await commit({...record,deleted:true,deletedAt:Date.now()});});send(res,200,{ok:true});return true;
      }
      if(req.method==='PUT'){
        if(req.headers['content-type']!=='application/x-ruang-nada-song')throw failure('Format upload Library tidak didukung.',415);
        if(Number(req.headers['content-length'])>MAX_AUDIO+MAX_METADATA+4)throw failure('Upload terlalu besar.',413);
        const upload=await receive(req,id);
        try{
          const response=await locked(id,async()=>{
            const previous=await read(id);
            // A browser migration must never overwrite a project edit or revive a deletion.
            if(url.searchParams.get('import')==='1'&&previous)return previous.deleted?{skipped:true}:publicRecord(previous);
            let audioFile=previous?.audioFile||null;
            if(upload.audioSize){audioFile=`audio-${upload.audioHash}.bin`;const target=path.join(folder(id),audioFile);try{await stat(target);}catch(error){if(error.code!=='ENOENT')throw error;await rename(upload.temp,target);}}
            const stamp=Date.now(),metadata=upload.metadata;
            const record={id,title:metadata.result.source,created:previous?.created||(Number.isFinite(metadata.created)?metadata.created:stamp),updated:stamp,result:metadata.result,audioFile,audioType:upload.audioSize?(String(metadata.audioType||'application/octet-stream').match(/^(audio|video)\/[a-zA-Z0-9.+-]+$/)?.[0]||'application/octet-stream'):previous?.audioType,audioSize:upload.audioSize||previous?.audioSize||0};
            await commit(record);
            // Old audio is retained for recovery; content-addressed filenames avoid copies on reanalysis.
            return publicRecord(record);
          });send(res,200,response);
        }finally{await rm(upload.temp,{force:true});}
        return true;
      }
      throw failure('Metode tidak diizinkan.',405);
    }catch(error){if(!res.headersSent)send(res,error.status||500,{error:error.status?error.message:'Library project tidak dapat dibaca atau disimpan.'});else res.end();return true;}
  };
}
