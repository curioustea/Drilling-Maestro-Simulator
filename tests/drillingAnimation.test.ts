import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { DrillingPhysicsEngine } from '../src/simulation/physicsEngine.ts';
import { DRILLING_SCENARIOS } from '../src/simulation/locations.ts';
import { advanceAnimation, createAnimationState, getDrillingMotion, DRILLING_COLORS } from '../src/components/drilling/drillingAnimation.ts';
import { createBhaSpine } from '../src/components/drilling/bhaGeometry.ts';
import { computeProjectedTrajectory, geosteeringCamera } from '../src/components/drilling/drillingScene.ts';
import { strokeWellbore } from '../src/components/drilling/equipmentDrawing.ts';
import type { TrajectoryPoint } from '../src/types/drilling.ts';

const engine = () => {
  const e = new DrillingPhysicsEngine(DRILLING_SCENARIOS[0], 42);
  e.telemetry.rop = 12;
  return e;
};

test('the geosteering camera preserves the look-ahead in both directions on the narrower canvas', () => {
  const e = engine();
  const width = 860;
  for (const direction of [-1, 1]) {
    const bit: TrajectoryPoint = { ...e.currentPoint, east: 375, inclination: 90,
      signedInclination: direction * 90, sector: direction < 0 ? 'WEST' : 'EAST' };
    const projection = computeProjectedTrajectory(bit, e.controls, 60);
    const camera = geosteeringCamera(width, 520, bit, projection);
    assert.ok(direction * (width / 2 - camera.centerX) > 0);
    for (const point of projection) {
      const x = camera.centerX + (point.east - bit.east) * camera.zoomX;
      assert.ok(x >= 29.99 && x <= width - 29.99);
    }
  }
});

test('pause and completion freeze rotation, flow and hoisting without changing physics controls', () => {
  const e = engine(), controls = JSON.stringify(e.controls);
  for (const completed of [false, true]) {
    e.telemetry.isCompleted = completed;
    const motion = getDrillingMotion(e.controls, e.telemetry, !completed, 'NONE', false);
    const state = { bitAngle: 1, stringAngle: 2, flow: 3, hoist: 4 }, before = { ...state };
    advanceAnimation(state, motion, .1);
    assert.deepEqual(state, before);
    assert.equal(motion.circulation, 0); assert.equal(motion.cutting, false);
  }
  assert.equal(JSON.stringify(e.controls), controls);
});

test('motor rotates the bit without rotating the string; circulation alone produces no cuttings', () => {
  const e = engine(); e.updateControls({ steeringMode: 'SLIDE' });
  let motion = getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false);
  assert.equal(motion.bitRpm, 65); assert.equal(motion.stringRpm, 0); assert.equal(motion.cutting, true);
  e.telemetry.rop = 0;
  motion = getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false);
  assert.ok(motion.circulation > 0); assert.equal(motion.cutting, false);
  e.controls.flowRate = 5;
  motion = getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false);
  assert.equal(motion.bitRpm, 0); assert.equal(motion.circulation, 0);
});

test('stall, sticking, broken string and closed BOP cannot animate drilling at the bit', () => {
  const e = engine();
  for (const incident of ['STICKING', 'PIPE_BREAK'] as const) {
    const motion = getDrillingMotion(e.controls, e.telemetry, false, incident, false);
    assert.equal(motion.bitRpm, 0); assert.equal(motion.stringRpm, 0); assert.equal(motion.cutting, false);
    assert.equal(motion.circulation > 0, incident === 'STICKING');
  }
  assert.equal(getDrillingMotion(e.controls, e.telemetry, false, 'NONE', true).circulation, 0);
  e.telemetry.torqueOverload = true;
  assert.equal(getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false).bitRpm, 0);
  e.updateControls({ steeringMode: 'SLIDE' }); e.telemetry.motorStalled = true;
  assert.equal(getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false).bitRpm, 0);
});

test('screen rotation and circulation have the same pace at 30, 60 and 144 FPS', () => {
  const e = engine(), motion = getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false);
  const states = [30, 60, 144].map(fps => {
    const state = createAnimationState();
    for (let i = 0; i < fps; i++) advanceAnimation(state, motion, 1 / fps);
    return state;
  });
  for (const state of states.slice(1)) for (const key of ['bitAngle', 'stringAngle', 'flow', 'hoist'] as const)
    assert.ok(Math.abs(state[key] - states[0][key]) < 1e-9, key);
});

