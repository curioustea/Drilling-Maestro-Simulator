const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createSessionStore}=require('../electron/session-store.cjs');
test('desktop sessions are saved atomically in order and retain a previous readable copy',async()=>{
  const base=path.resolve('.cache/session-store-tests');await fs.mkdir(base,{recursive:true});
  const dir=await fs.mkdtemp(path.join(base,'case-'));
  try{
    const store=createSessionStore(dir),json=n=>JSON.stringify({format:1,engine:{number:n},ui:{}});
    await Promise.all([store.save(json(1)),store.save(json(2)),store.save(json(3))]);
    assert.deepEqual(await store.load(),{primary:json(3),backup:json(2)});
    await assert.rejects(store.save('bad'));assert.equal((await store.load()).primary,json(3));
    await fs.writeFile(path.join(dir,'well-session-v1.json'),'truncated');
    assert.equal((await store.load()).backup,json(2));
    await store.save(json(4),true);
    assert.deepEqual(await store.load(),{primary:json(4),backup:json(2)});
    assert.equal(await fs.stat(path.join(dir,'well-session-v1.json.tmp')).then(()=>true,()=>false),false);
  }finally{assert.ok(dir.startsWith(base+path.sep));await fs.rm(dir,{recursive:true,force:true});}
});
