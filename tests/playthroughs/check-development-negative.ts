import {run} from './check-deep-fields.ts';
import {DRILLING_SCENARIOS} from '../../src/simulation/locations.ts';
import {DrillingPhysicsEngine} from '../../src/simulation/physicsEngine.ts';
import fs from 'node:fs';
const results=[];
for(const scenario of DRILLING_SCENARIOS.slice(4)){
 let seed=0;
 while(new DrillingPhysicsEngine(scenario,seed,{purpose:'DEVELOPMENT',profile:'TURN_BACK'}).targetSpec.targetEast>=0)seed=(seed+2654435761)>>>0;
 const result=run(scenario,0,seed,{purpose:'DEVELOPMENT',profile:'TURN_BACK'});
 if(result.firstEntry.inclination<76 || result.target.targetEast>=0 || result.finalPoint.signedInclination!<0)throw Error('Invalid west target');
 results.push(result);
}
fs.mkdirSync('.cache/playthroughs',{recursive:true});fs.writeFileSync('.cache/playthroughs/development-negative-check.json',JSON.stringify(results,null,2));
