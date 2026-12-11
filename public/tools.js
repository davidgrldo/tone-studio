import {initI18n, localize, setText, setUserText, setAttributeText, localizedOption, translate} from './i18n.js';
import {NOTES,formatTime,chordNotes} from './music.js';
import {diagram} from './diagrams.js';
import {diatonicChords,synthChord,progressionWav} from './progressions.js';
import {saveSong,listSongs,deleteSong} from './library.js';
import {demoWav} from './demo.js';
import {MicStability} from './mic-stability.js';
const routes={'/vocal-remover.html':'vocal','/chord-identifier.html':'mic','/chord-progressions.html':'progressions','/songs.html':'library'};
const page=routes[location.pathname]||'finder';
initI18n();
const $=id=>document.getElementById(id), view=$('tool-view');
document.body.dataset.page=page;
function setMenuOpen(open){
  $('nav-toggle').setAttribute('aria-expanded',String(open));
  setAttributeText($('nav-toggle'),'aria-label',open?'Tutup menu':'Menu');
  setText($('nav-toggle'),open?'Tutup':'Menu');
}
$('nav-toggle').onclick=()=>setMenuOpen($('nav-toggle').getAttribute('aria-expanded')!=='true');
$('main-nav').addEventListener('keydown',event=>{if(event.key==='Escape'){setMenuOpen(false);$('nav-toggle').focus();}});
document.querySelector(`[data-nav="${page}"]`).classList.add('selected');
document.querySelector(`[data-nav="${page}"]`).setAttribute('aria-current','page');
if(page!=='finder'){$('finder-view').hidden=true;view.hidden=false;}
function intro(title,description){return `<section class="intro tool-intro"><p class="eyebrow">TONE STUDIO / LOCAL MUSIC STUDIO</p><h1>${title}</h1><p>${description}</p></section>`;}
function button(label,click,className='secondary'){const el=document.createElement('button');el.type='button';setText(el,label);el.className=className;el.addEventListener('click',click);return el;}
function downloadJSON(value,name){const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

if(page==='progressions'){
  setText(document.querySelector('title'),'Progressions — Tone Studio');
  view.innerHTML=intro('Susun progresimu.','Pilih nada dasar, rangkai chord, lalu dengarkan dengan tempo latihanmu.')+`
    <section class="tool-panel"><div class="field-row"><div><label for="key-root">Nada dasar</label><select id="key-root"></select></div><div><label for="key-mode">Tangga nada</label><select id="key-mode"><option value="major">Mayor</option><option value="minor">Minor natural</option></select></div><div><label for="bpm">Tempo (BPM)</label><input id="bpm" type="number" min="40" max="220" value="100" required></div></div>
    <h2>Chord diatonik</h2><div id="diatonic" class="chord-options"></div><h2>Progresi umum</h2><div id="presets" class="inline-actions"></div>
    <div class="section-heading"><h2>Progresi kamu</h2><span class="muted">4 ketuk per chord · maks. 32 chord</span></div><div id="sequence" class="sequence"></div>
    <div class="inline-actions"><button id="play-sequence" class="primary">Putar progresi</button><button id="copy-sequence">Salin chord</button><button id="save-sequence">Simpan ke Library</button><button id="clear-sequence">Kosongkan</button></div><p id="sequence-status" role="status"></p>
    <div id="sequence-diagram" class="preview-diagram"></div></section>`;
  NOTES.forEach((note,i)=>$('key-root').add(localizedOption(note,String(i))));
  let sequence=[],context=null,timers=[],playing=false;
  function stop(){for(const timer of timers)clearTimeout(timer);timers=[];context?.close();context=null;playing=false;setText($('play-sequence'),'Putar progresi');document.querySelectorAll('.sequence-item').forEach(el=>el.classList.remove('playing'));}
  function render(){
    $('sequence').replaceChildren();
    for(const id of ['play-sequence','copy-sequence','save-sequence','clear-sequence'])$(id).disabled=!sequence.length;
    if(!sequence.length){const p=document.createElement('p');p.className='muted';setText(p,'Pilih chord di atas atau gunakan preset untuk mulai.');$('sequence').append(p);return;}
    sequence.forEach((chord,index)=>{
      const item=document.createElement('div');item.className='sequence-item';
      const choose=button(chord,()=>{$('sequence-diagram').replaceChildren(diagram(chord,'guitar'),diagram(chord,'piano'));},'chord-name');
      const left=button('‹',()=>{stop();if(index){[sequence[index-1],sequence[index]]=[sequence[index],sequence[index-1]];render();}},'small-button');setAttributeText(left,'aria-label',`Geser chord ${index+1} ke kiri`);left.disabled=index===0;
      const remove=button('×',()=>{stop();sequence.splice(index,1);render();},'small-button');setAttributeText(remove,'aria-label',`Hapus chord ${index+1}`);
      const number=document.createElement('span');number.className='sequence-number';setText(number,String(index+1).padStart(2,'0'));
      item.append(number,choose,left,remove);$('sequence').append(item);
    });
  }
  function build(){
    stop();const chords=diatonicChords($('key-root').value,$('key-mode').value==='minor');
    $('diatonic').replaceChildren(...chords.map(chord=>button(chord,()=>{if(sequence.length>=32){setText($('sequence-status'),'Maksimal 32 chord.');return;}stop();sequence.push(chord);render();$('sequence-diagram').replaceChildren(diagram(chord,'guitar'),diagram(chord,'piano'));})));
    const presets=$('key-mode').value==='minor'?[['i – VI – III – VII',[0,5,2,6]],['i – iv – v',[0,3,4]],['i – VII – VI – VII',[0,6,5,6]]]:[['I – V – vi – IV',[0,4,5,3]],['ii – V – I',[1,4,0]],['I – IV – V – I',[0,3,4,0]]];
    $('presets').replaceChildren(...presets.map(([label,degrees])=>button(label,()=>{stop();sequence=degrees.map(i=>chords[i]);render();setText($('sequence-status'),sequence.join(' · '));})));
  }
  $('key-root').onchange=()=>{sequence=[];build();render();};$('key-mode').onchange=()=>{sequence=[];build();render();};$('bpm').onchange=stop;
  $('play-sequence').onclick=async()=>{
    if(playing){stop();return;}if(!sequence.length){setText($('sequence-status'),'Tambahkan chord terlebih dahulu.');return;}
    if(!$('bpm').reportValidity())return;
    const duration=240/Number($('bpm').value);context=new AudioContext();await context.resume();playing=true;setText($('play-sequence'),'Hentikan');
    sequence.forEach((chord,i)=>{
      synthChord(context,chord,context.currentTime+i*duration+.05,duration*.95);
      timers.push(setTimeout(()=>{document.querySelectorAll('.sequence-item').forEach((el,j)=>el.classList.toggle('playing',i===j));setText($('sequence-status'),`Memainkan ${chord}, chord ${i+1} dari ${sequence.length}`);},i*duration*1000));
    });timers.push(setTimeout(()=>{stop();setText($('sequence-status'),'Progresi selesai.');},sequence.length*duration*1000+100));
  };
  $('clear-sequence').onclick=()=>{stop();sequence=[];render();$('sequence-diagram').replaceChildren();setText($('sequence-status'),'Progresi dikosongkan.');};
  $('copy-sequence').onclick=async()=>{try{await navigator.clipboard.writeText(sequence.join(' – '));setText($('sequence-status'),'Chord disalin.');}catch{setText($('sequence-status'),`Salin manual: ${sequence.join(' – ')}`);}};
  $('save-sequence').onclick=async()=>{
    if(!sequence.length)return;if(!$('bpm').reportValidity())return;
    const duration=240/Number($('bpm').value),key=NOTES[Number($('key-root').value)]+($('key-mode').value==='minor'?' minor':' mayor');
    const chords=sequence.map((chord,i)=>({chord,time:i*duration,duration}));
    try{await saveSong({source:translate(`Progresi ${key}: ${sequence.join(' – ')}`),key,duration:sequence.length*duration,engine:'progression-builder',bpm:Number($('bpm').value),chords},progressionWav(chords));setText($('sequence-status'),'Progresi tersimpan di Song Library.');}
    catch{setText($('sequence-status'),'Library belum tersimpan. Periksa server lokal dan ruang disk project.');}
  };addEventListener('pagehide',stop);build();render();
}

if(page==='library'){
  setText(document.querySelector('title'),'Song Library — Tone Studio');
  view.innerHTML=intro('Koleksi latihanmu.','Chord, audio, dan progresi tersimpan di project. Buka koleksi yang sama dari browser lain di komputer ini.')+`
    <section class="tool-panel"><div class="field-row"><div class="grow"><label for="song-search">Cari judul atau chord</label><input type="search" id="song-search" placeholder="Cari di library lokal…"></div><div><label for="song-filter">Jenis koleksi</label><select id="song-filter"><option value="all">Semua</option><option value="audio">Analisis audio</option><option value="progression">Progresi</option></select></div></div>
    <p id="library-count" class="muted"></p><div id="song-list" class="song-list"></div><p id="library-status" role="status"></p><div id="undo-area" hidden><button id="undo-delete">Urungkan hapus</button></div><div id="song-detail" hidden></div></section>`;
  let records=[],deleted=null;
  async function refresh(){try{records=(await listSongs()).sort((a,b)=>b.updated-a.updated);render();}catch{setText($('library-status'),'Library project tidak tersedia. Periksa server lokal.');}}
  function render(){
    const query=$('song-search').value.toLowerCase(),filter=$('song-filter').value;
    const matches=records.filter(song=>(song.title+' '+song.result.chords.map(c=>c.chord).join(' ')).toLowerCase().includes(query)&&(filter==='all'||(filter==='progression')===(song.result.engine==='progression-builder')));
    setText($('library-count'),`${matches.length} dari ${records.length} koleksi`);$('song-list').replaceChildren();
    if(!matches.length){const p=document.createElement('p');p.className='empty-state';setText(p,records.length?'Tidak ada koleksi yang cocok.':'Library masih kosong. Analisis audio atau susun progresi, lalu pilih Simpan ke Library.');$('song-list').append(p);}
    for(const song of matches){
      const card=document.createElement('article');card.className='song-card';const title=document.createElement('h2');setUserText(title,song.title);
      const detail=document.createElement('p');detail.className='muted';setText(detail,`${song.result.key} · ${formatTime(song.result.duration)} · ${song.result.chords.length} segmen · ${song.audio?'Audio tersimpan':'Progresi'}`);
      const actions=document.createElement('div');actions.className='inline-actions';
      const open=button('Lihat chord',()=>{
        const heading=document.createElement('h2');setUserText(heading,song.title);const chords=document.createElement('div');chords.className='chord-options';
        const preview=document.createElement('div');preview.className='preview-diagram';
        for(const event of song.result.chords)chords.append(button(`${event.chord==='N'?'Jeda':event.chord} · ${formatTime(event.time)}`,()=>preview.replaceChildren(diagram(event.chord,'guitar'),diagram(event.chord,'piano'))));
        const close=button('Tutup detail',()=>{$('song-detail').hidden=true;open.focus();});
        heading.tabIndex=-1;$('song-detail').replaceChildren(heading,close,chords,preview);$('song-detail').hidden=false;heading.focus();
      });
      const player=document.createElement('a');player.href=`/?song=${encodeURIComponent(song.id)}`;player.className='button-link';setText(player,'Buka di Chord Finder');
      actions.append(open,player,button('Ekspor JSON',()=>downloadJSON(song.result,'chord-analysis.json')),button('Hapus',async()=>{try{await deleteSong(song.id);deleted=song;$('undo-area').hidden=false;$('song-detail').hidden=true;setText($('library-status'),'Koleksi dihapus. Anda dapat mengurungkannya sebelum meninggalkan halaman.');await refresh();}catch{setText($('library-status'),'Gagal menghapus koleksi.');}}));
      card.append(title,detail,actions);$('song-list').append(card);
    }
  }
  $('song-search').oninput=render;$('song-filter').onchange=render;
  $('undo-delete').onclick=async()=>{if(!deleted)return;try{await saveSong(deleted.result,deleted.audio,deleted.id);deleted=null;$('undo-area').hidden=true;setText($('library-status'),'Koleksi dipulihkan.');await refresh();}catch{setText($('library-status'),'Pemulihan gagal. Periksa server lokal dan ruang disk project.');}};refresh();
}

if(page==='mic'){
  setText(document.querySelector('title'),'Chord Identifier (Mic) — Tone Studio');
  view.innerHTML=intro('Chord apa yang kamu mainkan?','Mainkan gitar atau piano dekat mikrofon. Lihat estimasi chord secara langsung.')+`
    <section class="tool-panel mic-panel"><div class="mic-setup"><p>Mikrofon hanya aktif setelah Anda menekan Mulai. Audio tidak direkam atau dikirim ke server.</p><div class="field-row"><div><label for="mic-input">Perangkat input</label><select id="mic-input" aria-describedby="mic-selected"><option value="">Default sistem</option></select><p id="mic-selected" class="muted"><span>Input terpilih:</span> <span id="mic-selected-name">Mikrofon default sistem</span></p></div><button id="mic-refresh" type="button">Periksa perangkat</button></div><p id="mic-permission" class="muted" role="status"></p><p id="mic-device-status" class="muted" role="status"></p><div class="inline-actions"><button id="mic-start" class="primary">Mulai mikrofon</button><button id="mic-demo">Uji dengan demo</button><button id="mic-stop" disabled>Hentikan</button></div>
    <p id="mic-status" role="status">Belum mendengarkan.</p><label for="mic-level">Level input</label><meter id="mic-level" min="0" max="1" value="0"></meter></div>
    <div class="mic-readout"><p class="eyebrow">CHORD TERDETEKSI</p><strong class="live-chord" id="live-chord">—</strong><p id="mic-notes" class="muted">Mainkan satu chord dengan jelas.</p><p id="mic-stability" class="muted" role="status">Tahan chord 1–2 detik. Chord seventh memerlukan konfirmasi lebih lama.</p><div id="mic-diagrams" class="preview-diagram"></div></div>
    <div class="mic-history-section"><h2>Riwayat chord sesi ini</h2><div id="mic-history" class="chord-options"></div><p class="muted">Hasil adalah estimasi harmonik. Rekaman ramai atau suara percakapan dapat terbaca sebagai chord.</p></div></section>`;
  let context,stream,timer,permissionHint,worker,busy=false,source,starting=false,token=0,last='',history=[];
  const stability=new MicStability();
  let deviceRefresh=0,inputLabels=new Map();
  function showSelectedInput(){
    const selected=inputLabels.get($('mic-input').value);
    if(selected?.literal)setUserText($('mic-selected-name'),selected.label);
    else setText($('mic-selected-name'),selected?.label||'Mikrofon default sistem');
  }
  $('mic-input').onchange=showSelectedInput;
  async function refreshInputs(){
    const refresh=++deviceRefresh;
    if(navigator.permissions?.query)navigator.permissions.query({name:'microphone'}).then(permission=>{if(refresh===deviceRefresh)setText($('mic-permission'),`Izin mikrofon browser: ${{granted:'diizinkan',denied:'ditolak',prompt:'belum diberikan'}[permission.state]||permission.state}.`);}).catch(()=>{setText($('mic-permission'),'Status izin tidak tersedia pada browser ini.');});
    else setText($('mic-permission'),'Status izin tidak tersedia pada browser ini.');
    if(!navigator.mediaDevices?.enumerateDevices){setText($('mic-device-status'),'Daftar perangkat tidak tersedia pada browser ini.');return;}
    setText($('mic-device-status'),'Memeriksa perangkat input…');
    try{
      const devices=(await navigator.mediaDevices.enumerateDevices()).filter(device=>device.kind==='audioinput');if(refresh!==deviceRefresh)return;
      const selected=$('mic-input').value;$('mic-input').replaceChildren(localizedOption('Default sistem',''));inputLabels=new Map();
      devices.filter(device=>device.deviceId).forEach((device,i)=>{const label=device.label||`Mikrofon ${i+1}`,literal=Boolean(device.label);inputLabels.set(device.deviceId,{label,literal});$('mic-input').add(localizedOption(label,device.deviceId,literal));});
      if([...$('mic-input').options].some(option=>option.value===selected))$('mic-input').value=selected;
      showSelectedInput();
      setText($('mic-device-status'),devices.length?`${devices.length} input tersedia. Pilih mikrofon atau audio interface yang digunakan.`:'Belum ada input yang terlihat. Periksa izin browser dan sambungan mikrofon.');
    }catch(error){setText($('mic-device-status'),`Daftar input tidak dapat dibaca: ${error.message}`);}
  }
  $('mic-refresh').onclick=refreshInputs;refreshInputs();
  async function stop(){token++;clearTimeout(permissionHint);clearInterval(timer);timer=null;worker?.terminate();worker=null;stream?.getTracks().forEach(track=>track.stop());stream=null;source?.disconnect();source=null;const old=context;context=null;if(old&&old.state!=='closed')await old.close();busy=false;starting=false;$('mic-start').disabled=false;$('mic-demo').disabled=false;$('mic-input').disabled=false;$('mic-stop').disabled=true;$('mic-level').value=0;setText($('mic-stability'),'Sesi berhenti. Chord terakhir tersimpan dalam riwayat sesi.');}
  async function start(demo){
    if(starting||context)return;
    if(document.visibilityState==='hidden'){setText($('mic-status'),'Buka tab ini terlebih dahulu, lalu tekan Mulai mikrofon.');return;}
    starting=true;const run=++token;$('mic-start').disabled=true;$('mic-demo').disabled=true;$('mic-input').disabled=true;$('mic-stop').disabled=false;
    setText($('mic-status'),demo?'Menyiapkan audio demo…':'Menyiapkan pemrosesan audio…');
    try{
      context=new AudioContext({sampleRate:11025});await context.resume();if(run!==token)return;
      if(!demo){
        setText($('mic-status'),'Menunggu izin mikrofon…');
        permissionHint=setTimeout(()=>{if(run===token)setText($('mic-status'),'Browser belum memberikan akses mikrofon. Periksa permintaan izin pada browser dan pilih Izinkan. Anda dapat menekan Hentikan untuk membatalkan.');},15000);
        const deviceId=$('mic-input').value;
        const acquired=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,...(deviceId?{deviceId:{exact:deviceId}}:{})},video:false});
        if(run!==token){acquired.getTracks().forEach(t=>t.stop());return;}
        clearTimeout(permissionHint);stream=acquired;source=context.createMediaStreamSource(stream);stream.getTracks().forEach(t=>t.addEventListener('ended',()=>{stop();setText($('mic-status'),'Mikrofon terputus.');}));
        setText($('mic-permission'),'Izin mikrofon browser: diizinkan.');
        setText($('mic-device-status'),`Perangkat: ${stream.getAudioTracks()[0]?.label||'mikrofon default'}.`);
      }
      else{const buffer=await context.decodeAudioData(await demoWav().arrayBuffer());if(run!==token)return;source=context.createBufferSource();source.buffer=buffer;source.onended=()=>{if(run===token){stop();setText($('mic-status'),'Demo selesai.');}};}
      if(run!==token)return;
      const analyser=context.createAnalyser();analyser.fftSize=8192;source.connect(analyser);
      if(demo){source.connect(context.destination);source.start();}
      worker=new Worker('/analysis-worker.js',{type:'module'});history=[];last='';stability.reset();$('mic-history').replaceChildren();setText($('live-chord'),'—');setText($('mic-notes'),'Mainkan satu chord dengan jelas.');$('mic-diagrams').replaceChildren();setText($('mic-stability'),'Menunggu harmoni yang stabil…');
      worker.onmessage=({data})=>{
        if(data.type!=='result'){if(data.type==='error'){busy=false;setText($('mic-status'),data.message);}return;}
        if(run!==token)return;
        busy=false;const duration=data.result.duration;const event=data.result.chords.find(e=>e.time<=duration/2&&e.time+e.duration>duration/2);
        const state=stability.update(event,performance.now()),chord=state.chord;
        setText($('mic-stability'),state.weak?'Harmoni belum cukup jelas. Dekatkan instrumen dan kurangi suara latar.':state.pending?'Mengonfirmasi perubahan chord…':chord==='N'?'Menunggu harmoni yang stabil…':'Chord terkonfirmasi dari beberapa pembacaan.');
        setText($('live-chord'),chord==='N'?'—':chord);setText($('mic-notes'),chord==='N'?'Menunggu suara instrumen…':chordNotes(chord).map(i=>NOTES[i]).join(' · '));
        if(chord!==last){$('mic-diagrams').replaceChildren(diagram(chord,'guitar'),diagram(chord,'piano'));last=chord;if(chord!=='N'){history.push(chord);if(history.length>30)history.shift();$('mic-history').replaceChildren(...history.map(name=>button(name,()=>$('mic-diagrams').replaceChildren(diagram(name,'guitar'),diagram(name,'piano')))));}}
      };worker.onerror=()=>{stop();setText($('mic-status'),'Mesin deteksi berhenti. Coba mulai lagi.');};
      timer=setInterval(()=>{if(busy||!context)return;const samples=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(samples);const rms=Math.sqrt(samples.reduce((sum,n)=>sum+n*n,0)/samples.length);$('mic-level').value=Math.min(1,rms*5);busy=true;worker.postMessage({samples,sampleRate:context.sampleRate},[samples.buffer]);},350);
      starting=false;setText($('mic-status'),demo?'Mendeteksi demo sintetis C–G–Am–F. Mikrofon tidak digunakan.':'Mikrofon aktif. Mainkan satu chord dan tahan sebentar.');
    }catch(error){if(run!==token)return;await stop();setText($('mic-status'),error.name==='NotAllowedError'?'Izin mikrofon ditolak. Izinkan mikrofon di browser, lalu coba lagi.':error.name==='NotFoundError'?'Tidak ada mikrofon yang tersedia. Anda tetap dapat mencoba demo.':`Mikrofon tidak dapat dimulai: ${error.message}`);}
  }
  $('mic-start').onclick=()=>start(false);$('mic-demo').onclick=()=>start(true);$('mic-stop').onclick=()=>{stop();setText($('mic-status'),'Mikrofon dan demo dihentikan.');};
  addEventListener('pagehide',()=>stop());document.addEventListener('visibilitychange',()=>{if(document.hidden&&(context||starting)){stop();setText($('mic-status'),'Dihentikan saat halaman tidak aktif.');}});
}

