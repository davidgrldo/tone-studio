import {NOTES} from '../../public/music.js';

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

export function classify(chroma, rms) {
  if (rms < .001) return {chord: 'N', confidence: 0};
  const total = chroma.reduce((sum, n) => sum + n, 0);
  if (total < 1e-8) return {chord: 'N', confidence: 0};
  let best = {chord: 'N', score: -Infinity, confidence: 0};
  for (const t of templates) {
    const inside = t.intervals.reduce((sum, n) => sum + chroma[n], 0);
    const weakest = Math.min(...t.intervals.map(n => chroma[n]));
    // Require every note, penalize unexplained energy and needless extensions.
    const score = (inside - .8 * (total - inside) + .8 * weakest) / Math.sqrt(t.intervals.length) - (t.intervals.length === 4 ? total * .035 : 0);
    if (score > best.score) best = {chord: t.name, score, confidence: inside / total};
  }
  return {chord: best.chord, confidence: best.confidence};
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
  const size = 8192, hop = Math.round(sampleRate * .2), frames = [], totalChroma = new Float64Array(12);
  const window = Float64Array.from({length: size}, (_,i) => .5 - .5 * Math.cos(2*Math.PI*i/(size-1)));
  const duration = samples.length / sampleRate;
  for (let center = 0; center < samples.length; center += hop) {
    const re = new Float64Array(size), im = new Float64Array(size), chroma = new Float64Array(12);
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
    for (let bin = 2; bin < size/2-1; bin++) {
      const hz = bin * sampleRate / size;
      if (hz < 65 || hz > 2100 || magnitude[bin] <= magnitude[bin-1] || magnitude[bin] < magnitude[bin+1]) continue;
      const a = Math.log(magnitude[bin-1]+1e-10), b = Math.log(magnitude[bin]+1e-10), c = Math.log(magnitude[bin+1]+1e-10);
      const shift = Math.max(-.5, Math.min(.5, .5*(a-c)/(a-2*b+c || 1)));
      const pitch = 69 + 12 * Math.log2((bin+shift)*sampleRate/size/440);
      const note = Math.round(pitch), distance = Math.abs(pitch-note);
      if (distance < .4) chroma[(note%12+12)%12] += magnitude[bin] ** .75 * (1-distance) / Math.sqrt(Math.max(1,hz/400));
    }
    const rms = Math.sqrt(energy/Math.max(1,count));
    for (let i = 0; i < 12; i++) totalChroma[i] += chroma[i];
    frames.push({...classify(chroma, rms), time: center/sampleRate});
    if (frames.length % 20 === 0) progress(Math.round(center/samples.length*100));
  }
  const smooth = frames.map((frame,i) => {
    const votes = new Map();
    for (let j = Math.max(0,i-1); j <= Math.min(frames.length-1,i+1); j++) votes.set(frames[j].chord, (votes.get(frames[j].chord)||0)+1);
    const choice = [...votes].sort((a,b) => b[1]-a[1])[0];
    return {...frame, chord: choice[1] >= 2 ? choice[0] : frame.chord};
  });
  const chords = [];
  for (const frame of smooth) {
    const previous = chords.at(-1);
    if (previous?.chord === frame.chord) continue;
    if (previous) previous.duration = frame.time-previous.time;
    chords.push({time: frame.time, duration: 0, chord: frame.chord, confidence: Math.round(frame.confidence*100)/100});
  }
  if (chords.length) chords.at(-1).duration = duration-chords.at(-1).time;
  // Overlapping FFT windows can invent a brief seventh at a chord boundary.
  // Absorb sub-400 ms transitions into the following stable event.
  for (let i = chords.length - 1; i >= 0; i--) {
    if (chords[i].duration >= .399 || chords.length === 1 || chords[i].chord === 'N') continue;
    if (i + 1 < chords.length) {
      chords[i+1].time = chords[i].time;
      chords[i+1].duration += chords[i].duration;
    } else chords[i-1].duration += chords[i].duration;
    chords.splice(i,1);
  }
  for (let i = chords.length-1; i > 0; i--) {
    if (chords[i].chord === chords[i-1].chord) {
      chords[i-1].duration += chords[i].duration;
      chords.splice(i,1);
    }
  }
  progress(100);
  return {chords, duration, key: estimateKey(totalChroma), engine: 'local-chroma-v1', sampleRate};
}
