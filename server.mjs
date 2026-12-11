import http from 'node:http';
import {readFile,stat,mkdir,readdir,rm} from 'node:fs/promises';
import {existsSync,createReadStream} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {youtubeId} from './youtube.mjs';
import {handleMedia,PYTHON,restoreMediaJobs} from './media-service.mjs';
import {createLibraryHandler} from './library-service.mjs';

const root=path.dirname(fileURLToPath(import.meta.url)), publicRoot=path.join(root,'public');
const port=Number(process.env.PORT||4173), host=process.env.HOST||'127.0.0.1';
const publicOrigin=process.env.PUBLIC_ORIGIN||'';
const externalURL=publicOrigin?new URL(publicOrigin):null;
if(externalURL&&(externalURL.protocol!=='https:'||externalURL.origin!==publicOrigin))throw new Error('PUBLIC_ORIGIN must be an HTTPS origin');
const allowedHosts=new Set([`${host}:${port}`,`localhost:${port}`,`127.0.0.1:${port}`]);
const allowedOrigins=new Set([`http://${host}:${port}`,`http://localhost:${port}`,`http://127.0.0.1:${port}`]);
if(externalURL){allowedHosts.add(externalURL.host);allowedOrigins.add(publicOrigin);}
const handleLibrary=createLibraryHandler(path.join(root,'.data','library'));
const ytBinary=process.env.YT_DLP_PATH||path.join(root,'.tools',process.platform==='win32'?'yt-dlp.exe':'yt-dlp');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
let youtubeBusy=false;
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
function run(args,signal) {
  return new Promise((resolve,reject)=>{
    const child=spawn(ytBinary,args,{windowsHide:true,shell:false,signal});
    let output='',error='';
    const timer=setTimeout(()=>child.kill(),150_000);
    child.stdout.on('data',data=>{output+=data.toString();if(output.length>2_000_000)child.kill();});
    child.stderr.on('data',data=>{error=(error+data.toString()).slice(-4000);});
    child.on('error',err=>{clearTimeout(timer);reject(err);});
    child.on('close',code=>{clearTimeout(timer);if(code===0)resolve(output);else reject(new Error(error||'Pengambilan audio berhenti atau melewati batas waktu.'));});
  });
}
const baseArgs=['--ignore-config','--no-playlist','--no-warnings','--socket-timeout','20','--retries','1','--js-runtimes',`node:${process.execPath}`];
const server=http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; worker-src 'self'; connect-src 'self'; frame-ancestors 'none'");
  if(!allowedHosts.has(req.headers.host)){json(res,403,{error:'Host tidak diizinkan.'});return;}
  try {
    const url=new URL(req.url,`http://${host}:${port}`);
    if(url.pathname.startsWith('/api/')&&req.headers.origin&&!allowedOrigins.has(req.headers.origin)){json(res,403,{error:'Origin tidak diizinkan.'});return;}
    if(url.pathname==='/api/health'&&req.method==='GET'){json(res,200,{ok:true,youtube:existsSync(ytBinary),vocals:existsSync(PYTHON)});return;}
    if(await handleLibrary(req,res,url))return;
    if(await handleMedia(req,res,url))return;
    if(url.pathname==='/api/youtube'&&req.method==='POST') {
      const origin=req.headers.origin;
      if(origin&&!allowedOrigins.has(origin)){json(res,403,{error:'Origin tidak diizinkan.'});return;}
      if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'Gunakan JSON.'});return;}
      if(!existsSync(ytBinary)){json(res,503,{error:'yt-dlp belum tersedia. Jalankan npm run setup:youtube di folder project, lalu coba lagi.'});return;}
      if(youtubeBusy){json(res,409,{error:'Pengambilan YouTube lain masih berjalan. Tunggu hingga selesai.'});return;}
      let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>4096){json(res,413,{error:'Permintaan terlalu besar.'});return;}}
      let input;try{input=JSON.parse(body);}catch{json(res,400,{error:'JSON tidak valid.'});return;}
      const id=youtubeId(input.url);if(!id){json(res,400,{error:'Masukkan link video YouTube yang valid.'});return;}
      const canonical=`https://www.youtube.com/watch?v=${id}`, job=path.join(root,'.cache',randomUUID());
      const abort=new AbortController();res.on('close',()=>{if(!res.writableEnded)abort.abort();});
      youtubeBusy=true;
      try {
        const metadata=JSON.parse(await run([...baseArgs,'--skip-download','--dump-single-json','--',canonical],abort.signal));
        if(!Number.isFinite(metadata.duration)||metadata.duration<=0||metadata.duration>1800||metadata.is_live)throw new Error('Pilih video biasa dengan durasi maksimal 30 menit. Live stream tidak didukung.');
        await mkdir(job,{recursive:true});
        await run([...baseArgs,'-f','bestaudio[ext=m4a]','--max-filesize','64M','--no-part','-o',path.join(job,'audio.%(ext)s'),'--',canonical],abort.signal);
        const files=await readdir(job);if(!files.includes('audio.m4a'))throw new Error('Audio M4A tidak tersedia atau melebihi 64 MB. Gunakan upload file lokal.');
        const file=path.join(job,'audio.m4a'), info=await stat(file);
        if(!info.size||info.size>64*1024*1024)throw new Error('Ukuran audio tidak sesuai batas 64 MB.');
        if(!res.destroyed){res.writeHead(200,{'Content-Type':'audio/mp4','Content-Length':info.size,'X-Video-Id':id,'X-Audio-Title':encodeURIComponent(metadata.title||id)});res.end(await readFile(file));}
      } catch(error) {
        if(!res.destroyed)json(res,422,{error:error.message.startsWith('Pilih video')||error.message.startsWith('Audio M4A')?error.message:'YouTube tidak dapat diambil. Video mungkin dibatasi, koneksi terputus, atau YouTube meminta login. Coba video lain atau upload audio lokal.'});
      } finally {youtubeBusy=false;await rm(job,{recursive:true,force:true});}
      return;
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){json(res,405,{error:'Metode tidak didukung.'});return;}
    const pages=['/','/chord-finder.html','/vocal-remover.html','/chord-identifier.html','/chord-progressions.html','/songs.html'];
    const pathname=decodeURIComponent(pages.includes(url.pathname)?'/index.html':url.pathname);
    const file=path.resolve(publicRoot,'.'+pathname), relative=path.relative(publicRoot,file);
    if(relative.startsWith('..')||path.isAbsolute(relative)){json(res,403,{error:'Path tidak diizinkan.'});return;}
    const info=await stat(file);if(!info.isFile()){json(res,404,{error:'Tidak ditemukan.'});return;}
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','Content-Length':info.size});
    if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res);
  } catch(error){if(!res.headersSent)json(res,error.code==='ENOENT'?404:400,{error:'Permintaan tidak dapat diproses.'});else res.end();}
});
await restoreMediaJobs();
server.listen(port,host,()=>console.log(`Tone Studio berjalan di http://${host}:${port}`));
