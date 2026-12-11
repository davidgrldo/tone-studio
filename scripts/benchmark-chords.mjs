import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import ffmpeg from 'ffmpeg-static';
import {analyze} from '../public/analyzer.js';
import {analyze as baseline} from '../tests/fixtures/analyzer-v1.mjs';
await mkdir('research/accuracy',{recursive:true});
async function pcm(name){
  const path=`research/${name}-sample.f32`;
  try{const data=await readFile(path);return new Float32Array(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));}catch{}
  await new Promise((resolve,reject)=>{const child=spawn(ffmpeg,['-y','-v','error','-i',`research/${name}-sample.m4a`,'-ac','1','-ar','11025','-f','f32le',path],{windowsHide:true});child.on('error',reject);child.on('close',code=>code?reject(new Error(`FFmpeg ${code}`)):resolve());});
  return pcm(name);
}
function metrics(result){
  const events=result.chords.filter(e=>e.chord!=='N'),sevenths=events.filter(e=>e.chord.includes('7'));
  return {engine:result.engine,key:result.key,tuningCents:result.tuningCents,duration:result.duration,segments:result.chords.length,changesPerMinute:Math.round((events.length-1)/result.duration*60*10)/10,shorterThanOneSecond:events.filter(e=>e.duration<.999).length,seventhDurationPercent:Math.round(sevenths.reduce((n,e)=>n+e.duration,0)/result.duration*1000)/10,noChordDurationPercent:Math.round(result.chords.filter(e=>e.chord==='N').reduce((n,e)=>n+e.duration,0)/result.duration*1000)/10,firstMinute:result.chords.filter(e=>e.time<60).map(e=>`${e.time.toFixed(1)} ${e.chord}`)};
}
const reports=[];
for(const name of (process.argv.slice(2).length?process.argv.slice(2):['youtube','local'])){
  const samples=await pcm(name),report={sample:name};
  for(const [version,engine] of [['before',baseline],['after',analyze]]){
    const started=performance.now(),result=engine(samples,11025);
    await writeFile(`research/accuracy/${name}-${version}.json`,JSON.stringify(result,null,2));
    report[version]={...metrics(result),seconds:Math.round((performance.now()-started)/100)/10};
    console.log(JSON.stringify({sample:name,version,...report[version]}));
  }reports.push(report);
}
await writeFile('research/accuracy/comparison.json',JSON.stringify(reports,null,2));
