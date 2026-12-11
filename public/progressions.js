import {NOTES,chordNotes} from './music.js';
export function diatonicChords(root,minor=false){
  const intervals=minor?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11];
  const quality=minor?['m','dim','','m','m','','']:['','m','m','','','m','dim'];
  return intervals.map((n,i)=>NOTES[(Number(root)+n)%12]+quality[i]);
}
export function synthChord(context,chord,when,duration){
  const voices=[];
  for(const note of chordNotes(chord)){
    const oscillator=context.createOscillator(),gain=context.createGain();
    oscillator.type='triangle';oscillator.frequency.value=440*2**((48+note-69)/12);
    gain.gain.setValueAtTime(0,when);gain.gain.linearRampToValueAtTime(.12,when+.025);
    gain.gain.exponentialRampToValueAtTime(.035,when+duration*.6);gain.gain.linearRampToValueAtTime(0,when+duration);
    oscillator.connect(gain);gain.connect(context.destination);oscillator.start(when);oscillator.stop(when+duration+.02);
    oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};voices.push(oscillator);
  }return voices;
}
export function progressionWav(events,rate=22050){
  const seconds=events.reduce((max,event)=>Math.max(max,event.time+event.duration),0),length=Math.ceil(seconds*rate);
  const buffer=new ArrayBuffer(44+length*2),view=new DataView(buffer);
  const text=(offset,value)=>[...value].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
  text(0,'RIFF');view.setUint32(4,36+length*2,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,length*2,true);
  for(const event of events){
    const notes=chordNotes(event.chord),start=Math.round(event.time*rate),end=Math.min(length,Math.round((event.time+event.duration)*rate));
    for(let i=start;i<end;i++){
      const local=(i-start)/rate,remaining=(end-i)/rate,envelope=Math.min(1,local/.025,remaining/.07)*Math.exp(-local/Math.max(.5,event.duration));
      const value=notes.reduce((sum,note)=>sum+Math.sin(2*Math.PI*440*2**((48+note-69)/12)*local),0)/Math.max(1,notes.length)*envelope*.65;
      view.setInt16(44+i*2,Math.round(value*32767),true);
    }
  }return new Blob([buffer],{type:'audio/wav'});
}
