import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze,classify} from '../public/analyzer.js';
import {chordFixture,evaluateLabels} from './chord-fixtures.mjs';

test('diffuse chroma does not invent a seventh; genuine extensions survive',()=>{
  assert.equal(classify(new Float64Array(12).fill(1),.2).chord,'N');
  for(const [chord,notes]of[['C',[0,4,7]],['Cm',[0,3,7]],['C7',[0,4,7,10]],['Cm7',[0,3,7,10]],['Cmaj7',[0,4,7,11]]]){
    const chroma=new Float64Array(12).fill(.15);for(const note of notes)chroma[note]+=1;
    assert.equal(classify(chroma,.2).chord,chord);
  }
});
test('harmonic PCM retains triads and real sevenths across all twelve roots',()=>{
  const fixture=chordFixture({roots:Array.from({length:12},(_,i)=>i)}),result=analyze(fixture.samples,fixture.rate);
  assert.ok(evaluateLabels(result,fixture.labels).accuracy>=.98);
});
test('detuned noisy inverted chords retain their labelled harmony',()=>{
  const fixture=chordFixture({roots:[1,4,6,8,10],cents:-38,noise:.1,melody:.07,inversions:true}),result=analyze(fixture.samples,fixture.rate);
  assert.ok(evaluateLabels(result,fixture.labels).accuracy>=.95);
  assert.ok(Math.abs(result.tuningCents+38)<3);
});
test('strong broadband noise does not turn triads into sevenths',()=>{
  const fixture=chordFixture({noise:.2,qualities:['','m']}),result=analyze(fixture.samples,fixture.rate);
  assert.ok(evaluateLabels(result,fixture.labels).accuracy>=.95);
});
test('temporal decoding preserves rapid non-diatonic chord changes and contiguous timing',()=>{
  const fixture=chordFixture({qualities:['','m'],seconds:.8,roots:[0,6,3,9,2,8]}),progress=[],result=analyze(fixture.samples,fixture.rate,n=>progress.push(n));
  assert.equal(evaluateLabels(result,fixture.labels).correctCenters,fixture.labels.length);
  assert.equal(result.chords[0].time,0);assert.equal(progress.at(-1),100);
  for(let i=0;i<result.chords.length;i++){
    const event=result.chords[i];assert.ok(event.duration>0);assert.ok(event.confidence>=0&&event.confidence<=1);
    assert.ok(Math.abs(event.time+event.duration-(result.chords[i+1]?.time??result.duration))<1e-8);
  }
  assert.ok(progress.every((n,i)=>!i||n>=progress[i-1]));
});
test('unpitched noise and silence remain N instead of fabricated harmony',()=>{
  let seed=7;const samples=Float32Array.from({length:11025*3},()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed/4294967296-.5)*.2;});
  assert.ok(analyze(samples,11025).chords.every(e=>e.chord==='N'));
});
