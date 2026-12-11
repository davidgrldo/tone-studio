export function youtubeId(input) {
  try {
    const url=new URL(input);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    const host=url.hostname.toLowerCase();
    let id;
    if(host==='youtu.be')id=url.pathname.slice(1);
    else if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(host)) {
      if(url.pathname==='/watch')id=url.searchParams.get('v');
      else if(/^\/(shorts|embed)\//.test(url.pathname))id=url.pathname.split('/')[2];
    }
    return /^[\w-]{11}$/.test(id||'')?id:null;
  } catch{return null;}
}

export async function identifySource(file,url='') {
  if(file) {
    const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    const hex=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
    return {key:`file:sha256:${hex}`,kind:'file',name:file.name};
  }
  const id=youtubeId(url);
  if(!id)throw new Error('Masukkan link video YouTube yang valid.');
  return {key:`youtube:${id}`,kind:'youtube',videoId:id,url:`https://www.youtube.com/watch?v=${id}`};
}