test('returning from a hidden window cannot jump animation through a large time gap', () => {
  const e = engine(), motion = getDrillingMotion(e.controls, e.telemetry, false, 'NONE', false);
  const a = createAnimationState(), b = createAnimationState();
  advanceAnimation(a, motion, 100); advanceAnimation(b, motion, .1);
  assert.deepEqual(a, b);
});

test('BHA centres stay on the surveyed borehole through builds, drops, reversals and unequal camera scales', () => {
  const paths = [
    [[0,0],[0,10],[10,20],[20,20]],
    [[0,0],[10,0],[20,10],[20,20]],
    [[0,0],[-10,10],[-10,20],[0,30],[10,25]],
  ];
  for (const path of paths) for (const [sx,sy] of [[1,1],[.12,.08],[12,16]]) {
    const points = path.map(([east,tvd],i) => ({east,tvd,md:1000+i*10}) as TrajectoryPoint);
    const project = (p: Pick<TrajectoryPoint,'east'|'tvd'>) => ({x:p.east*sx,y:p.tvd*sy});
    const spine = createBhaSpine(points,points.at(-1)!,project,0,78);
    for (let distance=0;distance<=spine.length;distance+=.25) {
      const p=spine.at(distance);
      const closest=Math.min(...points.slice(1).map((end,i) => {
        const a=project(points[i]),b=project(end),dx=b.x-a.x,dy=b.y-a.y;
        const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
        return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
      }));
      assert.ok(closest<1e-8,`centre left borehole at ${distance}: ${closest}`);
      assert.ok(Number.isFinite(p.angle));
    }
    assert.deepEqual({x:spine.at(0).x,y:spine.at(0).y},project(points.at(-1)!));
  }
});

test('short BHA drawings clip to available borehole rather than extend beyond the wellhead', () => {
  const p={md:100,east:0,tvd:100} as TrajectoryPoint;
  const spine=createBhaSpine([p,p],p,point=>({x:point.east*.1,y:point.tvd*.1}),Math.PI/2,78);
  assert.equal(spine.length,10);
  assert.equal(spine.at(78).y,0);
  assert.equal(spine.at(0).y,10);
  assert.ok(Number.isFinite(spine.at(0).angle));
});

test('productive footage is an outer rim and cannot cover or recolour animated mud in any camera', () => {
  const e=engine(), motion=getDrillingMotion(e.controls,e.telemetry,false,'NONE',false);
  for (const size of [.38,.6,1]) {
    const strokes:{color:string;width:number;offset:number}[]=[];
    const ctx={strokeStyle:'',lineWidth:0,lineDashOffset:0,canvas:{width:100,height:100},
      save(){},restore(){},setLineDash(){},
      translate(){},rotate(){},beginPath(){},rect(){},moveTo(){},lineTo(){},quadraticCurveTo(){},closePath(){},clip(){},
      stroke(this: {strokeStyle:string;lineWidth:number;lineDashOffset:number}, path?:Path2D){if(path)strokes.push({color:this.strokeStyle,width:this.lineWidth,offset:this.lineDashOffset});},
    } as unknown as CanvasRenderingContext2D;
    const state=createAnimationState();
    const tip={x:50,y:50,angle:0};
    strokeWellbore(ctx,{} as Path2D,{} as Path2D,size,motion,state,tip);
    const pay=strokes.findIndex(s=>s.color===DRILLING_COLORS.pay);
    assert.ok(pay>=0 && pay<strokes.length-1);
    assert.ok(strokes[pay].width>strokes[pay+1].width);
    assert.equal(strokes.at(-1)!.color,DRILLING_COLORS.mud);
    advanceAnimation(state,motion,.1);
    strokeWellbore(ctx,{} as Path2D,{} as Path2D,size,motion,state,tip);
    assert.equal(strokes.at(-1)!.color,DRILLING_COLORS.mud);
    assert.notEqual(strokes.at(-1)!.offset,0);
  }
});
