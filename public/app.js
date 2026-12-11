import {initI18n, localize, setText, setUserText, appendText, setAttributeText, localizedOption} from './i18n.js';
import {transpose,simplify,bestCapo,formatTime,chordNotes,NOTES} from './music.js';
import {diagram} from './diagrams.js';
import {demoWav} from './demo.js';
import {saveSong,getSong,getSongBySource,getLatestSong} from './library.js';
import {identifySource} from './source-identity.js';
import {canReuse,needsUpgrade,rememberSong,lastSong,forgetLastSong} from './analysis-cache.js';
initI18n();
const $=id=>document.getElementById(id);
let selectedFile=null, result=null, offset=0, beginner=false, instrument='guitar', capo=0;
let audioUrl=null, worker=null, controller=null, generation=0, activeIndex=-1, busy=false;
let currentBlob=null,currentSongId=null;
let timelinePage=0,followTimeline=true;
const pageSize=12;
const audio=$('audio');

function showError(message) { setText($('error'),message); $('error').hidden=false; setText($('status'),''); }
function clearError() { $('error').hidden=true; setText($('error'),''); }
function setBusy(value) {
  busy=value; $('source-fields').disabled=value; $('progress-area').hidden=!value;
  $('reanalyze').disabled=value||!currentBlob;
  $('save-song').disabled=value;
  $('source-form').setAttribute('aria-busy',String(value));
}
function clearSource() {selectedFile=null; $('audio-file').value=''; $('youtube-url').value=''; setText($('file-label'),'Pilih atau jatuhkan file audio'); clearError();}
function chooseFile(file) {
  if (busy || !file) return;
  clearError();
  if (file.size>256*1024*1024) { clearSource(); showError('File terlalu besar. Pilih audio/video maksimal 256 MB.'); return; }
  if (!/\.(mp3|wav|m4a|mp4|ogg|opus|flac|aac|webm)$/i.test(file.name)) { clearSource(); showError('Format belum didukung. Coba MP3, WAV, M4A, OGG, FLAC, atau WebM.'); return; }
  selectedFile=file; $('youtube-url').value=''; setUserText($('file-label'),file.name);
}
$('audio-file').addEventListener('change',e=>chooseFile(e.target.files[0]));
$('clear-source').addEventListener('click',clearSource);
$('youtube-url').addEventListener('input',()=>{selectedFile=null; $('audio-file').value=''; setText($('file-label'),'Pilih atau jatuhkan file audio'); clearError();});
for (const name of ['dragenter','dragover']) $('dropzone').addEventListener(name,e=>{e.preventDefault(); if(!busy)$('dropzone').classList.add('dragover');});
for (const name of ['dragleave','drop']) $('dropzone').addEventListener(name,e=>{e.preventDefault(); $('dropzone').classList.remove('dragover');});
$('dropzone').addEventListener('drop',e=>chooseFile(e.dataTransfer.files[0]));

async function analyzeFile(file, id) {
  const start=performance.now();
  setText($('progress-label'),'Membaca audio…'); $('progress').value=0;
  const context=new AudioContext({sampleRate:11025});
  let decoded;
  try {decoded=await context.decodeAudioData(await file.arrayBuffer());}
  catch {throw new Error('Audio tidak dapat dibaca. Coba konversi file ke WAV atau MP3.');}
  finally {await context.close();}
  if (id!==generation) return;
  if (!decoded.length || decoded.duration<=0) throw new Error('Audio kosong. Pilih file lain.');
  if (decoded.duration>1800) throw new Error('Audio lebih dari 30 menit. Potong rekaman sebelum menganalisis.');
  const rate=11025;
  const offline=new OfflineAudioContext(1,Math.ceil(decoded.duration*rate),rate);
  const source=offline.createBufferSource(); source.buffer=decoded; source.connect(offline.destination); source.start();
  const rendered=await offline.startRendering();
  if (id!==generation) return;
  const samples=rendered.getChannelData(0).slice();
  setText($('progress-label'),'Menganalisis harmoni…');
  const analysis=await new Promise((resolve,reject)=>{
    worker=new Worker('/analysis-worker.js',{type:'module'});
    worker.onmessage=({data})=>{
      if(data.type==='progress')$('progress').value=data.value;
      if(data.type==='result')resolve(data.result);
      if(data.type==='error')reject(new Error(data.message));
    };
    worker.onerror=()=>reject(new Error('Mesin analisis berhenti. Muat ulang halaman lalu coba lagi.'));
    controller.signal.addEventListener('abort',()=>reject(new DOMException('Canceled','AbortError')),{once:true});
    worker.postMessage({samples,sampleRate:rate},[samples.buffer]);
  });
  if(id!==generation)return;
  return {...analysis,source:file.name,analysisSeconds:(performance.now()-start)/1000};
}
function showResult(file){
  audio.pause();
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  if(file){audioUrl=URL.createObjectURL(file); audio.src=audioUrl;}else{audio.removeAttribute('src');audio.load();}
  offset=0; beginner=false; activeIndex=-1;timelinePage=0;followTimeline=true;
  setText($('key'),result.key);
  setText($('chord-count'),result.chords.filter(e=>e.chord!=='N').length);
  setText($('duration'),formatTime(result.duration));
  setText($('elapsed'),`${(result.analysisSeconds||0).toFixed(1)} dtk`);
  setUserText($('result-title'),result.source);
  $('reanalyze').disabled=busy||!file;
  $('results').hidden=false;
  render();
}

