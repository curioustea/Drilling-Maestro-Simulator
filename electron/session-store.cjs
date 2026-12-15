const fs = require('node:fs/promises');
const path = require('node:path');

function valid(text) {
  if (typeof text !== 'string' || text.length > 20000000) return false;
  try { const data=JSON.parse(text);return data.format===1 && !!data.engine && !!data.ui; } catch {return false;}
}
function createSessionStore(directory) {
  const primary=path.join(directory,'well-session-v1.json');
  const backup=primary+'.backup';
  let pending=Promise.resolve();
  const read=async file=>{try{return await fs.readFile(file,'utf8');}catch(error){if(error.code==='ENOENT')return null;throw error;}};
  return {
    async load() {await pending.catch(()=>{});return {primary:await read(primary),backup:await read(backup)};},
    save(text,preserveBackup=false) {
      if (!valid(text)) return Promise.reject(new Error('Invalid well session'));
      pending=pending.catch(()=>{}).then(async()=>{
        await fs.mkdir(directory,{recursive:true});
        const temp=primary+'.tmp';
        await fs.writeFile(temp,text,{encoding:'utf8',flush:true});
        const previous=await read(primary);
        if(valid(previous) && !preserveBackup)await fs.writeFile(backup,previous,{encoding:'utf8',flush:true});
        await fs.rename(temp,primary);
        return {saved:true};
      });
      return pending;
    },
  };
}
module.exports={createSessionStore};