if(page==='vocal'){
  setText(document.querySelector('title'),'Vocal Remover — Tone Studio');
  view.innerHTML=intro('Buat ruang untuk suaramu.','Pisahkan vokal dan instrumental dengan Demucs, langsung di komputer ini.')+`
    <section class="tool-panel"><form id="vocal-form"><fieldset id="vocal-fields"><legend class="sr-only">Pemisahan vokal lokal</legend><label for="vocal-file">Pilih audio atau video</label><div class="file-picker"><span id="vocal-file-name">Pilih file…</span><input type="file" id="vocal-file" accept="audio/*,video/mp4,.m4a,.flac,.webm" required aria-describedby="vocal-help vocal-file-name"></div><p id="vocal-help" class="muted">Maks. 256 MB / sumber 30 menit. Pisahkan maksimal 8 menit per proses. Proses CPU bisa memakan beberapa menit.</p>
    <div class="field-row"><div><label for="vocal-start">Mulai (detik)</label><input type="number" id="vocal-start" min="0" value="0" step="0.1"></div><div><label for="vocal-end">Selesai (detik, opsional)</label><input type="number" id="vocal-end" min="0.1" step="0.1" placeholder="Kosong = akhir file"></div></div><button class="primary" type="submit">Pisahkan vokal</button></fieldset></form>
    <div id="vocal-progress-area" hidden><p id="vocal-stage"></p><progress id="vocal-progress" max="100"></progress><span id="vocal-elapsed"></span><button id="vocal-cancel">Batalkan proses</button></div><p id="vocal-status" role="status"></p><div id="vocal-results" hidden><h2>Hasil pemisahan</h2><div class="stem-grid"><article><h3>Original</h3><audio id="stem-original" controls preload="metadata"></audio></article><article><h3>Instrumental / karaoke</h3><audio id="stem-instrumental" controls preload="metadata"></audio><a id="download-instrumental" class="button-link" download>Unduh instrumental WAV</a></article><article><h3>Vokal</h3><audio id="stem-vocals" controls preload="metadata"></audio><a id="download-vocals" class="button-link" download>Unduh vokal WAV</a></article></div><p class="muted">WAV 24-bit. Sisa vokal atau perubahan instrumen masih mungkin terdengar. Hasil tersedia selama 2 jam atau sampai server dimatikan.</p></div><p class="privacy-note">File diproses di server lokal komputer ini. Model diunduh sekali saat setup; rekaman Anda tidak dikirim ke server AI luar.</p></section>`;
  let jobId=null,pollTimer=null,upload=null,pollGeneration=0;
  $('vocal-file').addEventListener('change',()=>{
    const file=$('vocal-file').files[0];
    if(file)setUserText($('vocal-file-name'),file.name);else setText($('vocal-file-name'),'Pilih file…');
  });
  for(const [id,label]of [['stem-original','Audio asli'],['stem-instrumental','Audio instrumental'],['stem-vocals','Audio vokal']])setAttributeText($(id),'aria-label',label);
  const finish=()=>{$('vocal-fields').disabled=false;$('vocal-progress-area').hidden=true;clearTimeout(pollTimer);};
  async function poll(id,run){
    try{
      const response=await fetch(`/api/vocal-jobs/${id}`);const job=await response.json();if(run!==pollGeneration)return;
      if(!response.ok)throw new Error(job.error);
      setText($('vocal-stage'),job.stage);setText($('vocal-elapsed'),` ${formatTime(job.elapsed)} berlalu`);
      if(job.progress===null)$('vocal-progress').removeAttribute('value');else $('vocal-progress').value=job.progress;
      if(job.status==='complete'){
        finish();setText($('vocal-status'),'Vokal dan instrumental siap.');$('vocal-results').hidden=false;
        $('stem-original').src=job.outputs.original;$('stem-instrumental').src=job.outputs.instrumental;$('stem-vocals').src=job.outputs.vocals;
        $('download-instrumental').href=job.outputs.instrumental+'?download=1';$('download-vocals').href=job.outputs.vocals+'?download=1';
      }else if(['failed','cancelled'].includes(job.status)){finish();setText($('vocal-status'),job.error||job.stage);}
      else pollTimer=setTimeout(()=>poll(id,run),1000);
    }catch(error){finish();setText($('vocal-status'),`Status tidak dapat dibaca: ${error.message}. Muat ulang menu untuk menyambung kembali.`);}
  }
  $('vocal-form').onsubmit=async event=>{
    event.preventDefault();const file=$('vocal-file').files[0];if(!file)return;
    if(file.size>256*1024*1024){setText($('vocal-status'),'File melebihi 256 MB.');return;}
    const params=new URLSearchParams({start:$('vocal-start').value||'0'});if($('vocal-end').value)params.set('end',$('vocal-end').value);
    const run=++pollGeneration;$('vocal-fields').disabled=true;$('vocal-progress-area').hidden=false;setText($('vocal-stage'),'Mengirim file ke server lokal…');$('vocal-progress').removeAttribute('value');setText($('vocal-status'),'');$('vocal-results').hidden=true;
    upload=new AbortController();jobId=null;
    try{const response=await fetch('/api/vocal-jobs?'+params,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file,signal:upload.signal});const job=await response.json();if(!response.ok)throw new Error(job.error);jobId=job.id;sessionStorage.setItem('vocal-job',jobId);poll(jobId,run);}
    catch(error){finish();setText($('vocal-status'),error.name==='AbortError'?'Upload dibatalkan.':error.message);}
  };
  $('vocal-cancel').onclick=async()=>{pollGeneration++;upload?.abort();clearTimeout(pollTimer);if(jobId)await fetch(`/api/vocal-jobs/${jobId}`,{method:'DELETE'}).catch(()=>{});finish();setText($('vocal-status'),'Proses dibatalkan.');sessionStorage.removeItem('vocal-job');};
  for(const audio of document.querySelectorAll('#vocal-results audio'))audio.addEventListener('play',()=>{for(const other of document.querySelectorAll('#vocal-results audio'))if(other!==audio)other.pause();});
  const previous=sessionStorage.getItem('vocal-job');if(previous){jobId=previous;$('vocal-fields').disabled=true;$('vocal-progress-area').hidden=false;poll(jobId,++pollGeneration);}
  addEventListener('pagehide',()=>{pollGeneration++;clearTimeout(pollTimer);upload?.abort();});
}

localize(document);
