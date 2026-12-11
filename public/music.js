export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const flats = {Db: 1, Eb: 3, Gb: 6, Ab: 8, Bb: 10, Cb: 11, Fb: 4};
export function parseChord(chord) {
  const match = /^([A-G](?:#|b)?)(.*)$/.exec(chord || '');
  return match ? {root: flats[match[1]] ?? NOTES.indexOf(match[1]), quality: match[2]} : null;
}
export function transpose(chord, steps = 0) {
  return chord.split('/').map(part => {
    const p = parseChord(part);
    return p ? NOTES[((p.root + steps) % 12 + 12) % 12] + p.quality : part;
  }).join('/');
}
export function simplify(chord) {
  const p = parseChord(chord.split('/')[0]);
  if (!p) return chord;
  return NOTES[p.root] + (/^m(?!aj)/.test(p.quality) || p.quality.startsWith('dim') ? 'm' : '');
}
export function bestCapo(events, steps = 0) {
  const easy = new Set(['C', 'D', 'E', 'G', 'A', 'Am', 'Dm', 'Em']);
  let best = {capo: 0, score: -Infinity};
  for (let capo = 0; capo <= 7; capo++) {
    let score = -capo * .02;
    for (const e of events) score += (easy.has(transpose(simplify(e.chord), steps - capo)) ? 1 : 0) * e.duration;
    if (score > best.score) best = {capo, score};
  }
  return best.capo;
}
export function chordNotes(chord) {
  const p = parseChord(chord);
  if (!p) return [];
  const minor = /^m(?!aj)/.test(p.quality);
  let intervals = [0, minor ? 3 : 4, 7];
  if (p.quality.includes('dim')) intervals = [0, 3, 6];
  if (p.quality.includes('sus2')) intervals = [0, 2, 7];
  if (p.quality.includes('sus4')) intervals = [0, 5, 7];
  if (p.quality.includes('7')) intervals.push(p.quality.includes('maj') ? 11 : 10);
  return intervals.map(n => (n + p.root) % 12);
}
export function guitarShape(chord) {
  const open = {
    C: [-1,3,2,0,1,0], D: [-1,-1,0,2,3,2], E: [0,2,2,1,0,0],
    G: [3,2,0,0,0,3], A: [-1,0,2,2,2,0], Am: [-1,0,2,2,1,0],
    Dm: [-1,-1,0,2,3,1], Em: [0,2,2,0,0,0], C7: [-1,3,2,3,1,0],
    D7: [-1,-1,0,2,1,2], E7: [0,2,0,1,0,0], A7: [-1,0,2,0,2,0],
    G7: [3,2,0,0,0,1], B7: [-1,2,1,2,0,2]
  };
  if (open[chord]) return {frets: open[chord], base: 1, barre: false};
  const p = parseChord(chord);
  if (!p) return null;
  if (p.quality==='dim') {
    // Movable four-string diminished triad, root on the A string.
    const rootFret=(p.root-9+12)%12;
    const frets=[-1,rootFret,rootFret+1,rootFret+2,rootFret+1,-1];
    return {frets,base:Math.max(1,rootFret),barre:false};
  }
  const base = (p.root - 4 + 12) % 12;
  const minor = /^m(?!aj)/.test(p.quality);
  const seventh = p.quality.includes('7');
  const pattern = [0,2,seventh ? (p.quality.includes('maj') ? 1 : 0) : 2,minor ? 0 : 1,0,0];
  return {frets: pattern.map(n => n + base), base: Math.max(1, base), barre: base > 0};
}
export function formatTime(value) {
  const seconds = Math.max(0, Math.floor(value || 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,'0')}`;
}
