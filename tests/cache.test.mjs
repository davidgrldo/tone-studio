import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import 'fake-indexeddb/auto';
import {identifySource} from '../public/source-identity.js';
import {DETECTION_VERSION} from '../public/detection-version.js';
import {saveSong,getSong,getSongBySource,listSongs,deleteSong} from '../public/library.js';
import {projectFixture} from './project-library-fixture.mjs';
const project=await projectFixture();globalThis.fetch=project.fetch;test.after(project.close);

const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
let dom,mountCount=0,workers=0,downloads=0,prepares=0,delay=0;
const memory=new Map();
const storage={getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};
const el=id=>document.getElementById(id);
const waitFor=async predicate=>{for(let i=0;i<150;i++){if(await predicate())return;await new Promise(r=>setTimeout(r,10));}throw new Error('Expected state: '+document.getElementById('save-status')?.textContent+' / '+document.getElementById('error')?.textContent);};
class Decoder {
  async decodeAudioData(){return {length:22050,duration:2};}
  async close(){}
}
class Offline {
  createBufferSource(){return {connect(){},start(){}};}
  async startRendering(){return {getChannelData:()=>new Float32Array(22050)};}
}
class WorkerStub {
  postMessage(){workers++;this.timer=setTimeout(()=>this.onmessage({data:{type:'result',result:{engine:DETECTION_VERSION,duration:2,key:'C mayor',chords:[{chord:'C',time:0,duration:2}]}}}),delay);}
  terminate(){clearTimeout(this.timer);}
}
async function mount(path='/'){
  dom?.window.close();dom=new JSDOM(html,{url:'http://localhost:4173'+path,pretendToBeVisual:true});
  dom.window.HTMLMediaElement.prototype.pause=function(){};
  dom.window.HTMLMediaElement.prototype.load=function(){};
  dom.window.HTMLElement.prototype.scrollIntoView=function(){};
  for(const [key,value] of Object.entries({document:dom.window.document,location:dom.window.location,history:dom.window.history,Option:dom.window.Option,localStorage:storage,AudioContext:Decoder,OfflineAudioContext:Offline,Worker:WorkerStub,matchMedia:()=>({matches:true})}))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  globalThis.fetch=async (url,options)=>{
    if(url.startsWith('/api/library'))return project.fetch(url,options);
    if(url==='/api/health')return {json:async()=>({youtube:true})};
    if(url==='/api/youtube'){downloads++;return {ok:true,headers:new Headers({'X-Audio-Title':'YouTube fixture'}),blob:async()=>new Blob(['yt audio'],{type:'audio/mp4'})};}
    if(url==='/api/prepare'){prepares++;return {ok:true,blob:async()=>new Blob(['prepared'],{type:'audio/mp4'})};}
    throw new Error('Unexpected request '+url);
  };
  await import(`../public/app.js?cache-test=${++mountCount}`);
  await waitFor(()=>!el('source-fields').disabled);
}
async function upload(file){
  Object.defineProperty(el('audio-file'),'files',{value:[file],configurable:true});
  el('audio-file').dispatchEvent(new dom.window.Event('change'));
  el('source-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  await waitFor(()=>!el('source-fields').disabled);
}
async function youtube(url){
  el('youtube-url').value=url;el('youtube-url').dispatchEvent(new dom.window.Event('input'));
  el('source-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  await waitFor(()=>!el('source-fields').disabled);
}
async function clear(){for(const song of await listSongs())await deleteSong(song.id);memory.clear();workers=downloads=prepares=0;delay=0;}

test('identity uses file contents and canonical YouTube video IDs',async()=>{
  const a=await identifySource(new File(['one'],'first.wav'));
  assert.equal(a.key,(await identifySource(new File(['one'],'renamed.mp3'))).key);
  assert.notEqual(a.key,(await identifySource(new File(['two'],'first.wav'))).key);
  const urls=['https://www.youtube.com/watch?v=yCv_IkRbOwQ&t=12','https://youtu.be/yCv_IkRbOwQ?si=share','https://m.youtube.com/watch?v=yCv_IkRbOwQ'];
  assert.equal(new Set(await Promise.all(urls.map(async url=>(await identifySource(null,url)).key))).size,1);
  await assert.rejects(()=>identifySource(null,'https://evil.test/watch?v=yCv_IkRbOwQ'));
});

test('upload autosaves, reload/root reopen restore, renamed file reuses and force updates one record',async()=>{
  await clear();await mount();await upload(new File(['same audio'],'first.wav'));
  assert.equal(workers,1);assert.match(el('save-status').textContent,/tersimpan otomatis di project/);
  const path=location.pathname+location.search,id=new URLSearchParams(location.search).get('song');
  assert.ok(id);assert.equal((await listSongs()).length,1);assert.equal(await(await getSong(id)).audio.text(),'same audio');
  await mount(path);assert.equal(workers,1);assert.equal(el('results').hidden,false);
  await mount('/');assert.equal(workers,1);assert.equal(el('result-title').textContent,'first.wav');
  memory.clear();project.restart();await mount('/');assert.equal(workers,1);assert.equal(el('result-title').textContent,'first.wav');
  await upload(new File(['same audio'],'renamed.wav'));assert.equal(workers,1);assert.match(el('save-status').textContent,/Menggunakan hasil tersimpan/);
  el('reanalyze').click();await waitFor(()=>!el('source-fields').disabled);assert.equal(workers,2);assert.equal((await listSongs()).length,1);assert.equal(new URLSearchParams(location.search).get('song'),id);
  await upload(new File(['different audio'],'first.wav'));assert.equal(workers,3);assert.equal((await listSongs()).length,2);
});

test('YouTube alternate URL reuses audio and chords; stale version recomputes once without downloading',async()=>{
  await clear();await mount();await youtube('https://www.youtube.com/watch?v=yCv_IkRbOwQ');
  assert.equal(workers,1);assert.equal(downloads,1);
  const id=new URLSearchParams(location.search).get('song');
  await youtube('https://youtu.be/yCv_IkRbOwQ?si=anything');assert.equal(workers,1);assert.equal(downloads,1);
  const saved=await getSong(id);await saveSong({...saved.result,engine:'older-detector'},saved.audio,id);
  await mount('/');assert.equal(workers,2);assert.equal(downloads,1);assert.equal((await getSong(id)).result.engine,DETECTION_VERSION);
  await mount('/');assert.equal(workers,2);assert.equal(downloads,1);
  el('reanalyze').click();await waitFor(()=>!el('source-fields').disabled);assert.equal(workers,3);assert.equal(downloads,1);assert.equal((await listSongs()).length,1);
});

test('video identity is calculated before extraction, repeat and force avoid repeated extraction',async()=>{
  await clear();await mount();await upload(new File(['original video'],'sample.mp4'));
  assert.equal(prepares,1);assert.equal(workers,1);
  await upload(new File(['original video'],'renamed.mp4'));assert.equal(prepares,1);assert.equal(workers,1);
  el('reanalyze').click();await waitFor(()=>!el('source-fields').disabled);assert.equal(prepares,1);assert.equal(workers,2);assert.equal((await listSongs()).length,1);
});

test('legacy bookmarked results upgrade in place and remain source-addressable',async()=>{
  await clear();const old=await saveSong({source:'legacy.wav',engine:'local-chroma-v1',duration:2,key:'C',chords:[{chord:'C',time:0,duration:2}]},new Blob(['legacy']));
  await mount('/?song='+old.id);assert.equal(workers,1);assert.equal((await listSongs()).length,1);
  const identity=await identifySource(new File(['legacy'],'new-name.wav'));
  assert.equal((await getSongBySource(identity.key)).id,old.id);
  await upload(new File(['legacy'],'new-name.wav'));assert.equal(workers,1);assert.equal((await listSongs()).length,1);
});

test('cancelled analysis does not autosave; deleted last result and unrelated menus do not restart detection',async()=>{
  await clear();await mount();delay=100;
  Object.defineProperty(el('audio-file'),'files',{value:[new File(['cancel'],'cancel.wav')],configurable:true});el('audio-file').dispatchEvent(new dom.window.Event('change'));
  el('source-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await waitFor(()=>workers===1);el('cancel').click();
  await new Promise(r=>setTimeout(r,130));assert.equal((await listSongs()).length,0);
  delay=0;await upload(new File(['saved'],'saved.wav'));const saved=(await listSongs())[0];
  await mount('/songs.html');assert.equal(el('results').hidden,true);assert.equal(workers,2);
  await deleteSong(saved.id);await mount('/');assert.equal(el('results').hidden,true);assert.equal(workers,2);assert.equal(memory.size,0);
});

test('project storage failure leaves playable result and retry saves without recomputation',async()=>{
  await clear();await mount();
  const original=globalThis.fetch;
  globalThis.fetch=(url,options)=>options?.method==='PUT'?Promise.resolve(new Response(JSON.stringify({error:'Disk full'}),{status:507})):original(url,options);
  try{await upload(new File(['quota'],'quota.wav'));assert.match(el('save-status').textContent,/Belum tersimpan/);assert.equal(el('results').hidden,false);assert.equal((await listSongs()).length,0);}
  finally{globalThis.fetch=original;}
  el('save-song').click();await waitFor(()=>!el('save-song').disabled);assert.equal(workers,1);assert.equal((await listSongs()).length,1);assert.match(el('save-status').textContent,/tersimpan otomatis di project/);
});
