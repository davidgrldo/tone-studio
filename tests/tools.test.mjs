import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {saveSong,getSong,listSongs,deleteSong} from '../public/library.js';
import {diatonicChords,progressionWav} from '../public/progressions.js';
import {analyze} from '../public/analyzer.js';
import {NOTES,chordNotes,guitarShape} from '../public/music.js';
import {projectFixture} from './project-library-fixture.mjs';
const project=await projectFixture();globalThis.fetch=project.fetch;test.after(project.close);
test('major and natural minor progressions have correct diatonic qualities',()=>{
  assert.deepEqual(diatonicChords(0),['C','Dm','Em','F','G','Am','Bdim']);
  assert.deepEqual(diatonicChords(9,true),['Am','Bdim','C','Dm','Em','F','G']);
});
test('guitar shapes contain only the displayed chord tones, including diminished chords',()=>{
  const tuning=[4,9,2,7,11,4];
  for(const root of NOTES)for(const quality of ['','m','7','m7','maj7','dim']){
    const chord=root+quality,shape=guitarShape(chord),expected=chordNotes(chord);
    const actual=shape.frets.flatMap((fret,i)=>fret<0?[]:[(fret+tuning[i])%12]);
    assert.ok(actual.every(n=>expected.includes(n)),chord);
    // A seventh voicing may omit its perfect fifth (for example open C7).
    const essential=quality.includes('7')?expected.filter((_,i)=>i!==2):expected;
    assert.ok(essential.every(n=>actual.includes(n)),`${chord} missing essential chord tone`);
  }
});
test('saved progression is an audible WAV with the requested chord pitches',async()=>{
  const events=['C','G','Am','F'].map((chord,i)=>({chord,time:i*2,duration:2}));
  const view=new DataView(await progressionWav(events).arrayBuffer());
  const pcm=Float32Array.from({length:(view.byteLength-44)/4},(_,i)=>view.getInt16(44+i*4,true)/32768);
  const result=analyze(pcm,11025);
  for(const event of events){const middle=event.time+1;assert.equal(result.chords.find(e=>e.time<=middle&&e.time+e.duration>middle)?.chord,event.chord);}
});
test('library retains audio and chord timings across reads and updates, supports delete/restore',async()=>{
  const result={source:'Test fixture',duration:2,key:'C mayor',chords:[{chord:'C',time:0,duration:2}]},blob=new Blob(['audio fixture'],{type:'audio/wav'});
  const saved=await saveSong(result,blob);const loaded=await getSong(saved.id);
  assert.equal(await loaded.audio.text(),'audio fixture');assert.deepEqual(loaded.result.chords,result.chords);
  await saveSong({...result,source:'Renamed'},null,saved.id);assert.equal((await listSongs()).length,1);assert.equal(await(await getSong(saved.id)).audio.text(),'audio fixture');
  await deleteSong(saved.id);assert.equal(await getSong(saved.id),undefined);
  await saveSong(loaded.result,loaded.audio,loaded.id);assert.equal((await getSong(saved.id)).title,'Test fixture');await deleteSong(saved.id);
});
