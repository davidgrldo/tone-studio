import {writeFile,mkdir} from 'node:fs/promises';
import {analyze} from '../public/analyzer.js';
import {analyze as baseline} from '../tests/fixtures/analyzer-v1.mjs';
import {chordFixture,evaluateLabels} from '../tests/chord-fixtures.mjs';
const configs={harmonic:{},detunedNoisy:{cents:24,noise:.025,melody:.045,inversions:true},rapidChanges:{qualities:['','m'],seconds:.8,roots:[0,6,3,9,2,8]},flatRecording:{cents:-38,noise:.04,melody:.07,inversions:true},strongNoise:{noise:.2,qualities:['','m']},foregroundMelody:{noise:.05,melody:.15,qualities:['','m']},sharpRecording:{cents:43,noise:.025,inversions:true},additionalKeys:{roots:[1,4,6,8,10],cents:-19,noise:.1,melody:.07,inversions:true}};
const report=[];
await mkdir('research/accuracy',{recursive:true});
for(const [name,config]of Object.entries(configs)){
  const fixture=chordFixture(config),row={name};
  for(const [version,engine]of[['before',baseline],['after',analyze]]){
    const result=engine(fixture.samples,fixture.rate);row[version]={...evaluateLabels(result,fixture.labels),tuningCents:result.tuningCents};
    row[version].wrong=fixture.labels.filter(label=>result.chords.find(e=>e.time<=label.time+label.duration/2&&e.time+e.duration>label.time+label.duration/2)?.chord!==label.chord).map(label=>({expected:label.chord,actual:result.chords.find(e=>e.time<=label.time+label.duration/2&&e.time+e.duration>label.time+label.duration/2)?.chord}));
  }report.push(row);console.log(JSON.stringify(row));
}
await writeFile('research/accuracy/fixtures.json',JSON.stringify(report,null,2));
