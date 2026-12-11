import {createReadStream,createWriteStream,existsSync} from 'node:fs';
import {mkdir,stat,readdir,rm,readFile,writeFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import ffmpeg from 'ffmpeg-static';
export const ROOT=path.dirname(fileURLToPath(import.meta.url));
export const PYTHON=path.join(ROOT,'.venv',process.platform==='win32'?'Scripts/python.exe':'bin/python');
const jobs=new Map();
export async function restoreMediaJobs(){
  const directory=path.join(ROOT,'.cache','vocals');
  await mkdir(directory,{recursive:true});
  for(const name of await readdir(directory)){
    if(!/^[\da-f-]{36}$/.test(name))continue;
    const jobDirectory=path.join(directory,name);
    try{
      const info=await stat(jobDirectory);
      if(Date.now()-info.mtimeMs>7200_000){await rm(jobDirectory,{recursive:true,force:true});continue;}
      const saved=JSON.parse(await readFile(path.join(jobDirectory,'job.json'),'utf8'));
      if(saved.id!==name||saved.status!=='complete'||!Number.isFinite(saved.created)||Date.now()-saved.created>7200_000)continue;
      if(!['source','instrumental','vocals'].every(stem=>existsSync(path.join(jobDirectory,stem+'.wav'))))continue;
      jobs.set(name,{...saved,directory:jobDirectory,abort:new AbortController()});
    }catch{/* Incomplete jobs never masquerade as successful output after restart. */}
  }
}
const MAX_BYTES=256*1024*1024;
export function sendJSON(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
export function execute(binary,args,{signal,onText,timeout=180000,env={}}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(binary,args,{windowsHide:true,shell:false,signal,env:{...process.env,...env}});
    let output='',error='';
    const timer=setTimeout(()=>child.kill(),timeout);
    child.stdout.on('data',data=>{const text=data.toString();output=(output+text).slice(-2_000_000);onText?.(text);});
    child.stderr.on('data',data=>{const text=data.toString();error=(error+text).slice(-10000);onText?.(text);});
    child.on('error',err=>{clearTimeout(timer);reject(err);});
    child.on('close',code=>{clearTimeout(timer);if(code===0)resolve({output,error});else reject(new Error(error||`Proses berhenti (${code}).`));});
  });
}
export async function normalize(input,output,{signal,seconds=1800,start=0,duration,maxOutput=1800,pcm=false}={}){
  const probe=await execute(ffmpeg,['-hide_banner','-i',input,'-t','0','-vn','-f','null','-'],{signal});
  const match=/Duration: (\d+):(\d+):(\d+\.\d+)/.exec(probe.error);
  if(!match)throw new Error('Durasi audio tidak terbaca. Coba file MP3, WAV, atau MP4 yang valid.');
  const total=Number(match[1])*3600+Number(match[2])*60+Number(match[3]);
  if(!Number.isFinite(total)||total<=0||total>seconds)throw new Error(`Durasi maksimal ${seconds/60} menit.`);
  if(!Number.isFinite(start)||start<0||start>=total)throw new Error('Waktu mulai berada di luar audio.');
  const length=duration??total-start;
  if(!Number.isFinite(length)||length<=0||length>total-start+.1)throw new Error('Rentang audio tidak valid.');
  if(length>maxOutput)throw new Error(`Pilih cuplikan maksimal ${maxOutput/60} menit.`);
  await execute(ffmpeg,['-y','-v','error','-ss',String(start),'-i',input,'-t',String(length),'-vn','-ac','2','-ar','44100',...(pcm?['-c:a','pcm_s16le']:['-c:a','aac','-b:a','128k']),output],{signal});
  return {duration:length,sourceDuration:total};
}
async function receive(req,target){
  if(Number(req.headers['content-length'])>MAX_BYTES)throw new Error('Ukuran file maksimal 256 MB.');
  let count=0;
  const limit=new Transform({transform(chunk,_encoding,callback){count+=chunk.length;callback(count>MAX_BYTES?new Error('Ukuran file maksimal 256 MB.'):null,chunk);}});
  await pipeline(req,limit,createWriteStream(target));
  if(!count)throw new Error('File kosong.');
}
export async function streamFile(req,res,file,type,download){
  const info=await stat(file), headers={'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'no-store'};
  if(download)headers['Content-Disposition']=`attachment; filename="${download}"`;
  const range=req.headers.range;
  let start=0,end=info.size-1,status=200;
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    if(!match||(!match[1]&&!match[2])){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return;}
    if(!match[1])start=Math.max(0,info.size-Number(match[2]));
    else {start=Number(match[1]);end=match[2]?Math.min(end,Number(match[2])):end;}
    if(start>end||start>=info.size){res.writeHead(416,{'Content-Range':`bytes */${info.size}`});res.end();return;}
    headers['Content-Range']=`bytes ${start}-${end}/${info.size}`;status=206;
  }
  headers['Content-Length']=end-start+1;res.writeHead(status,headers);
  await pipeline(createReadStream(file,{start,end}),res);
}
function publicJob(job){return {id:job.id,status:job.status,stage:job.stage,progress:job.progress,error:job.error,duration:job.duration,elapsed:Math.round((Date.now()-job.created)/1000),outputs:job.status==='complete'?{instrumental:`/api/vocal-jobs/${job.id}/instrumental.wav`,vocals:`/api/vocal-jobs/${job.id}/vocals.wav`,original:`/api/vocal-jobs/${job.id}/source.wav`}:null};}
export async function handleMedia(req,res,url){
  if(url.pathname==='/api/prepare'&&req.method==='POST'){
    const job=path.join(ROOT,'.cache',randomUUID());await mkdir(job,{recursive:true});
    const abort=new AbortController();res.on('close',()=>{if(!res.writableEnded)abort.abort();});
    try{
      const input=path.join(job,'upload'),output=path.join(job,'audio.m4a');
      await receive(req,input);await normalize(input,output,{signal:abort.signal});
      await streamFile(req,res,output,'audio/mp4');
    }catch(error){if(!res.destroyed&&!res.headersSent)sendJSON(res,422,{error:error.message.includes('Durasi')||error.message.includes('Ukuran')?error.message:'Audio tidak dapat diekstrak. Pastikan file memiliki trek audio yang valid.'});}
    finally{await rm(job,{recursive:true,force:true});}
    return true;
  }
  if(url.pathname==='/api/vocal-jobs'&&req.method==='POST'){
    if(!existsSync(PYTHON)){sendJSON(res,503,{error:'Demucs belum dipasang. Jalankan npm run setup:vocals.'});return true;}
    if([...jobs.values()].some(job=>['uploading','processing'].includes(job.status))){sendJSON(res,409,{error:'Pemisahan lain sedang berjalan. Tunggu atau batalkan pekerjaan itu.'});return true;}
    const id=randomUUID(),directory=path.join(ROOT,'.cache','vocals',id);
    const job={id,directory,created:Date.now(),status:'uploading',stage:'Membaca file…',progress:null,abort:new AbortController()};jobs.set(id,job);
    const start=Number(url.searchParams.get('start')||0),end=url.searchParams.get('end')?Number(url.searchParams.get('end')):undefined;
    if(!Number.isFinite(start)||start<0||end!==undefined&&(!Number.isFinite(end)||end<=start||end-start>480)){job.status='failed';sendJSON(res,400,{error:'Pilih rentang valid maksimal 8 menit.'});return true;}
    await mkdir(directory,{recursive:true});
    try{await receive(req,path.join(directory,'upload'));}catch(error){job.status='failed';job.error=error.message;await rm(directory,{recursive:true,force:true});if(!res.destroyed)sendJSON(res,400,{error:job.error});return true;}
    job.status='processing';sendJSON(res,202,publicJob(job));
    void (async()=>{
      try{
        job.stage='Menyiapkan audio…';
        const source=path.join(directory,'source.wav');
        const info=await normalize(path.join(directory,'upload'),source,{signal:job.abort.signal,start,duration:end===undefined?undefined:end-start,maxOutput:480,pcm:true});
        if(info.duration>480)throw new Error('Pilih cuplikan maksimal 8 menit untuk pemisahan vokal.');
        job.duration=info.duration;
        await execute(PYTHON,[path.join(ROOT,'scripts','separate.py'),source,directory],{signal:job.abort.signal,timeout:3600_000,env:{TORCH_HOME:path.join(ROOT,'.tools','models')},onText:text=>{
          const percentage=[...text.matchAll(/(\d+)%\|/g)].at(-1);if(percentage)job.progress=Number(percentage[1]);
          for(const line of text.split('\n')){try{const data=JSON.parse(line);if(data.message)job.stage=data.message;}catch{}}
        }});
        job.status='complete';job.stage='Pemisahan selesai.';job.progress=100;
        await writeFile(path.join(directory,'job.json'),JSON.stringify({id:job.id,created:job.created,status:job.status,stage:job.stage,progress:100,duration:job.duration}));
      }catch(error){job.status=job.abort.signal.aborted?'cancelled':'failed';job.error=job.status==='cancelled'?'Pemisahan dibatalkan.':error.message;job.stage=job.error;await rm(directory,{recursive:true,force:true});}
    })();return true;
  }
  const match=/^\/api\/vocal-jobs\/([\da-f-]{36})(?:\/(instrumental|vocals|source)\.wav)?$/.exec(url.pathname);
  if(match){
    const job=jobs.get(match[1]);if(!job){sendJSON(res,404,{error:'Pekerjaan tidak ditemukan atau sudah kedaluwarsa.'});return true;}
    if(req.method==='DELETE'&&!match[2]){if(job.status==='processing')job.abort.abort();else if(job.status==='complete'){await rm(job.directory,{recursive:true,force:true});jobs.delete(job.id);}sendJSON(res,200,{ok:true});return true;}
    if(req.method!=='GET'){sendJSON(res,405,{error:'Metode tidak didukung.'});return true;}
    if(!match[2])sendJSON(res,200,publicJob(job));
    else if(job.status!=='complete')sendJSON(res,409,{error:'Hasil belum siap.'});
    else await streamFile(req,res,path.join(job.directory,match[2]+'.wav'),'audio/wav',url.searchParams.has('download')?match[2]+'.wav':undefined);
    return true;
  }
  return false;
}
setInterval(()=>{for(const [id,job]of jobs){if(!['processing','uploading'].includes(job.status)&&Date.now()-job.created>7200_000){jobs.delete(id);void rm(job.directory,{recursive:true,force:true});}}},60_000).unref();