function rememberCurrentSong(){
  const remembered=rememberSong(currentSongId);
  if(!remembered)appendText($('save-status'),' Buka kembali melalui Song Library atau alamat halaman ini.');
}
function openSaved(song,message){
  result=song.result;currentBlob=song.audio;currentSongId=song.id;
  showResult(song.audio);setText($('save-song'),'Simpan ulang');
  setText($('save-status'),message);rememberCurrentSong();
}
async function persistResult(id=generation){
  try{
    const saved=await saveSong(result,currentBlob,currentSongId||undefined);
    if(id!==generation)return;
    currentSongId=saved.id;setText($('save-song'),'Simpan ulang');
    setText($('save-status'),'Chord dan audio tersimpan otomatis di project. Bisa dibuka dari browser lain di komputer ini.');
    rememberCurrentSong();
  }catch{
    if(id!==generation)return;
    setText($('save-song'),'Coba simpan lagi');
    setText($('save-status'),'Belum tersimpan di project. Periksa server dan ruang disk; jangan tutup halaman. Coba simpan lagi atau ekspor JSON.');
  }
}
async function run(file,options={}) {
  if(busy)return;
  clearError(); const id=++generation; controller=new AbortController();
  setBusy(true); audio.pause(); setText($('status'),'');
  try {
    if(!file&&!$('youtube-url').value.trim())throw new Error('Pilih file audio atau masukkan link YouTube terlebih dahulu.');
    setText($('progress-label'),'Memeriksa hasil tersimpan…');$('progress').removeAttribute('value');
    const sourceIdentity=options.sourceIdentity||await identifySource(file,$('youtube-url').value.trim());
    if(id!==generation)return;
    let cached=options.record;
    if(!cached)cached=await getSongBySource(sourceIdentity.key);
    if(id!==generation)return;
    if(!options.force&&canReuse(cached)){
      openSaved(cached,'Menggunakan hasil tersimpan untuk sumber yang sama. Audio tidak diambil atau dianalisis ulang.');
      setText($('status'),'Chord siap dari penyimpanan project.');
      return;
    }
    let prepared=options.prepared;
    if(cached?.audio){file=new File([cached.audio],cached.result.source,{type:cached.audio.type});prepared=true;}
    const title=options.title||cached?.result.source||sourceIdentity.name;
    if(!file) {
      setText($('progress-label'),'Mengambil audio YouTube…'); $('progress').removeAttribute('value');
      const response=await fetch('/api/youtube',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:sourceIdentity.url}),signal:controller.signal});
      if(!response.ok){const data=await response.json();throw new Error(data.error||'Audio YouTube gagal diambil.');}
      const blob=await response.blob();
      file=new File([blob],`${decodeURIComponent(response.headers.get('X-Audio-Title')||'YouTube-'+response.headers.get('X-Video-Id'))}.m4a`,{type:blob.type});
    }else if(!prepared&&(file.size>30*1024*1024||/\.(mp4|webm)$/i.test(file.name))){
      setText($('progress-label'),'Mengekstrak audio di komputer ini…');$('progress').removeAttribute('value');
      const response=await fetch('/api/prepare',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file,signal:controller.signal});
      if(!response.ok){const data=await response.json();throw new Error(data.error||'Ekstraksi audio gagal.');}
      file=new File([await response.blob()],file.name.replace(/\.[^.]+$/,'.m4a'),{type:'audio/mp4'});
    }
    if(id!==generation)return;
    const analysis=await analyzeFile(file,id);
    if(id!==generation||!analysis)return;
    result={...analysis,source:title||file.name,sourceIdentity};
    currentSongId=cached?.id||null;currentBlob=file;
    showResult(file);setText($('save-status'),'Menyimpan hasil dan audio…');
    await persistResult(id);
    if(id!==generation)return;
    setText($('status'),result.chords.some(e=>e.chord!=='N')?'Chord siap. Putar audio untuk mulai latihan.':'Tidak ada harmoni yang terdeteksi. Coba rekaman dengan instrumen yang lebih jelas.');
    $('result-title').focus({preventScroll:true});
    $('results').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
  } catch(error) {if(id===generation && error.name!=='AbortError')showError(error.message);}
  finally {if(id===generation){worker?.terminate(); worker=null; setBusy(false);}}
}
$('source-form').addEventListener('submit',e=>{e.preventDefault();run(selectedFile);});
$('demo').addEventListener('click',()=>run(new File([demoWav()],'Demo — C G Am F.wav',{type:'audio/wav'})));
$('reanalyze').addEventListener('click',()=>{if(currentBlob&&result)run(new File([currentBlob],result.source,{type:currentBlob.type}),{force:true,prepared:true,sourceIdentity:result.sourceIdentity,record:currentSongId?{id:currentSongId,result,audio:currentBlob}:undefined});});
$('cancel').addEventListener('click',()=>{generation++;controller?.abort();worker?.terminate();worker=null;setBusy(false);setText($('status'),'Analisis dibatalkan.');});

