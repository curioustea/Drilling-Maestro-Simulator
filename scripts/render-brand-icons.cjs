// Reproduce PWA icon rasters from the single vector identity; no external resources.
const fs = require('node:fs');
const path = require('node:path');
const {isolatedBrowser}=require('../tests/helpers/isolated-chromium.cjs');
const root=path.resolve(__dirname,'..');
(async()=>{
  const browser=await isolatedBrowser();
  try {
    const source='data:image/svg+xml;base64,'+fs.readFileSync(path.join(root,'public','icon.svg')).toString('base64');
    for(const [file,size,inset,fill] of [
      ['pwa-192x192.png',192,0,false],['pwa-512x512.png',512,0,false],
      ['pwa-maskable-512x512.png',512,56,true],['apple-touch-icon.png',180,0,true],
    ]){
      const data=await browser.evaluate(`(async()=>{
        const img=new Image();img.src=${JSON.stringify(source)};await img.decode();
        const canvas=document.createElement('canvas');canvas.width=canvas.height=${size};
        const ctx=canvas.getContext('2d');
        if(${fill}){ctx.fillStyle='#09111c';ctx.fillRect(0,0,${size},${size});}
        ctx.drawImage(img,${inset},${inset},${size-inset*2},${size-inset*2});
        return canvas.toDataURL('image/png').split(',')[1];
      })()`);
      fs.writeFileSync(path.join(root,'public',file),Buffer.from(data,'base64'));
      console.log(file,size);
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});