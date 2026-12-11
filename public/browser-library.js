let opening;
function database(){
  if(!opening)opening=new Promise((resolve,reject)=>{
    // Keep the original database name so rebranding preserves existing song collections.
    const request=indexedDB.open('chord-analyzer',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('songs',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>{opening=null;reject(request.error);};
  });return opening;
}
async function operation(mode,action){
  const db=await database();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('songs',mode),request=action(tx.objectStore('songs'));
    tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
export async function saveSong(result,audio,id=result.sourceIdentity?.key?`source:${result.sourceIdentity.key}`:crypto.randomUUID()){
  const previous=await getSong(id);
  const record={id,title:result.source||'Progresi tanpa judul',created:previous?.created||Date.now(),updated:Date.now(),result,audio:audio||previous?.audio||null};
  await operation('readwrite',store=>store.put(record));return record;
}
export const getSong=id=>operation('readonly',store=>store.get(id));
export async function getSongBySource(key){
  const direct=await getSong(`source:${key}`);
  if(direct?.result.sourceIdentity?.key===key)return direct;
  // Existing bookmarks retain their IDs when an older Library item is reanalyzed.
  const db=await database();
  return new Promise((resolve,reject)=>{
    const request=db.transaction('songs','readonly').objectStore('songs').openCursor();
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return resolve(undefined);
      if(cursor.value.result.sourceIdentity?.key===key)return resolve(cursor.value);
      cursor.continue();
    };
  });
}
export const listSongs=()=>operation('readonly',store=>store.getAll());
export const deleteSong=id=>operation('readwrite',store=>store.delete(id));
