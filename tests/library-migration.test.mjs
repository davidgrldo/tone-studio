import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import {projectFixture} from './project-library-fixture.mjs';
import {saveSong as saveLegacy} from '../public/browser-library.js';
import {saveSong,getSong,listSongs,deleteSong,ensureProjectLibrary} from '../public/project-library.js';

test('browser-only collection migrates including audio, project edits win, deleted records stay deleted',async t=>{
  const project=await projectFixture();t.after(project.close);globalThis.fetch=project.fetch;
  const result={source:'Browser archive',duration:2,key:'C',chords:[{chord:'C',time:0,duration:2}]};
  const legacy=await saveLegacy(result,new Blob(['original audio'],{type:'audio/wav'}),'legacy-id');
  await ensureProjectLibrary();assert.equal((await listSongs()).length,1);assert.equal(await(await getSong(legacy.id)).audio.text(),'original audio');
  await saveSong({...result,key:'G'},null,legacy.id);
  const anotherPage=await import('../public/project-library.js?new-page');await anotherPage.ensureProjectLibrary();assert.equal((await getSong(legacy.id)).result.key,'G');
  await deleteSong(legacy.id);
  const thirdPage=await import('../public/project-library.js?third-page');await thirdPage.ensureProjectLibrary();assert.equal((await listSongs()).length,0);
  await saveSong(result,null,legacy.id);assert.equal(await(await getSong(legacy.id)).audio.text(),'original audio');
});