function displayChord(chord) {return transpose(beginner?simplify(chord):chord,offset-(beginner?capo:0));}
function indexAt(time) {
  if(!result)return -1;
  for(let i=result.chords.length-1;i>=0;i--)if(time>=result.chords[i].time)return i;
  return 0;
}
function renderStage(index) {
  $('chord-stage').replaceChildren();
  for(const [delta,label] of [[-1,'SEBELUMNYA'],[0,'SEKARANG'],[1,'BERIKUTNYA']]) {
    const event=result.chords[index+delta];
    const chord=event?displayChord(event.chord):'—';
    const card=document.createElement('div');card.className=`chord-card${delta===0?' current':''}`;
    const tag=document.createElement('span');setText(tag,label);
    const title=document.createElement('strong');if(chord==='N')setText(title,'Jeda');else setUserText(title,chord);
    const notes=document.createElement('p');notes.className='diagram-notes';setText(notes,chordNotes(chord).map(n=>NOTES[n]).join(' · ')||'Jeda');
    card.append(tag,title,diagram(chord,instrument),notes);$('chord-stage').append(card);
  }
}
function sync(force=false) {
  if(!result)return;
  const index=indexAt(audio.currentTime);
  if(index===activeIndex&&!force)return;
  activeIndex=index;renderStage(index);
  if(followTimeline&&Math.floor(index/pageSize)!==timelinePage){timelinePage=Math.floor(index/pageSize);renderTimeline();}
  [...$('timeline').children].forEach((button,i)=>{
    const current=Number(button.dataset.index)===index;
    button.classList.toggle('active',current);
    if(current)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
  });
}
function render() {
  if(!result)return;
  capo=bestCapo(result.chords,offset);
  setText($('transpose-value'),offset>0?`+${offset}`:offset);
  $('up').disabled=offset>=12;$('down').disabled=offset<=-12;
  $('original').setAttribute('aria-pressed',String(!beginner));$('beginner').setAttribute('aria-pressed',String(beginner));
  $('guitar').setAttribute('aria-pressed',String(instrument==='guitar'));$('piano').setAttribute('aria-pressed',String(instrument==='piano'));
  $('capo').hidden=!beginner;
  setText($('capo'),`Mode pemula: bentuk chord disederhanakan. ${capo ? `Pasang capo di fret ${capo}.`:'Tanpa capo.'} Nama chord menunjukkan bentuk yang dimainkan.`);
  renderTimeline();
  sync(true);
}
function renderTimeline(){
  const start=timelinePage*pageSize,end=Math.min(start+pageSize,result.chords.length);
  $('timeline').replaceChildren();
  result.chords.slice(start,end).forEach((event,i)=>{
    const button=document.createElement('button');button.type='button';
    button.dataset.index=start+i;
    const name=document.createElement('span');setText(name,event.chord==='N'?'Jeda':displayChord(event.chord));
    const time=document.createElement('small');setText(time,`${formatTime(event.time)}.${Math.floor(event.time*10+.0001)%10}`);
    button.append(name,time);
    setAttributeText(button,'aria-label',`${event.chord==='N'?'Jeda':displayChord(event.chord)} pada ${formatTime(event.time)}`);
    button.addEventListener('click',()=>{audio.currentTime=event.time;sync(true);});$('timeline').append(button);
  });
  setText($('timeline-range'),`${start+1}–${end} dari ${result.chords.length} segmen`);
  const pages=Math.ceil(result.chords.length/pageSize);
  $('timeline-page').replaceChildren(...Array.from({length:pages},(_,page)=>localizedOption(`${page+1} · ${formatTime(result.chords[page*pageSize].time)}`,String(page))));
  $('timeline-page').value=String(timelinePage);
  $('timeline-prev').disabled=timelinePage===0;$('timeline-next').disabled=end===result.chords.length;
  $('timeline-follow').setAttribute('aria-pressed',String(followTimeline));
}
for(const [id,delta]of [['timeline-prev',-1],['timeline-next',1]])$(id).addEventListener('click',()=>{if(!result)return;followTimeline=false;timelinePage=Math.max(0,Math.min(Math.ceil(result.chords.length/pageSize)-1,timelinePage+delta));renderTimeline();sync(true);});
$('timeline-follow').addEventListener('click',()=>{followTimeline=!followTimeline;renderTimeline();sync(true);});
$('timeline-page').addEventListener('change',()=>{if(!result)return;timelinePage=Number($('timeline-page').value);followTimeline=false;renderTimeline();sync(true);});
audio.addEventListener('timeupdate',()=>sync());audio.addEventListener('seeked',()=>sync(true));audio.addEventListener('ended',()=>sync(true));
for(const [id,action] of Object.entries({original:()=>beginner=false,beginner:()=>beginner=true,guitar:()=>instrument='guitar',piano:()=>instrument='piano',up:()=>offset=Math.min(12,offset+1),down:()=>offset=Math.max(-12,offset-1),'reset-transpose':()=>offset=0})) $(id).addEventListener('click',()=>{action();render();});
$('another').addEventListener('click',()=>{audio.pause();$('studio').scrollIntoView({behavior:'smooth'});$('audio-file').focus({preventScroll:true});});
$('export').addEventListener('click',()=>{
  if(!result)return;
  const payload={...result,transpose:offset,beginner,capo:beginner?capo:0,chords:result.chords.map(e=>({...e,displayChord:displayChord(e.chord)}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='chord-analysis.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
$('save-song').addEventListener('click',async()=>{
  if(!result||busy)return;$('save-song').disabled=true;
  await persistResult();$('save-song').disabled=busy;
});
async function restoreLastResult(){
  const explicitId=new URLSearchParams(location.search).get('song'),savedId=explicitId||lastSong();
  const id=++generation;setBusy(true);
  setText($('progress-label'),'Memuat Library project…');$('progress').removeAttribute('value');
  try{
    let song=savedId?await getSong(savedId):await getLatestSong();
    if(id!==generation)return;
    if(!song&&savedId&&!explicitId){forgetLastSong();song=await getLatestSong();if(id!==generation)return;}
    if(!song){if(lastSong()===savedId)forgetLastSong();if(explicitId)showError('Lagu tidak ditemukan di Library project.');return;}
    openSaved(song,'Hasil dan audio dipulihkan dari project.');
    if(needsUpgrade(song)){
      if(!song.audio){setText($('save-status'),'Hasil memakai versi deteksi lama. Pilih kembali sumber audio untuk memperbaruinya.');return;}
      setText($('save-status'),'Versi deteksi berubah. Memperbarui chord dari audio tersimpan…');
      setBusy(false);
      await run(new File([song.audio],song.result.source,{type:song.audio.type}),{prepared:true,sourceIdentity:song.result.sourceIdentity,record:song});
    }
  }catch{if(id===generation)showError('Hasil tersimpan tidak dapat dibaca. Pilih sumber audio atau coba muat ulang.');}
  finally{if(id===generation)setBusy(false);}
}
if(['/', '/index.html', '/chord-finder.html'].includes(location.pathname))restoreLastResult();
fetch('/api/health').then(r=>r.json()).then(data=>{if(!data.youtube)setText($('youtube-help'),'YouTube memerlukan yt-dlp. Jalankan npm run setup:youtube sekali di folder project.');}).catch(()=>{});

localize(document);
