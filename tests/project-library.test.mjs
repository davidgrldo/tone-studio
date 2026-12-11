import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {projectFixture} from './project-library-fixture.mjs';

const result={source:'Persistent song',duration:2,key:'C',engine:'local-chroma-v2',sourceIdentity:{key:'youtube:yCv_IkRbOwQ'},chords:[{chord:'C',time:0,duration:2}]};
function packet(id,value=result,audio='test audio'){
  const metadata=Buffer.from(JSON.stringify({id,result:value,hasAudio:audio!==null,audioType:'audio/wav'}));const prefix=Buffer.alloc(4);prefix.writeUInt32BE(metadata.length);return Buffer.concat([prefix,metadata,...(audio===null?[]:[Buffer.from(audio)])]);
}
test('project records and audio survive restart, independent clients, update, delete and undo',async t=>{
  const fixture=await projectFixture();t.after(fixture.close);const id='source:youtube:yCv_IkRbOwQ',url='/api/library/song/'+encodeURIComponent(id);
  let response=await fixture.fetch(url,{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body:packet(id)});assert.equal(response.status,200);const saved=await response.json();
  const folder=path.join(fixture.directory,createHash('sha256').update(id).digest('hex'));
  const disk=JSON.parse(await readFile(path.join(folder,'record.json'),'utf8'));assert.deepEqual(disk.result,result);assert.equal(await readFile(path.join(folder,disk.audioFile),'utf8'),'test audio');
  fixture.restart();response=await fixture.fetch(url);assert.equal((await response.json()).created,saved.created);
  // A completely independent HTTP client sends no browser state/cookies.
  const remote=await(await fetch(fixture.base+'/api/library')).json();assert.equal(remote.songs.length,1);assert.equal(remote.songs[0].id,id);
  response=await fixture.fetch(url+'/audio',{headers:{Range:'bytes=2-5'}});assert.equal(response.status,206);assert.equal(await response.text(),'st a');
  response=await fixture.fetch(url,{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body:packet(id,{...result,key:'G'},null)});assert.equal(response.status,200);assert.equal(await(await fixture.fetch(url+'/audio')).text(),'test audio');
  assert.equal((await readdir(folder)).filter(name=>name.startsWith('audio-')).length,1);
  await fixture.fetch(url,{method:'DELETE'});assert.equal((await(await fixture.fetch('/api/library')).json()).songs.length,0);
  await fixture.fetch(url+'?import=1',{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body:packet(id)});assert.equal((await fixture.fetch(url)).status,404,'old browser migration must not resurrect deleted records');
  await fixture.fetch(url,{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body:packet(id,result,null)});assert.equal(await(await fixture.fetch(url+'/audio')).text(),'test audio');
});
test('failed/invalid uploads never replace a complete record, IDs cannot escape storage, source search is shared',async t=>{
  const fixture=await projectFixture();t.after(fixture.close);const id='../outside',url='/api/library/song/'+encodeURIComponent(id);
  const put=body=>fixture.fetch(url,{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body});
  assert.equal((await put(packet(id))).status,200);
  assert.equal((await put(packet(id,{...result,duration:-1}))).status,400);
  const truncated=packet(id);const length=truncated.readUInt32BE();assert.equal((await put(truncated.subarray(0,4+length))).status,400);
  const large=Buffer.alloc(4);large.writeUInt32BE(9*1024*1024);assert.equal((await put(large)).status,413);
  assert.equal(await(await fixture.fetch(url+'/audio')).text(),'test audio');
  const entries=await readdir(fixture.directory);assert.equal(entries.length,1);assert.match(entries[0],/^[a-f0-9]{64}$/);
  const matches=await(await fixture.fetch('/api/library?source='+encodeURIComponent(result.sourceIdentity.key))).json();assert.equal(matches.songs[0].id,id);
  await fixture.fetch(url+'?import=1',{method:'PUT',headers:{'Content-Type':'application/x-ruang-nada-song'},body:packet(id,{...result,key:'OLD'})});assert.equal((await(await fixture.fetch(url)).json()).result.key,'C');
  fixture.restart();assert.equal((await(await fixture.fetch(url)).json()).result.key,'C');
});
