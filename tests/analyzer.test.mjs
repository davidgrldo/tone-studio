import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze} from '../public/analyzer.js';
import {transpose,simplify,bestCapo,chordNotes,guitarShape} from '../public/music.js';
import {demoWav} from '../public/demo.js';
import {youtubeId} from '../youtube.mjs';
test('transpose supports flats, slash bass, negative wrap and silence',()=>{
  assert.equal(transpose('Bbmaj7/D',2),'Cmaj7/E');assert.equal(transpose('C',-1),'B');assert.equal(transpose('N',5),'N');
  assert.equal(simplify('Cmaj7/E'),'C');assert.equal(simplify('Am7'),'Am');
});
test('capo reduces B major progression to open A/D/E shapes',()=>{
  assert.equal(bestCapo(['B','E','F#'].map(chord=>({chord,duration:2}))),2);
  assert.deepEqual(chordNotes('Am'),[9,0,4]);assert.deepEqual(guitarShape('C').frets,[-1,3,2,0,1,0]);
});
test('detects real generated PCM chord changes in demo',async()=>{
  const view=new DataView(await demoWav().arrayBuffer());
  const samples=Float32Array.from({length:(view.byteLength-44)/2},(_,i)=>view.getInt16(44+i*2,true)/32768);
  const result=analyze(samples,22050);
  for(const [time,chord] of [[2,'C'],[6,'G'],[10,'Am'],[14,'F']]) {
    const event=result.chords.find(e=>e.time<=time&&e.time+e.duration>time);
    assert.equal(event?.chord,chord,`chord at ${time}s`);
  }
  assert.equal(result.duration,16);assert.equal(result.chords[0].time,0);
  assert.deepEqual(result.chords.map(e=>e.chord),['C','G','Am','F']);
  assert.ok(Math.abs(result.chords.reduce((n,c)=>n+c.duration,0)-16)<.001);
});
test('analysis at the browser resampling rate retains the same progression',async()=>{
  const view=new DataView(await demoWav().arrayBuffer());
  const samples=Float32Array.from({length:(view.byteLength-44)/4},(_,i)=>view.getInt16(44+i*4,true)/32768);
  assert.deepEqual(analyze(samples,11025).chords.map(e=>e.chord),['C','G','Am','F']);
});
test('silence is not fabricated as a chord',()=>{
  const result=analyze(new Float32Array(22050),11025);
  assert.equal(result.chords.length,1);assert.equal(result.chords[0].chord,'N');assert.equal(result.key,'Tidak terdeteksi');
  assert.throws(()=>analyze(new Float32Array(),11025));
});
test('YouTube URL parser only accepts supported HTTPS video hosts',()=>{
  assert.equal(youtubeId('https://youtu.be/abcdefghijk?t=4'),'abcdefghijk');
  assert.equal(youtubeId('https://www.youtube.com/watch?v=abcdefghijk'),'abcdefghijk');
  for(const value of ['http://localhost/video','https://youtube.com.evil.test/watch?v=abcdefghijk','https://www.youtube.com:444/watch?v=abcdefghijk','https://www.youtube.com/playlist?list=test','file:///test'])assert.equal(youtubeId(value),null);
});
