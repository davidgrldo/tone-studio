// Deterministic labelled signals independent of either detector. They are
// controlled regression fixtures, not a substitute for annotated real music.
export function chordFixture({roots=[0,7,9,5,2,11],qualities=['','m','7','m7','maj7'],seconds=2,cents=0,noise=0,melody=0,inversions=false}={}) {
  const rate=11025,intervals={'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11]},names=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const labels=[];let seed=89123;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296*2-1;};
  for(const root of roots)for(const quality of qualities)labels.push({chord:names[root]+quality,root,quality,time:labels.length*seconds,duration:seconds});
  const samples=new Float32Array(Math.round(labels.length*seconds*rate));
  for(let i=0;i<samples.length;i++){
    const time=i/rate,event=labels[Math.min(labels.length-1,Math.floor(time/seconds))],local=time-event.time;
    const envelope=Math.min(1,local/.02,(seconds-local)/.04),tones=intervals[event.quality];let value=0;
    for(let n=0;n<tones.length;n++){
      const note=48+event.root+tones[n]+(inversions&&n===0?12:0),hz=440*2**((note-69+cents/100)/12);
      for(let h=1;h<=6;h++)value+=.11*Math.sin(2*Math.PI*hz*h*time+n*.63)/h**1.35;
    }
    const melodyHz=440*2**((72+event.root+[2,9,5][Math.floor(local/.35)%3]-69+cents/100)/12);
    value+=melody*Math.sin(2*Math.PI*melodyHz*time);
    const transient=(local%.5)<.035?1:0;
    samples[i]=value*envelope+noise*random()*(1+transient*2);
  }
  return {samples,rate,labels};
}
export function evaluateLabels(result,labels){
  let total=0,correct=0,centers=0;
  for(const label of labels){
    const center=label.time+label.duration/2;
    if(result.chords.find(e=>e.time<=center&&e.time+e.duration>center)?.chord===label.chord)centers++;
    for(let time=label.time+.25;time<label.time+label.duration-.25;time+=.1){total++;if(result.chords.find(e=>e.time<=time&&e.time+e.duration>time)?.chord===label.chord)correct++;}
  }
  return {accuracy:correct/total,correctCenters:centers,totalChords:labels.length,segments:result.chords.length};
}
