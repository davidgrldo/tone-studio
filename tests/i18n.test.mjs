import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import 'fake-indexeddb/auto';
import {initI18n,setLanguage,translate,setText,setUserText,appendText,localizedOption,LANGUAGE_KEY} from '../public/i18n.js';
import {english} from '../public/locales.js';
import {saveSong,getSong} from '../public/library.js';
import {DETECTION_VERSION} from '../public/detection-version.js';
import {projectFixture} from './project-library-fixture.mjs';

const project=await projectFixture();
globalThis.fetch=project.fetch;
test.after(async()=>{dom?.window.dispatchEvent(new dom.window.Event('pagehide'));dom?.window.close();await project.close();});
const html=await readFile(new URL('../public/index.html',import.meta.url),'utf8');
let dom,version=0,workers=0,stopped=0,requests=0;
const el=id=>document.getElementById(id);
const waitFor=async predicate=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,10));}throw new Error('Expected localized UI state did not appear');};
class AudioStub {
  constructor(){this.state='running';this.currentTime=0;this.sampleRate=11025;this.destination={};}
  async resume(){}
  async close(){this.state='closed';}
  createMediaStreamSource(){return {connect(){},disconnect(){}};}
  createAnalyser(){return {fftSize:8192,getFloatTimeDomainData(){}};}
  createOscillator(){return {frequency:{value:0},connect(){},disconnect(){},start(){},stop(){}};}
  createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
}
async function mount(path,locale='id',otherFetch){
  dom?.window.dispatchEvent(new dom.window.Event('pagehide'));dom?.window.close();
  dom=new JSDOM(html,{url:'http://localhost:4173'+path,pretendToBeVisual:true});
  dom.window.localStorage.setItem(LANGUAGE_KEY,locale);
  dom.window.HTMLMediaElement.prototype.pause=function(){};
  dom.window.HTMLMediaElement.prototype.load=function(){};
  dom.window.HTMLElement.prototype.scrollIntoView=function(){};
  for(const [key,value] of Object.entries({document:dom.window.document,location:dom.window.location,history:dom.window.history,sessionStorage:dom.window.sessionStorage,localStorage:dom.window.localStorage,Option:dom.window.Option,addEventListener:dom.window.addEventListener.bind(dom.window),matchMedia:()=>({matches:true}),AudioContext:AudioStub,Worker:class {constructor(){workers++;}postMessage(){}terminate(){}},navigator:{clipboard:{writeText:async()=>{}},permissions:{query:async()=>({state:'granted'})},mediaDevices:{enumerateDevices:async()=>[{kind:'audioinput',deviceId:'fixture',label:'USB Mic'}],getUserMedia:async()=>{requests++;return {getTracks:()=>[{stop(){stopped++;},addEventListener(){}}],getAudioTracks:()=>[{label:'USB Mic'}]};}}}}))Object.defineProperty(globalThis,key,{value,writable:true,configurable:true});
  globalThis.fetch=async(url,options)=>{
    if(url.startsWith('/api/library'))return project.fetch(url,options);
    if(url==='/api/health')return {json:async()=>({youtube:true})};
    if(otherFetch)return otherFetch(url,options);
    throw new Error('Unexpected request '+url);
  };
  const id=++version;
  await import(`../public/tools.js?i18n=${id}`);
  if(path==='/songs.html')await waitFor(()=>el('library-count').textContent.length>0);
  if(path.startsWith('/?')||path==='/'){
    await import(`../public/app.js?i18n=${id}`);
    await waitFor(()=>!el('source-fields').disabled);
  }
}
function selectLanguage(value){el('language-select').value=value;el('language-select').dispatchEvent(new dom.window.Event('change'));}

