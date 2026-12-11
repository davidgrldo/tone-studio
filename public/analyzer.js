import {NOTES} from './music.js';
import {DETECTION_VERSION} from './detection-version.js';

// Independent DSP implementation. No remote model or reference-site code is used.
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; }
  }
  for (let size = 2; size <= n; size *= 2) {
    const angle = -2 * Math.PI / size, wr = Math.cos(angle), wi = Math.sin(angle);
    for (let offset = 0; offset < n; offset += size) {
      let ar = 1, ai = 0;
      for (let j = 0; j < size / 2; j++) {
        const a = offset + j, b = a + size / 2;
        const br = re[b] * ar - im[b] * ai, bi = re[b] * ai + im[b] * ar;
        re[b] = re[a] - br; im[b] = im[a] - bi; re[a] += br; im[a] += bi;
        const next = ar * wr - ai * wi; ai = ar * wi + ai * wr; ar = next;
      }
    }
  }
}

const templates = NOTES.flatMap((name, root) => [
  ['', [0,4,7]], ['m', [0,3,7]], ['7', [0,4,7,10]], ['m7', [0,3,7,10]], ['maj7', [0,4,7,11]]
].map(([quality, intervals]) => ({name: name + quality, root, intervals: intervals.map(n => (n + root) % 12)})));

function normalize(chroma) {
  // Remove a diffuse noise floor before comparing chord templates. A flat
  // spectrum must not win merely because a seventh contains more notes.
  const sorted=Array.from(chroma).sort((a,b)=>a-b),floor=(sorted[4]+sorted[5])*.5;
  const clean=Float64Array.from(chroma,n=>Math.max(0,n-floor));
  const norm=Math.hypot(...clean);
  if(norm>0)for(let i=0;i<12;i++)clean[i]/=norm;
  return clean;
}
function scoreTemplates(chroma,bass=new Float64Array(12)) {
  return Float64Array.from(templates,t=>{
    const tones=t.intervals.map(n=>chroma[n]);
    let score=tones.reduce((a,b)=>a+b,0)/Math.sqrt(tones.length);
    // Seventh notes must be independently present, not just added to explain
    // vocal/noise energy. Equal four-note voicings still beat a triad.
    if(tones.length===4){
      const triad=(tones[0]+tones[1]+tones[2])/3;
      score-=.025+.18*Math.max(0,1-tones[3]/Math.max(1e-8,triad*.45));
    }
    score-=.12*Math.max(0,.18-Math.min(tones[0],tones[1],tones[2]));
    return score+.035*bass[t.root];
  });
}
export function classify(chroma,rms) {
  const clean=normalize(chroma);
  if(rms<.001||Math.hypot(...clean)<1e-8)return {chord:'N',confidence:0};
  const scores=scoreTemplates(clean);let best=0;
  for(let i=1;i<scores.length;i++)if(scores[i]>scores[best])best=i;
  return {chord:templates[best].name,confidence:Math.max(0,Math.min(1,scores[best]))};
}

function estimateKey(chroma) {
  if (chroma.every(n => n === 0)) return 'Tidak terdeteksi';
  const profiles = [[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88], [6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17]];
  const mean = chroma.reduce((a,b) => a+b,0)/12;
  let best = {score: -Infinity, key: ''};
  profiles.forEach((profile, mode) => {
    const avg = profile.reduce((a,b) => a+b,0)/12;
    for (let root = 0; root < 12; root++) {
      let numerator = 0, a = 0, b = 0;
      for (let i = 0; i < 12; i++) {
        const x = chroma[(i + root) % 12] - mean, y = profile[i] - avg;
        numerator += x*y; a += x*x; b += y*y;
      }
      const score = numerator / Math.sqrt(a*b || 1);
      if (score > best.score) best = {score, key: NOTES[root] + (mode ? ' minor' : ' mayor')};
    }
  });
  return best.key;
}

