import {DrillingPhysicsEngine} from '../../src/simulation/physicsEngine';
import {encodeSession,saveSession} from '../../src/simulation/sessionStore';
document.querySelector('#load')!.addEventListener('click',async()=>{
  try{
    const response=await fetch('/.cache/playthroughs/core-checkpoint.json');
    if(!response.ok)throw new Error('Сначала запустите node tests/playthroughs/check-exploration.ts');
    const engine=DrillingPhysicsEngine.restoreState(await response.json());
    await saveSession(encodeSession(engine,{viewMode:'GEOSTEERING',briefingOpen:false,approached:true,zoomed:true,warning:{issued:true,open:false}}));
    location.assign('/');
  }catch(error){document.querySelector('#status')!.textContent=String(error);}
});