test('catalog interpolates counts, nested status/errors and literal dollar signs safely',()=>{
  assert.equal(translate('1–12 dari 259 segmen','en'),'1–12 of 259 segments');
  assert.equal(translate('A mayor · 4:38 · 259 segmen · Audio tersimpan','en'),'A major · 4:38 · 259 segments · Audio saved');
  assert.equal(translate('Mode pemula: bentuk chord disederhanakan. Pasang capo di fret 2. Nama chord menunjukkan bentuk yang dimainkan.','en'),'Beginner mode: simplified chord shapes. Place a capo on fret 2. Chord names show the shapes to play.');
  assert.equal(translate('Status tidak dapat dibaca: File kosong.. Muat ulang menu untuk menyambung kembali.','en'),'Unable to read status: The file is empty.. Reload this page to reconnect.');
  assert.equal(translate('Perangkat: USB $& <Mic>.','en'),'Device: USB $& <Mic>.');
  assert.equal(translate('C#maj7/G#','en'),'C#maj7/G#');
  for(const [source,target] of Object.entries(english))assert.deepEqual([...source.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort(),[...target.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort(),source);
});

test('language persists, updates metadata and accessible labels, survives blocked storage and syncs between tabs',async()=>{
  await mount('/chord-progressions.html');selectLanguage('en');
  assert.equal(document.documentElement.lang,'en');assert.equal(dom.window.localStorage.getItem(LANGUAGE_KEY),'en');
  assert.equal(document.title,'Progressions — Tone Studio');assert.equal(document.querySelector('.brand').getAttribute('aria-label'),'Tone Studio home');
  assert.match(document.querySelector('meta[name=description]').content,/your local music studio/);
  await mount('/songs.html',dom.window.localStorage.getItem(LANGUAGE_KEY));
  assert.equal(el('language-select').value,'en');assert.equal(el('song-search').placeholder,'Search your local library…');
  dom.window.dispatchEvent(new dom.window.StorageEvent('storage',{key:LANGUAGE_KEY,newValue:'id'}));
  assert.equal(document.documentElement.lang,'id');assert.equal(document.title,'Koleksi Lagu — Tone Studio');
  Object.defineProperty(dom.window,'localStorage',{get(){throw new Error('blocked');},configurable:true});
  assert.doesNotThrow(()=>setLanguage('en'));assert.equal(document.documentElement.lang,'en');
  setLanguage('unsupported');assert.equal(document.documentElement.lang,'en');
});

test('switching language preserves progression nodes, playback, selection, focus and later dynamic messages',async()=>{
  await mount('/chord-progressions.html');
  document.querySelector('#presets button').click();el('play-sequence').click();await waitFor(()=>el('play-sequence').textContent==='Hentikan');
  const item=document.querySelector('.sequence-item'),button=el('play-sequence');el('language-select').focus();
  selectLanguage('en');
  assert.equal(document.querySelector('.sequence-item'),item);assert.equal(el('play-sequence'),button);assert.equal(button.textContent,'Stop');
  assert.equal(document.activeElement,el('language-select'));assert.equal(document.querySelector('.small-button').getAttribute('aria-label'),'Move chord 1 left');
  assert.deepEqual([...document.querySelectorAll('.chord-name')].map(e=>e.textContent),['C','G','Am','F']);
  button.click();assert.equal(button.textContent,'Play progression');el('copy-sequence').click();await waitFor(()=>el('sequence-status').textContent==='Chords copied.');
  selectLanguage('id');assert.equal(el('sequence-status').textContent,'Chord disalin.');
  selectLanguage('en');el('clear-sequence').click();assert.match(el('sequence').textContent,/Choose a chord/);assert.equal(el('sequence-status').textContent,'Progression cleared.');
});

test('saved audio/results and user titles survive language changes without new detection or disk writes',async()=>{
  globalThis.fetch=project.fetch;
  const saved=await saveSong({source:'Hapus',key:'C mayor',duration:2,engine:DETECTION_VERSION,chords:[{chord:'C',time:0,duration:1},{chord:'N',time:1,duration:1}]},new Blob(['saved audio'],{type:'audio/wav'}),'i18n-source');
  await mount('/?song='+saved.id);const before=workers,audio=el('audio'),src=audio.src;audio.currentTime=.75;
  el('beginner').click();selectLanguage('en');
  assert.equal(el('result-title').textContent,'Hapus');assert.equal(el('key').textContent,'C major');assert.equal(el('audio'),audio);assert.equal(audio.src,src);assert.equal(audio.currentTime,.75);
  assert.match(el('capo').textContent,/Beginner mode/);assert.match(el('timeline-range').textContent,/of 2 segments/);assert.equal(workers,before);
  assert.equal(el('timeline').children[1].getAttribute('aria-label'),'Rest at 0:01');
  selectLanguage('id');assert.equal(el('timeline').children[1].getAttribute('aria-label'),'Jeda pada 0:01');assert.equal((await getSong(saved.id)).updated,saved.updated);
  await mount('/songs.html','en');await waitFor(()=>document.querySelector('.song-card'));
  assert.equal(document.querySelector('.song-card h2').textContent,'Hapus');
  el('song-search').value='Hapus';el('song-search').dispatchEvent(new dom.window.Event('input'));
  selectLanguage('id');assert.equal(el('song-search').value,'Hapus');assert.equal(document.querySelector('.song-card h2').textContent,'Hapus');
});

test('live microphone keeps its stream while statuses and device options change language',async()=>{
  await mount('/chord-identifier.html');const beforeStopped=stopped,beforeRequests=requests;
  el('mic-start').click();await waitFor(()=>el('mic-status').textContent.startsWith('Mikrofon aktif'));
  const beforeWorkers=workers;selectLanguage('en');
  assert.equal(el('mic-stop').disabled,false);assert.match(el('mic-status').textContent,/Microphone active/);assert.equal(el('mic-input').options[0].textContent,'System default');assert.equal(el('mic-selected-name').textContent,'System default microphone');
  assert.equal(stopped,beforeStopped);assert.equal(workers,beforeWorkers);assert.equal(requests,beforeRequests+1);
  el('mic-stop').click();await waitFor(()=>el('mic-start').disabled===false);assert.equal(stopped,beforeStopped+1);assert.equal(el('mic-status').textContent,'Microphone and demo stopped.');
  selectLanguage('id');assert.equal(el('mic-status').textContent,'Mikrofon dan demo dihentikan.');
});

test('vocal job stages, completion, errors and downloads localize without resetting form or polling',async()=>{
  let status='processing',stage='Memisahkan vokal dan instrumen…';
  await mount('/vocal-remover.html','en',async(_url,options)=>({ok:true,json:async()=>options?.method==='POST'?{id:'fixture'}:{status,stage,elapsed:12,progress:50,outputs:{original:'/original.wav',instrumental:'/instrumental.wav',vocals:'/vocals.wav'}}}));
  el('vocal-start').value='12';Object.defineProperty(el('vocal-file'),'files',{value:[new File(['audio'],'fixture.wav')],configurable:true});
  el('vocal-form').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await waitFor(()=>el('vocal-stage').textContent==='Separating vocals and instruments…');
  const input=el('vocal-file');selectLanguage('id');assert.equal(el('vocal-stage').textContent,stage);assert.equal(el('vocal-start').value,'12');assert.equal(el('vocal-file'),input);assert.equal(input.files[0].name,'fixture.wav');
  status='complete';selectLanguage('en');await waitFor(()=>!el('vocal-results').hidden);
  assert.equal(el('vocal-status').textContent,'Vocals and instrumental ready.');assert.equal(el('download-vocals').textContent,'Download vocals WAV');assert.equal(el('download-vocals').getAttribute('href'),'/vocals.wav?download=1');
  setText(el('vocal-status'),'Pilih rentang valid maksimal 8 menit.');assert.equal(el('vocal-status').textContent,'Choose a valid range up to 8 minutes long.');
});

test('literal content, appended notices and markup-like error text are safe across repeated switches',async()=>{
  await mount('/chord-progressions.html');const node=el('sequence-status');
  setText(node,'Hasil dan audio dipulihkan dari project.');appendText(node,' Buka kembali melalui Song Library atau alamat halaman ini.');
  selectLanguage('en');assert.equal(node.textContent,'Results and audio restored from the project. Reopen it from Song Library or this page’s address.');
  setUserText(node,'Hapus');selectLanguage('id');selectLanguage('en');assert.equal(node.textContent,'Hapus');
  setText(node,'Perangkat: <img src=x onerror=alert(1)> $&.');assert.equal(node.children.length,0);assert.match(node.textContent,/<img/);
  initI18n();selectLanguage('id');assert.match(node.textContent,/^Perangkat:/);
});

test('all five menus translate shared chrome and page copy in both directions',async()=>{
  for(const path of ['/','/vocal-remover.html','/chord-identifier.html','/chord-progressions.html','/songs.html']){
    await mount(path,'id');
    assert.equal(document.querySelector('.brand small').textContent,'STUDIO MUSIK LOKAL');
    assert.equal(document.querySelector('footer .muted').textContent,'Dengarkan. Pelajari. Mainkan.');
    assert.doesNotMatch(document.body.textContent,/LOCAL MUSIC STUDIO|Song Library|Simpan ke Library|Original/);
    selectLanguage('en');
    const walker=document.createTreeWalker(document.body,dom.window.NodeFilter.SHOW_TEXT);
    let node;
    while(node=walker.nextNode()){
      if(node.parentElement.closest('script,style,[data-i18n-skip],#result-title,.song-card h2,#song-detail h2'))continue;
      assert.doesNotMatch(node.textContent,/\b(Pilih|Simpan|Hapus|Mikrofon|Pemula|Jeda|Belum|Perangkat|Progresi|Linimasa|Transposisi|Asli)\b/,path+': '+node.textContent);
    }
    selectLanguage('id');assert.equal(el('language-select').value,'id');assert.equal(el('original').textContent,'Asli');
  }
});

test('native form validation follows locale and clears after correcting input',async()=>{
  await mount('/chord-progressions.html','en');const bpm=el('bpm');
  bpm.value='20';assert.equal(bpm.checkValidity(),false);assert.equal(bpm.validationMessage,'Minimum value: 40.');
  selectLanguage('id');assert.equal(bpm.validationMessage,'Nilai minimal 40.');
  bpm.value='100';bpm.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(bpm.checkValidity(),true);
  bpm.value='';bpm.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(bpm.checkValidity(),false);assert.equal(bpm.validationMessage,'Isi kolom ini terlebih dahulu.');
  await mount('/vocal-remover.html','en');assert.equal(el('vocal-file').checkValidity(),false);assert.equal(el('vocal-file').validationMessage,'Choose a file first.');
  selectLanguage('id');assert.equal(el('vocal-file-name').textContent,'Pilih file…');assert.equal(el('vocal-file').validationMessage,'Pilih file terlebih dahulu.');
  Object.defineProperty(el('vocal-file'),'files',{value:[new File(['test'],'Original.wav')],configurable:true});el('vocal-file').dispatchEvent(new dom.window.Event('change',{bubbles:true}));
  selectLanguage('en');assert.equal(el('vocal-file-name').textContent,'Original.wav');assert.equal(el('stem-vocals').getAttribute('aria-label'),'Vocal audio');
});

test('English count grammar and generated progression titles localize while hardware names stay literal',async()=>{
  assert.equal(translate('1 dari 1 koleksi','en'),'1 of 1 item');
  assert.equal(translate('1–1 dari 1 segmen','en'),'1–1 of 1 segment');
  assert.equal(translate('1 input tersedia. Pilih mikrofon atau audio interface yang digunakan.','en'),'1 input available. Choose your microphone or audio interface.');
  assert.equal(translate('Progresi C mayor: C – G – Am – F','en'),'Progression C major: C – G – Am – F');
  assert.equal(translate('Jeda · 0:01','en'),'Rest · 0:01');
  await mount('/chord-identifier.html','id');
  const option=localizedOption('Original','literal-device',true);el('mic-input').append(option);selectLanguage('en');selectLanguage('id');assert.equal(option.textContent,'Original');
});
