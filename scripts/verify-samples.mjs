import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import ffmpeg from 'ffmpeg-static';
import {analyze} from '../public/analyzer.js';
const local=process.argv[2],youtube=process.argv[3];
if(!local||!youtube)throw new Error('Usage: node scripts/verify-samples.mjs <local-file> <youtube-url>');
await mkdir('research',{recursive:true});
function pcm(file){return new Promise((resolve,reject)=>{
  const child=spawn(ffmpeg,['-v','error','-i',file,'-vn','-ac','1','-ar','11025','-f','f32le','pipe:1'],{windowsHide:true});const chunks=[];let error='';
  child.stdout.on('data',data=>chunks.push(data));child.stderr.on('data',data=>error+=data);child.on('error',reject);child.on('close',code=>{if(code)return reject(new Error(error));const buffer=Buffer.concat(chunks);resolve(new Float32Array(buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength)));});
});}
const outputs=[];
for(const [name,url,options]of[
  ['youtube','/api/youtube',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:youtube})}],
  ['local','/api/prepare',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:createReadStream(local),duplex:'half'}]
]){
  const started=performance.now();const response=await fetch('http://127.0.0.1:4173'+url,options);
  if(!response.ok)throw new Error(await response.text());
  const bytes=Buffer.from(await response.arrayBuffer());assert.ok(bytes.length>1000);
  const file=`research/${name}-sample.m4a`;await writeFile(file,bytes);
  const result=analyze(await pcm(file),11025);assert.ok(result.chords.some(event=>event.chord!=='N'));assert.ok(result.duration>200);
  assert.ok(Math.abs(result.chords.reduce((sum,e)=>sum+e.duration,0)-result.duration)<.01);
  await writeFile(`research/${name}-sample-chords.json`,JSON.stringify(result,null,2));
  const summary={name,audioBytes:bytes.length,duration:result.duration,key:result.key,segments:result.chords.length,firstChords:result.chords.slice(0,12).map(e=>e.chord),elapsedSeconds:Math.round((performance.now()-started)/1000)};outputs.push(summary);console.log(JSON.stringify(summary));
}
await writeFile('research/sample-verification.json',JSON.stringify(outputs,null,2));
