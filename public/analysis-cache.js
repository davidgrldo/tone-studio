import {DETECTION_VERSION} from './detection-version.js';

export function canReuse(song){
  return Boolean(song?.audio && song.result?.engine===DETECTION_VERSION && song.result?.chords?.length);
}
export function needsUpgrade(song){
  return song.result.engine!=='progression-builder' && song.result.engine!==DETECTION_VERSION;
}

const LAST_SONG='ruang-nada:last-song';
export function rememberSong(id){
  const url=new URL(location.href);url.searchParams.set('song',id);
  history.replaceState(null,'',url);
  try{localStorage.setItem(LAST_SONG,id);return true;}catch{return false;}
}
export function lastSong(){try{return localStorage.getItem(LAST_SONG);}catch{return null;}}
export function forgetLastSong(){try{localStorage.removeItem(LAST_SONG);}catch{}}