export function analyze(samples, sampleRate, progress = () => {}) {
  if (!(samples instanceof Float32Array) || samples.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) throw new Error('Audio kosong atau sample rate tidak valid.');
  const size = 8192, hop = Math.max(1,Math.round(sampleRate * .2)), frames = [], totalChroma = new Float64Array(12);
  const window = Float64Array.from({length: size}, (_,i) => .5 - .5 * Math.cos(2*Math.PI*i/(size-1)));
  const duration = samples.length / sampleRate;
  let tuningSin=0,tuningCos=0;
  for (let center = 0; center < samples.length; center += hop) {
    const re = new Float64Array(size), im = new Float64Array(size), peaks=[];
    let energy = 0, count = 0;
    for (let i = 0; i < size; i++) {
      const index = center + i - size / 2;
      const value = samples[index] || 0;
      re[i] = value * window[i];
      if (index >= 0 && index < samples.length) { energy += value*value; count++; }
    }
    fft(re, im);
    const magnitude = new Float64Array(size/2);
    for (let i = 0; i < magnitude.length; i++) magnitude[i] = Math.hypot(re[i], im[i]);
    let maxMagnitude=0,spectralEnergy=0,bins=0;
    for(let bin=2;bin<size/2;bin++)if(bin*sampleRate/size>=55&&bin*sampleRate/size<=2000){maxMagnitude=Math.max(maxMagnitude,magnitude[bin]);spectralEnergy+=magnitude[bin]**2;bins++;}
    for (let bin = 2; bin < size/2-1; bin++) {
      const hz = bin * sampleRate / size;
      if (hz < 55 || hz > 2000 || magnitude[bin]<maxMagnitude*.025 || magnitude[bin] <= magnitude[bin-1] || magnitude[bin] < magnitude[bin+1]) continue;
      const a = Math.log(magnitude[bin-1]+1e-10), b = Math.log(magnitude[bin]+1e-10), c = Math.log(magnitude[bin+1]+1e-10);
      const shift = Math.max(-.5, Math.min(.5, .5*(a-c)/(a-2*b+c || 1)));
      const pitch = 69 + 12 * Math.log2((bin+shift)*sampleRate/size/440);
      const weight=magnitude[bin]/Math.sqrt(Math.max(1,hz/350));
      peaks.push({pitch,weight});
      if(hz<1200&&magnitude[bin]>maxMagnitude*.15){tuningSin+=weight*Math.sin(2*Math.PI*pitch);tuningCos+=weight*Math.cos(2*Math.PI*pitch);}
    }
    const rms = Math.sqrt(energy/Math.max(1,count));
    const contrast=maxMagnitude/Math.sqrt(spectralEnergy/Math.max(1,bins)||1);
    frames.push({peaks,rms,contrast,time:center/sampleRate});
    if (frames.length % 20 === 0) progress(Math.round(center/samples.length*75));
  }
  const tuning=Math.atan2(tuningSin,tuningCos)/(2*Math.PI);
  for(const frame of frames){
    const chroma=new Float64Array(12),bass=new Float64Array(12);
    for(let i=0;i<frame.peaks.length;i++){
      const peak=frame.peaks[i],pitch=peak.pitch-tuning,note=Math.round(pitch),distance=Math.abs(pitch-note);
      if(distance>.45)continue;
      let harmonic=0;
      for(let j=0;j<i;j++){
        const lower=frame.peaks[j],ratio=2**((peak.pitch-lower.pitch)/12),partial=Math.round(ratio);
        if([3,5,7].includes(partial)&&Math.abs(12*Math.log2(ratio/partial))<.12)harmonic=Math.max(harmonic,lower.weight/(partial*.8));
      }
      const weight=Math.max(peak.weight*.15,peak.weight-harmonic)*(1-distance/.6),pc=(note%12+12)%12;
      chroma[pc]+=weight;
      if(pitch<55)bass[pc]+=weight;
    }
    frame.chroma=normalize(chroma);frame.bass=normalize(bass);
    frame.silent=frame.rms<.001||frame.contrast<5||Math.hypot(...frame.chroma)<1e-8;
    if(!frame.silent)for(let i=0;i<12;i++)totalChroma[i]+=frame.chroma[i];
    delete frame.peaks;
  }
  // Smooth evidence, not already chosen labels; preserve silence boundaries.
  for(let i=0;i<frames.length;i++){
    const frame=frames[i],chroma=new Float64Array(12);let weight=0;
    for(let j=Math.max(0,i-1);j<=Math.min(frames.length-1,i+1);j++)if(frames[j].silent===frame.silent){const w=j===i?2:1;weight+=w;for(let n=0;n<12;n++)chroma[n]+=w*frames[j].chroma[n];}
    for(let n=0;n<12;n++)chroma[n]/=weight||1;
    frame.scores=scoreTemplates(chroma,frame.bass);
  }
  progress(85);
  // Viterbi sequence decoding: a change must earn its cost from the audio.
  // No song-specific progression or key is forced, so modulations remain possible.
  const states=templates.length+1,none=states-1,back=new Uint8Array(frames.length*states);
  let previous=new Float64Array(states);
  for(let i=0;i<frames.length;i++){
    const frame=frames[i],next=new Float64Array(states);let best=0;
    for(let k=1;k<states;k++)if(previous[k]>previous[best])best=k;
    for(let k=0;k<states;k++){
      const change=previous[best]-((k===none||best===none)? .12 : .25),stay=previous[k];
      const from=i&&change>stay?best:k;
      const emission=frame.silent?(k===none?1:-2):(k===none?-1:frame.scores[k]);
      next[k]=(i?Math.max(stay,change):0)+emission;back[i*states+k]=from;
    }
    const max=Math.max(...next);for(let k=0;k<states;k++)next[k]-=max;
    previous=next;
  }
  let state=0;for(let k=1;k<states;k++)if(previous[k]>previous[state])state=k;
  const path=new Uint8Array(frames.length);
  for(let i=frames.length-1;i>=0;i--){path[i]=state;state=back[i*states+state];}
  const chords=[];
  for(let i=0;i<frames.length;i++){
    const frame=frames[i],chord=path[i]===none?'N':templates[path[i]].name,confidence=path[i]===none?0:Math.max(0,Math.min(1,frame.scores[path[i]]));
    const last=chords.at(-1);
    if(last?.chord===chord){last.confidence+=confidence;last.frames++;}
    else{if(last)last.duration=frame.time-last.time;chords.push({time:frame.time,duration:0,chord,confidence,frames:1});}
  }
  chords.at(-1).duration=duration-chords.at(-1).time;
  for(const event of chords){event.confidence=Math.round(event.confidence/event.frames*100)/100;delete event.frames;}
  progress(100);
  return {chords,duration,key:estimateKey(totalChroma),engine:DETECTION_VERSION,sampleRate,tuningCents:Math.round(tuning*1000)/10};
}
