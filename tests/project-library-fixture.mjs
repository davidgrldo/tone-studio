import http from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createLibraryHandler} from '../library-service.mjs';

export async function projectFixture(){
  const directory=await mkdtemp(path.join(os.tmpdir(),'ruang-nada-test-'));
  let handler=createLibraryHandler(directory);
  const server=http.createServer((req,res)=>handler(req,res,new URL(req.url,'http://localhost')).then(handled=>{if(!handled){res.writeHead(404);res.end();}}));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`,nativeFetch=globalThis.fetch;
  return {directory,base,fetch:(url,options)=>nativeFetch(new URL(url,base),options),restart:()=>{handler=createLibraryHandler(directory);},close:async()=>{
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
    const relative=path.relative(os.tmpdir(),directory);if(relative.startsWith('..')||path.isAbsolute(relative)||!relative.startsWith('ruang-nada-test-'))throw new Error('Unsafe fixture cleanup');
    await rm(directory,{recursive:true,force:true});
  }};
}
