import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadPreferences, savePreferences } from '../src/config/preferences.ts';
import { createSessionWriteQueue } from '../src/simulation/sessionWriteQueue.ts';

test('graphics settings default safely and remain independent of the well save',()=>{
  const records=new Map([['maestro.well-session.v1','primary snapshot']]);
  const storage={getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>{records.set(key,value);}};
  assert.equal(loadPreferences(storage).graphics,'DETAILED');
  assert.equal(savePreferences(storage,{graphics:'ECONOMY'}),true);
  assert.equal(loadPreferences(storage).graphics,'ECONOMY');
  assert.equal(records.get('maestro.well-session.v1'),'primary snapshot');
  records.set('maestro.preferences.v1','broken');
  assert.equal(loadPreferences(storage).graphics,'DETAILED');
  records.set('maestro.preferences.v1','{"graphics":"unknown"}');
  assert.equal(loadPreferences(storage).graphics,'DETAILED');
  assert.equal(savePreferences({setItem(){throw new Error('quota');}},{graphics:'ECONOMY'}),false);
});

test('renderer serializes older autosaves before new-project replacement; errors do not block retries',async()=>{
  const writes:string[]=[];
  let release:()=>void=()=>{};
  const first=new Promise<void>(resolve=>{release=resolve;});
  const queue=createSessionWriteQueue(async(snapshot)=>{
    if(snapshot==='old')await first;
    if(snapshot==='fail')throw new Error('disk');
    writes.push(snapshot);
  });
  const old=queue.enqueue('old'),failed=queue.enqueue('fail'),next=queue.enqueue('next');
  assert.deepEqual(writes,[]);
  release();
  await old;
  await assert.rejects(failed,/disk/);
  await next;
  await queue.settled();
  assert.deepEqual(writes,['old','next']);
});

