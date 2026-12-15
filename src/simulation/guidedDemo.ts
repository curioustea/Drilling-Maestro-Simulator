import { DrillingPhysicsEngine } from './physicsEngine.ts';
import { YAMAL_SCENARIO } from './scenarios/yamal.ts';

// A replay of the existing Yamal playthrough interleaved with player input.
// No snapshots from disk, assignments to telemetry or overrides of physics.
type Phase = 'start'|'boundary'|'toTurn'|'turn'|'hold'|'landing'|'pay'|'finish';
const radians = Math.PI / 180;
const radius = 10 / (3.6 * radians);
export class GuidedRun {
  readonly well = new DrillingPhysicsEngine(YAMAL_SCENARIO, 42,
    { purpose: 'DEVELOPMENT', profile: 'J_SHAPE', targetFraction: .75 });
  private holdLength = (this.well.targetSpec.targetEast - radius * (1 - Math.cos(87 * radians))) / Math.sin(60 * radians);
  private turnDepth = this.well.targetSpec.targetTVD - radius * Math.sin(87 * radians) - this.holdLength * .5;
  private holdStart = 0;
  private steps = 0;
  private pending: Phase | null = 'start';
  beforeSpeed = 0;
  afterSpeed = 0;
  startPay = 0;
  startLength = 0;
  constructor() {
    this.well.updateControls({steeringMode:'RSS',rssTargetInc:0,deflectorDirection:'RIGHT_EAST',wob:12,flowRate:38,rpm:95});
  }
  get phase() { return this.pending; }
  get progress() {
    const e=this.well;
    switch(this.pending){
      case 'boundary':return (e.currentPoint.tvd-280)/40;
      case 'turn':return e.currentPoint.inclination/52;
      case 'finish':return (e.totalDrilledAfterFirstEntry-this.startLength)/(e.targetSpec.targetHorizontalMD-this.startLength);
      default:return 0;
    }
  }
  get stepSeconds() { return 60; }
  begin(phase: 'boundary'|'toTurn'|'turn'|'hold'|'finish') {
    this.pending=phase;
    if(phase==='toTurn')this.well.updateControls({wob:12});
    if(phase==='turn')this.well.updateControls({deflectorDirection:'RIGHT_EAST',rssTargetInc:60});
    if(phase==='hold')this.holdStart=this.well.currentPoint.md;
  }
  // One bounded increment, used by the animation loop and reproducible tests.
  tick() {
    const phase=this.pending;
    if(!phase)return;
    if(++this.steps>18000)throw new Error('Demo checkpoint was not reached');
    const e=this.well;
    if(e.currentPoint.tvd>1110&&e.controls.mudDensity<1.22)e.addBarite(2500);
    if(phase==='pay'){
      const p=e.currentPoint, bounds=e.getReservoirBounds(p.east);
      const tangent=90-Math.atan(e.getReservoirBounds(p.east+1).top-bounds.top)/radians;
      e.updateControls({rssTargetInc:Math.max(82,Math.min(98,tangent+(p.tvd-(bounds.top+bounds.bottom)/2)*1.8))});
    }
    e.update(this.stepSeconds);
    const p=e.currentPoint;
    switch(phase){
      case 'start':
        if(p.tvd>=280){this.pending=null;e.updateControls({wob:10});}
        break;
      case 'boundary':
        if(p.tvd<299)this.beforeSpeed=e.telemetry.rop;
        if(p.tvd>=320){this.afterSpeed=e.telemetry.rop;this.pending=null;}
        break;
      case 'toTurn':
        if(p.tvd>=this.turnDepth){this.pending=null;e.updateControls({deflectorDirection:'NONE'});}
        break;
      case 'turn':
        if(e.signedInclination>=52)this.pending=null;
        break;
      case 'hold':
        if(p.md-this.holdStart>=this.holdLength+22){
          e.updateControls({rssTargetInc:110});this.pending='landing';
        }
        break;
      case 'landing':
        if(e.signedInclination>=87){this.pending='pay';}
        break;
      case 'pay':
        if(e.totalDrilledAfterFirstEntry>=260){
          this.startPay=e.effectivePayLength;
          this.startLength=e.totalDrilledAfterFirstEntry;
          e.updateControls({rssTargetInc:90});this.pending=null;
        }
        break;
      case 'finish':
        if(e.telemetry.isCompleted)this.pending=null;
        break;
    }
  }
  // Demonstrate the actual diagnostic signals with independent copies of the
  // same checkpoint. Neither preview changes the player's scored well.
  incidentPreview(kind:'KICK'|'MUD_LOSS') {
    const example=DrillingPhysicsEngine.restoreState(this.well.exportState());
    example.updateControls({wob:0,mudDensity:kind==='KICK'?1.05:1.60});
    for(let i=0;i<10&&example.activeIncident!==kind;i++)example.update(10);
    if(example.activeIncident!==kind)throw new Error('Demo diagnostic checkpoint was not reached');
    return example;
  }
}
