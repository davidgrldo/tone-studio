// DOM interaction tests, not a substitute for real browser/hardware verification.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import 'fake-indexeddb/auto';
import {listSongs,deleteSong,saveSong} from '../public/library.js';
import {projectFixture} from './project-library-fixture.mjs';
const project=await projectFixture();globalThis.fetch=project.fetch;test.after(project.close);
let count=0,dom;
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
class AudioContextStub{
  constructor(){this.state='running';this.currentTime=0;this.destination={};}
  async resume(){}
  async close(){this.state='closed';}
  createOscillator(){return {frequency:{value:0},connect(){},disconnect(){},start(){},stop(){}};}
  createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
}
async function mount(route,fetchStub){
  dom?.window.dispatchEvent(new dom.window.Event('pagehide'));dom?.window.close();
  dom=new JSDOM(html,{url:'https://unit.test'+route,pretendToBeVisual:true});
  for(const [key,value]of Object.entries({document:dom.window.document,location:dom.window.location,Option:dom.window.Option,sessionStorage:dom.window.sessionStorage,navigator:{clipboard:{writeText:async()=>{}},mediaDevices:{getUserMedia:async()=>{throw new DOMException('No permission','NotAllowedError');}}},AudioContext:AudioContextStub,addEventListener:dom.window.addEventListener.bind(dom.window)}))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  globalThis.fetch=(url,options)=>url.startsWith('/api/library')?project.fetch(url,options):(fetchStub?fetchStub(url,options):Promise.reject(new Error('Unexpected network request in isolated DOM test')));
  await import(`../public/tools.js?test=${++count}`);
}
const waitFor=async predicate=>{for(let i=0;i<80;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}throw new Error('Expected DOM state did not appear');};
const el=id=>document.getElementById(id);

test('compact navigation exposes state and Escape restores the menu trigger',async()=>{
  await mount('/chord-progressions.html');
  el('nav-toggle').click();assert.equal(el('nav-toggle').getAttribute('aria-expanded'),'true');
  const link=el('main-nav').querySelector('a');link.focus();
  link.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(el('nav-toggle').getAttribute('aria-expanded'),'false');
  assert.equal(document.activeElement,el('nav-toggle'));
});
test('progression preset, reorder, play/stop, copy and saved audio work in DOM',async()=>{
  await mount('/chord-progressions.html');
  assert.equal(el('finder-view').hidden,true);assert.equal(document.querySelector('[data-nav=progressions]').getAttribute('aria-current'),'page');
  document.querySelector('#presets button').click();assert.deepEqual([...document.querySelectorAll('.chord-name')].map(e=>e.textContent),['C','G','Am','F']);
  document.querySelectorAll('.sequence-item')[1].querySelector('[aria-label*="ke kiri"]').click();assert.equal(document.querySelector('.chord-name').textContent,'G');
  el('play-sequence').click();await waitFor(()=>el('play-sequence').textContent==='Hentikan');el('play-sequence').click();assert.equal(el('play-sequence').textContent,'Putar progresi');
  el('copy-sequence').click();await waitFor(()=>el('sequence-status').textContent==='Chord disalin.');
  el('save-sequence').click();await waitFor(()=>el('sequence-status').textContent.includes('tersimpan'));
  const songs=await listSongs();assert.equal(songs.length,1);assert.ok(songs[0].audioSize>1000);assert.equal(songs[0].result.chords[0].chord,'G');
});
test('library search, detail, deletion and undo restore the saved progression',async()=>{
  for(const song of await listSongs())await deleteSong(song.id);
  await saveSong({source:'Test library',key:'C mayor',duration:4,engine:'progression-builder',chords:[{chord:'C',time:0,duration:4}]});
  await mount('/songs.html');await waitFor(()=>document.querySelector('.song-card'));
  el('song-search').value='does-not-exist';el('song-search').dispatchEvent(new dom.window.Event('input'));assert.equal(document.querySelectorAll('.song-card').length,0);
  el('song-search').value='';el('song-search').dispatchEvent(new dom.window.Event('input'));
  [...document.querySelectorAll('.song-card button')].find(e=>e.textContent==='Lihat chord').click();assert.equal(el('song-detail').hidden,false);
  [...document.querySelectorAll('.song-card button')].find(e=>e.textContent==='Hapus').click();await waitFor(()=>document.querySelectorAll('.song-card').length===0);
  el('undo-delete').click();await waitFor(()=>document.querySelectorAll('.song-card').length===1);
  for(const song of await listSongs())await deleteSong(song.id);
});
test('microphone denied permission recovers controls without leaking a stream',async()=>{
  await mount('/chord-identifier.html');el('mic-start').click();await waitFor(()=>el('mic-status').textContent.includes('Izin mikrofon ditolak'));
  assert.equal(el('mic-start').disabled,false);assert.equal(el('mic-demo').disabled,false);assert.equal(el('mic-stop').disabled,true);
});

test('stopping a pending microphone request releases a stream granted later',async()=>{
  await mount('/chord-identifier.html');let grant,stopped=0;
  navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{grant=resolve;});
  el('mic-start').click();await waitFor(()=>Boolean(grant));
  assert.equal(el('mic-status').textContent,'Menunggu izin mikrofon…');
  el('mic-stop').click();await waitFor(()=>!el('mic-start').disabled);
  grant({getTracks:()=>[{stop(){stopped++;}}]});await waitFor(()=>stopped===1);
  assert.equal(el('mic-status').textContent,'Mikrofon dan demo dihentikan.');
  assert.equal(el('mic-stop').disabled,true);
});

test('microphone lists inputs and requests only the selected input',async()=>{
  await mount('/chord-identifier.html');let constraints;
  navigator.permissions={query:async()=>({state:'granted'})};
  navigator.mediaDevices.enumerateDevices=async()=>[{kind:'audioinput',deviceId:'interface-1',label:'USB audio interface'},{kind:'videoinput',deviceId:'camera-1',label:'Camera'}];
  navigator.mediaDevices.getUserMedia=async value=>{constraints=value;throw new DOMException('Device unplugged','NotFoundError');};
  el('mic-refresh').click();await waitFor(()=>el('mic-input').options.length===2);
  assert.match(el('mic-permission').textContent,/diizinkan/);
  el('mic-input').value='interface-1';el('mic-start').click();await waitFor(()=>Boolean(constraints));
  assert.deepEqual(constraints.audio.deviceId,{exact:'interface-1'});assert.equal(constraints.video,false);
  await waitFor(()=>el('mic-start').disabled===false);assert.equal(el('mic-input').disabled,false);
});
test('vocal result polling exposes real output paths and downloads',async()=>{
  let calls=0;
  await mount('/vocal-remover.html',async url=>{
    calls++;return {ok:true,json:async()=>url.startsWith('/api/vocal-jobs?')?{id:'test-job'}:{id:'test-job',status:'complete',stage:'Selesai',progress:100,elapsed:3,outputs:{original:'/api/vocal-jobs/test-job/source.wav',instrumental:'/api/vocal-jobs/test-job/instrumental.wav',vocals:'/api/vocal-jobs/test-job/vocals.wav'}}};
  });
  Object.defineProperty(el('vocal-file'),'files',{value:[new Blob(['fixture'])]});
  el('vocal-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await waitFor(()=>el('vocal-results').hidden===false);
  assert.equal(calls,2);assert.ok(el('download-instrumental').getAttribute('href').endsWith('instrumental.wav?download=1'));assert.equal(el('vocal-fields').disabled,false);
  dom.window.dispatchEvent(new dom.window.Event('pagehide'));dom.window.close();
});
