import test from 'node:test';
import assert from 'node:assert/strict';
import {MicStability} from '../public/mic-stability.js';
import {analyze} from '../public/analyzer.js';
import {chordFixture} from './chord-fixtures.mjs';

test('live triad rejects short seventh excursions but accepts a sustained real seventh',()=>{
  const tracker=new MicStability();let time=0;
  const push=(chord,confidence=.95)=>{const state=tracker.update({chord,confidence},time);time+=350;return state.chord;};
  assert.deepEqual(['C','C','C'].map(chord=>push(chord)),['N','N','C']);
  // Two consecutive errors were sufficient to flip the old microphone UI.
  assert.deepEqual(['C7','C7','C','Cmaj7','Cmaj7','C','C'].map(chord=>push(chord)),Array(7).fill('C'));
  assert.deepEqual(['G7','G7','G7','G7'].map(chord=>push(chord)),['C','C','C','G7']);
  assert.deepEqual(['N','N'].map(chord=>push(chord)),['G7','N']);
});

test('uncertain or constantly changing microphone evidence clears a stale chord',()=>{
  const tracker=new MicStability();
  for(const time of [0,350,700])tracker.update({chord:'Am',confidence:.95},time);
  for(const [index,chord]of ['F','C7','G','D'].entries())tracker.update({chord,confidence:.5},1050+index*350);
  assert.equal(tracker.chord,'N');
  tracker.reset();assert.equal(tracker.update({chord:'G7',confidence:.9},5000).chord,'N');
});

test('microphone-size noisy detuned PCM windows retain triads and genuine sevenths',()=>{
  const fixture=chordFixture({roots:[0,7,9,5],qualities:['','7'],seconds:5,noise:.1,melody:.07,cents:24,inversions:true});
  const tracker=new MicStability();let checked=0;
  for(let end=8192;end<fixture.samples.length;end+=3859){
    const result=analyze(fixture.samples.slice(end-8192,end),fixture.rate),center=result.duration/2;
    const event=result.chords.find(e=>e.time<=center&&e.time+e.duration>center);
    const state=tracker.update(event,end/fixture.rate*1000),time=end/fixture.rate;
    const expected=fixture.labels.find(e=>e.time<=time&&e.time+e.duration>time);
    if(expected&&time-expected.time>2&&expected.time+expected.duration-time>.5){assert.equal(state.chord,expected.chord);checked++;}
  }
  assert.ok(checked>40);
});
