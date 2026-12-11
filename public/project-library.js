import {listSongs as browserSongs} from './browser-library.js';

let migration;
async function request(url,options){
  const response=await fetch(url,options);
  if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||'Library project tidak tersedia.');}
  return response;
}
function packet(record,audio){
  const hasAudio=audio instanceof Blob;
  const metadata=new TextEncoder().encode(JSON.stringify({id:record.id,result:record.result,created:record.created,hasAudio,audioType:hasAudio?audio.type:undefined}));
  const prefix=new Uint8Array(4);new DataView(prefix.buffer).setUint32(0,metadata.length);
  return new Blob([prefix,metadata,...(hasAudio?[audio]:[])],{type:'application/x-ruang-nada-song'});
}
async function put(record,audio,importOnly=false){
  return (await request(`/api/library/song/${encodeURIComponent(record.id)}${importOnly?'?import=1':''}`,{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body:packet(record,audio)})).json();
}
export function ensureProjectLibrary(){
  if(!migration)migration=(async()=>{
    let legacy=[];
    try{legacy=await browserSongs();}catch{/* Browser storage may be disabled or cleared; the project is authoritative. */}
    for(const record of legacy){
      const exists=await fetch(`/api/library/song/${encodeURIComponent(record.id)}`,{method:'HEAD'});
      if(exists.ok)continue;
      if(exists.status!==404)throw new Error('Migrasi Library project belum selesai.');
      await put(record,record.audio,true);
    }
  })().catch(error=>{migration=null;throw error;});
  return migration;
}
export async function saveSong(result,audio,id=result.sourceIdentity?.key?`source:${result.sourceIdentity.key}`:crypto.randomUUID()){
  await ensureProjectLibrary();const record=await put({id,result},audio);
  return {...record,audio:audio instanceof Blob?audio:record.audio};
}
export async function getSong(id){
  await ensureProjectLibrary();
  const response=await fetch(`/api/library/song/${encodeURIComponent(id)}`);
  if(response.status===404)return undefined;
  if(!response.ok)throw new Error('Hasil di project tidak dapat dibaca.');
  const record=await response.json();
  if(record.audio)record.audio=await(await request(record.audio)).blob();
  return record;
}
export async function listSongs(){
  await ensureProjectLibrary();return (await(await request('/api/library')).json()).songs;
}
export async function getSongBySource(key){
  await ensureProjectLibrary();
  const {songs}=await(await request('/api/library?source='+encodeURIComponent(key))).json();
  if(songs[0])return getSong(songs[0].id);
}
export async function getLatestSong(){const songs=await listSongs();return songs[0]?getSong(songs[0].id):undefined;}
export async function deleteSong(id){await ensureProjectLibrary();await request(`/api/library/song/${encodeURIComponent(id)}`,{method:'DELETE'});}
