import { t, tx, numberLocale } from "../../i18n/index.ts";
import type { DrillingControls, DrillingTelemetry, LocationScenario, TrajectoryPoint, WellTargetSpec, ViewMode, BhaType, Layer, ReservoirBounds, IncidentType } from '../../types/drilling.ts';
import { createBhaSpine } from './bhaGeometry.ts';
import { DRILLING_COLORS } from './drillingAnimation.ts';
import { screenBitRotation, signedInclination } from '../../simulation/drawingGeometry.ts';
import { getLayerBounds } from '../../simulation/layerGeometry.ts';
import { drawReefSection } from './reefSectionDrawing.ts';
import { paintRock } from './rockTextures.ts';
import { drawBha, drawSurfaceRig, strokeWellbore, wellboreRadius } from './equipmentDrawing.ts';
import type { AnimationState, DrillingMotion } from './drillingAnimation.ts';
import { STRING_DATA } from '../../simulation/drillString.ts';
import type { InstalledCasing } from '../../simulation/wellHydraulics.ts';
import { AXIS_BOTTOM, AXIS_RIGHT, drawSectionAxes, sectionDepthMarks } from './sectionAxes.ts';
import type { SectionFrame } from './sectionAxes.ts';

interface SceneCasing { md: number; outsideM?: InstalledCasing['outsideM'] }
const surfaceCasing: readonly SceneCasing[] = [{ md: STRING_DATA.casingShoeMd }];

export interface DrillingScene {
  guided?: boolean;
  casing?: readonly SceneCasing[];
  actualFlow?: number;
  showOpenHole?: boolean;
  plannedShoeMd?: number;
  coreBarrel?:boolean;
  installedBha: BhaType;
  activeIncident: IncidentType;
  bopClosed: boolean;
  scenario: LocationScenario;
  trajectory: TrajectoryPoint[];
  currentPoint: TrajectoryPoint;
  controls: DrillingControls;
  telemetry: DrillingTelemetry;
  getReservoirBounds: (east: number, tvd?: number) => ReservoirBounds;
  targetSpec: WellTargetSpec;
}
export interface CuttingParticle { x: number; y: number; life: number; speed: number; side: number; size: number }
interface FormationLabel { layer: Layer; top: number; bottom: number }
export interface SceneCache {
  canvas?: HTMLCanvasElement;
  scenario?: LocationScenario;
  key?: string;
  labels: FormationLabel[];
}
export const createSceneCache = (): SceneCache => ({ labels: [] });
interface ProjectedPoint { east: number; tvd: number; inclination: number }
export const computeProjectedTrajectory = (
  startPoint: TrajectoryPoint,
  controls: DrillingControls,
  lengthMD: number = 75,
  stepMD: number = 2.5,
  installedBha: BhaType = 'MOTOR'
): ProjectedPoint[] => {
  const points: ProjectedPoint[] = [];
  let curSignedInc = startPoint.signedInclination ?? (startPoint.sector === 'WEST' ? -startPoint.inclination : startPoint.inclination);
  let curEast = startPoint.east;
  let curTVD = startPoint.tvd;

  const maxAllowedInc = installedBha === 'RSS' ? 110 : 100;
  const steps = Math.round(lengthMD / stepMD);
  let curDeflector = controls.deflectorDirection;
  let curToolface = controls.toolfaceAngle;

  for (let i = 1; i <= steps; i++) {
    const stepLimit = Math.max(maxAllowedInc, Math.abs(curSignedInc));
    let doglegPer10m = 0;
    const bentPower = controls.bentSubAngle * 1.85;

    if (controls.steeringMode === 'SLIDE') {
      if (curDeflector === 'NONE') {
        doglegPer10m = 0;
      } else if (curDeflector === 'LEFT_WEST') {
        const isBuild = Math.abs(curToolface) <= 45;
        if (isBuild) {
          doglegPer10m = -bentPower;
          curSignedInc += (doglegPer10m * (stepMD / 10));
        } else {
          doglegPer10m = bentPower;
          curSignedInc += (doglegPer10m * (stepMD / 10));
          if (curSignedInc >= 0) {
            curDeflector = 'RIGHT_EAST';
            curToolface = 0;
          }
        }
      } else if (curDeflector === 'RIGHT_EAST') {
        const isBuild = Math.abs(curToolface) <= 45;
        if (isBuild) {
          doglegPer10m = bentPower;
          curSignedInc += (doglegPer10m * (stepMD / 10));
        } else {
          doglegPer10m = -bentPower;
          curSignedInc += (doglegPer10m * (stepMD / 10));
          if (curSignedInc <= 0) {
            curDeflector = 'LEFT_WEST';
            curToolface = 0;
          }
        }
      }
    } else if (controls.steeringMode === 'RSS') {
      const targetSigned = curDeflector === 'NONE' ? curSignedInc
        : curDeflector === 'LEFT_WEST' ? -controls.rssTargetInc : controls.rssTargetInc;
      const diff = targetSigned - curSignedInc;
      const maxDls = 3.6;
      doglegPer10m = Math.sign(diff) * Math.min(maxDls, Math.abs(diff) * 0.45);
      curSignedInc += (doglegPer10m * (stepMD / 10));
    } else {
      if (Math.abs(curSignedInc) > 0.05) {
        doglegPer10m = curSignedInc > 0 ? -0.04 : 0.04;
        curSignedInc += (doglegPer10m * (stepMD / 10));
      }
    }

    curSignedInc = Math.max(-stepLimit, Math.min(stepLimit, curSignedInc));
    const incRad = (curSignedInc * Math.PI) / 180;
    curTVD += stepMD * Math.cos(incRad);
    curEast += stepMD * Math.sin(incRad);

    points.push({ east: curEast, tvd: curTVD, inclination: Math.abs(curSignedInc) });
  }

  return points;
};

export function geosteeringCamera(width: number, height: number, point: TrajectoryPoint, projected: readonly ProjectedPoint[]) {
  let west = 0, east = 0;
  for (const sample of projected) {
    const offset = sample.east - point.east;
    west = Math.max(west, -offset);
    east = Math.max(east, offset);
  }
  const inclination = signedInclination(point);
  const direction = Math.abs(inclination) > .02 ? Math.sign(inclination) : Math.sign(east - west);
  const centerX = width * (.5 - .22 * direction);
  const edge = Math.min(30, width * .06);
  const zoomX = Math.min(12,
    west > 0 ? (centerX - edge) / west : Infinity,
    east > 0 ? (width - centerX - edge) / east : Infinity);
  return { centerX, centerY: height * .52, zoomX, zoomY: Math.min(16, height / 34) };
}

export function drawDrillingScene(ctx: CanvasRenderingContext2D, width: number, height: number, scene: DrillingScene, viewMode: ViewMode, animation: AnimationState, motion: DrillingMotion, particles: CuttingParticle[], textures: boolean, cache: SceneCache) {
  const showAxes = width >= 280 && height >= 160;
  if(showAxes){width-=AXIS_RIGHT;height-=AXIS_BOTTOM;}
  let frame: SectionFrame|undefined;
  const { installedBha, scenario, trajectory, currentPoint, controls, getReservoirBounds, targetSpec } = scene;

  const curveX = (origin: number, scale: number) => origin + currentPoint.east * scale;
  const curveY = (origin: number, scale: number) => origin + currentPoint.tvd * scale;
  const drawAssembly = (ox: number, oy: number, sx: number, sy: number, size: number) => {
    const spine = createBhaSpine(trajectory,currentPoint,p => ({x:ox+p.east*sx,y:oy+p.tvd*sy}),
      screenBitRotation(currentPoint,sx,sy),78*size);
    drawBha(ctx,spine,size,installedBha,motion,animation,!!scene.coreBarrel);
    ctx.save(); ctx.fillStyle = DRILLING_COLORS.cuttings;
    for (const p of particles) {
      const distance = Math.max(0,-p.x*size);
      if (distance > spine.length) continue;
      const base = spine.at(distance), lateral = p.y*size;
      ctx.globalAlpha = Math.max(0,1-p.life/2.4)*.8;
      ctx.save(); ctx.translate(base.x-Math.sin(base.angle)*lateral,base.y+Math.cos(base.angle)*lateral);
      ctx.rotate(base.angle); ctx.fillRect(0,0,p.size*size,p.size*.7*size); ctx.restore();
    }
    ctx.restore();
  };
  const drawWellbore = (ox: number, oy: number, sx: number, sy: number, size: number) => {
    if (!trajectory.length) return;
    const path = new Path2D(), pay = new Path2D();
    if (trajectory[0].md === 100) path.moveTo(ox,oy);
    trajectory.forEach((pt,i) => {
      const x = ox+pt.east*sx, y = oy+pt.tvd*sy;
      if (i || trajectory[0].md === 100) path.lineTo(x,y); else path.moveTo(x,y);
    });
    path.lineTo(curveX(ox,sx),curveY(oy,sy));
    const strings = scene.casing ?? surfaceCasing;
    const shoes: { x: number; y: number; nx: number; ny: number; radius: number; label: string; planned?: boolean }[] = [];
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (let index = 0; index < strings.length; index++) {
      const shoe = strings[index];
      if (shoe.md > currentPoint.md) continue;
      const casing = new Path2D();
      casing.moveTo(ox, oy);
      let previous = { md: 0, tvd: 0, east: 0 };
      const radius = wellboreRadius(size) + 3 + 4.5 * (strings.length - index - 1);
      for (let i = 0; i <= trajectory.length; i++) {
        const point = trajectory[i] ?? currentPoint;
        if (point.md <= previous.md) continue;
        const dx = (point.east - previous.east) * sx;
        const dy = (point.tvd - previous.tvd) * sy;
        const x = ox + previous.east * sx;
        const y = oy + previous.tvd * sy;
        if (point.md >= shoe.md) {
          const fraction = (shoe.md - previous.md) / (point.md - previous.md);
          const length = Math.hypot(dx, dy);
          const endX = x + dx * fraction, endY = y + dy * fraction;
          casing.lineTo(endX, endY);
  const diameter = shoe.outsideM === undefined ? '' : ' ' + (shoe.outsideM * 1000).toLocaleString(numberLocale(),{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:false}) + t(" мм");
          shoes.push({ x: endX, y: endY, nx: length ? -dy / length : -1, ny: length ? dx / length : 0,
            radius, label: t("Башмак") + diameter + ' · ' + Math.round(shoe.md) + t(" м MD") });
          break;
        }
        casing.lineTo(x + dx, y + dy);
        previous = point;
      }
      // The narrower string and then the bore cover the center of each stroke.
      ctx.strokeStyle = '#0b1925';
      ctx.lineWidth = 2 * (radius + 1.5);
      ctx.stroke(casing);
      ctx.strokeStyle = '#ddf3ff';
      ctx.lineWidth = 2 * radius;
      ctx.stroke(casing);
    }
    const lastShoe = strings.at(-1);
    if (scene.showOpenHole && lastShoe && currentPoint.md > lastShoe.md) {
      const start = shoes.at(-1);
      if (start) {
        const openHole = new Path2D();
        openHole.moveTo(start.x, start.y);
        for (const point of trajectory) {
          if (point.md > lastShoe.md) openHole.lineTo(ox + point.east * sx, oy + point.tvd * sy);
        }
        openHole.lineTo(curveX(ox,sx),curveY(oy,sy));
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2 * (wellboreRadius(size) + 2.5);
        ctx.setLineDash([5, 4]);
        ctx.stroke(openHole);
      }
    }
    ctx.restore();
    let inPay=false;
    for (let i=0;i<=trajectory.length;i++) {
      const p=i<trajectory.length?trajectory[i]:currentPoint;
      if (p.inPayZone) {
        if (inPay) pay.lineTo(ox+p.east*sx,oy+p.tvd*sy); else pay.moveTo(ox+p.east*sx,oy+p.tvd*sy);
        inPay=true;
      } else inPay=false;
    }
    const tip = createBhaSpine(trajectory,currentPoint,p => ({x:ox+p.east*sx,y:oy+p.tvd*sy}),
      screenBitRotation(currentPoint,sx,sy),1).at(0);
    strokeWellbore(ctx,path,pay,size,motion,animation,tip);
    if (scene.plannedShoeMd === currentPoint.md) {
      shoes.push({ x: tip.x, y: tip.y, nx: -Math.sin(tip.angle), ny: Math.cos(tip.angle),
        radius: wellboreRadius(size) + 5, label: t("Планируемый башмак · ") + Math.round(currentPoint.md) + t(" м MD"), planned: true });
    }
    ctx.save();
    ctx.font = '600 11px system-ui';
    ctx.textBaseline = 'middle';
    ctx.lineCap = 'round';
    const labels: { x: number; y: number; width: number }[] = [];
    for (const { x, y, nx, ny, radius, label, planned } of shoes.reverse()) {
      if (x < 0 || x > width || y < 0 || y > height) continue;
      const textWidth = ctx.measureText(tx(label)).width + 12;
      const right = x + radius + 14 + textWidth <= width;
      const labelX = right ? x + radius + 14 : x - radius - 14 - textWidth;
      const edge = right ? labelX : labelX + textWidth;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        const start = side * (radius - 2);
        const end = side * (radius + 4);
        ctx.moveTo(x + nx * start, y + ny * start);
        ctx.lineTo(x + nx * end, y + ny * end);
      }
      ctx.strokeStyle = '#0b1925';
      ctx.lineWidth = 5;
      ctx.setLineDash(planned ? [2, 2] : []);
      ctx.stroke();
      const ink = planned ? '#fbbf24' : '#ddf3ff';
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      if (labelX < 0 || labels.some(other => Math.abs(y - other.y) < 19 &&
        labelX < other.x + other.width && labelX + textWidth > other.x)) continue;
      labels.push({ x: labelX, y, width: textWidth });
      const side = ((nx >= 0) === right) ? 1 : -1;
      const end = side * (radius + 4);
      ctx.beginPath();
      ctx.moveTo(x + nx * end, y + ny * end);
      ctx.lineTo(edge, y);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#0b1925';
      ctx.fillRect(labelX, y - 9, textWidth, 18);
      ctx.fillStyle = ink;
      ctx.fillText(tx(label), labelX + 6, y);
    }
    ctx.restore();
  };
  const drawTargetRoofMarkers = (
    ctx: CanvasRenderingContext2D,
    centerX: number,
    roofY: number,
    halfWidthPx: number,
    showLabel: boolean = true
  ) => {
    ctx.save();

    const leftX = centerX - halfWidthPx;
    const rightX = centerX + halfWidthPx;
    const fullWidth = rightX - leftX;

    // 1. Target Window Glow along the roof line
    const glowH = 22;
    const roofGlow = ctx.createLinearGradient(0, roofY - glowH, 0, roofY + glowH);
    roofGlow.addColorStop(0, 'rgba(245, 158, 11, 0.0)');
    roofGlow.addColorStop(0.35, 'rgba(245, 158, 11, 0.22)');
    roofGlow.addColorStop(0.5, 'rgba(245, 158, 11, 0.45)');
    roofGlow.addColorStop(0.65, 'rgba(245, 158, 11, 0.22)');
    roofGlow.addColorStop(1, 'rgba(245, 158, 11, 0.0)');
    ctx.fillStyle = roofGlow;
    ctx.fillRect(leftX - 8, roofY - glowH, fullWidth + 16, glowH * 2);

    // 2. High-visibility Landing Bar along the Roof Line
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(leftX, roofY);
    ctx.lineTo(rightX, roofY);
    ctx.stroke();

    // Secondary inner striped accent on the roof
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(leftX + 4, roofY);
    ctx.lineTo(rightX - 4, roofY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 3. Left Boundary Marker (Bracket / Gate Post)
    const postHeight = Math.max(14, Math.min(26, halfWidthPx * 0.4));
    const tickLen = 8;
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    // Vertical post
    ctx.moveTo(leftX, roofY - postHeight);
    ctx.lineTo(leftX, roofY + postHeight);
    // Inward top and bottom ticks
    ctx.moveTo(leftX + tickLen, roofY - postHeight);
    ctx.lineTo(leftX, roofY - postHeight);
    ctx.moveTo(leftX + tickLen, roofY + postHeight);
    ctx.lineTo(leftX, roofY + postHeight);
    ctx.stroke();

    // Left cap dots
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(leftX, roofY - postHeight, 3, 0, Math.PI * 2);
    ctx.arc(leftX, roofY + postHeight, 3, 0, Math.PI * 2);
    ctx.fill();

    // 4. Right Boundary Marker (Bracket / Gate Post)
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    // Vertical post
    ctx.moveTo(rightX, roofY - postHeight);
    ctx.lineTo(rightX, roofY + postHeight);
    // Inward top and bottom ticks
    ctx.moveTo(rightX - tickLen, roofY - postHeight);
    ctx.lineTo(rightX, roofY - postHeight);
    ctx.moveTo(rightX - tickLen, roofY + postHeight);
    ctx.lineTo(rightX, roofY + postHeight);
    ctx.stroke();

    // Right cap dots
    ctx.beginPath();
    ctx.arc(rightX, roofY - postHeight, 3, 0, Math.PI * 2);
    ctx.arc(rightX, roofY + postHeight, 3, 0, Math.PI * 2);
    ctx.fill();

    // 5. Center Target Pointer (Downward Chevron ▼ on roof)
    const chevronSize = Math.max(7, Math.min(13, halfWidthPx * 0.25));
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(centerX - chevronSize, roofY - chevronSize * 1.5);
    ctx.lineTo(centerX + chevronSize, roofY - chevronSize * 1.5);
    ctx.lineTo(centerX, roofY);
    ctx.closePath();
    ctx.fill();

    // Center crosshair tick
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(centerX, roofY - chevronSize * 2.2);
    ctx.lineTo(centerX, roofY + chevronSize);
    ctx.stroke();

    // 6. Professional Target Badge
    if (showLabel) {
      const badgeW = Math.min(265, width - 24);
      const badgeH = 38;
      let badgeX = scene.guided && viewMode === 'OVERVIEW' ? centerX - 20 : centerX - badgeW / 2;
      let badgeY = roofY - postHeight - badgeH - 8;

      const canvasW = width;
      const canvasH = height;

      // Keep badge within screen horizontally
      if (badgeX < 10) badgeX = 10;
      if (badgeX + badgeW > canvasW - 12) badgeX = canvasW - badgeW - 12;

      // If badge would extend above top, flip it below the roof line
      if (badgeY < 56) {
        badgeY = roofY + postHeight + 10;
      }
      if (badgeY + badgeH > canvasH - 10) badgeY = canvasH - badgeH - 10;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1;
      ctx.strokeRect(badgeX, badgeY, badgeW, badgeH);

      // Connecting pointer line from badge to center chevron
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.6)';
      ctx.beginPath();
      if (badgeY < roofY) {
        ctx.moveTo(centerX, badgeY + badgeH);
        ctx.lineTo(centerX, roofY - chevronSize * 1.5);
      } else {
        ctx.moveTo(centerX, badgeY);
        ctx.lineTo(centerX, roofY + chevronSize);
      }
      ctx.stroke();

      ctx.fillStyle = '#f59e0b';
      ctx.font = '600 12px system-ui';
      ctx.textAlign = 'left';
      ctx.fillText(tx(t("ЦЕЛЬ: КРОВЛЯ ПЛАСТА [{0} м]", targetSpec.targetDiameter)), badgeX + 9, badgeY + 15, badgeW - 18);
      ctx.fillStyle = '#c2d2e1';
      ctx.font = '11px system-ui';
      ctx.fillText(
        tx(t("E:{0}м TVD:{1}м (±{2}м)", targetSpec.targetEast.toFixed(0), targetSpec.targetTVD.toFixed(0), (targetSpec.targetDiameter / 2).toFixed(0))),
        badgeX + 9,
        badgeY + 30,
        badgeW - 18
      );
    }

    ctx.restore();
  };

  /**
   * 1. OVERVIEW MODE: Macro cross-section of the entire geological column and wellbore
   */
  const drawGeology = (originX: number, originY: number, scaleX: number, scaleY: number) => {
    const ratio = ctx.getTransform().a;
    const key = [width,height,originX,originY,scaleX,scaleY,textures,ratio].join(':');
    if (cache.key === key && cache.scenario === scenario && cache.canvas) {
      ctx.drawImage(cache.canvas, 0, 0, width, height); return cache.labels;
    }
    const background = cache.canvas ?? document.createElement('canvas');
    background.width = Math.round(width * ratio); background.height = Math.round(height * ratio);
    const rockCtx = background.getContext('2d')!;
    rockCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const finish = (labels: FormationLabel[]) => {
      cache.canvas = background; cache.key = key; cache.scenario = scenario; cache.labels = labels;
      ctx.drawImage(background, 0, 0, width, height); return labels;
    };
    if (scenario.reef) {
      drawReefSection(rockCtx, scenario, width, height, originX, originY, scaleX, scaleY, getReservoirBounds, textures);
      return finish([]);
    }
    const target = scenario.layers.find(l => l.isReservoir)!;
    const labels: FormationLabel[] = [];
    for (const layer of scenario.layers) {
      const at = (x: number) => getLayerBounds(layer, target, getReservoirBounds((x - originX) / scaleX));
      const topY = (x: number) => originY + at(x).top * scaleY;
      const botY = (x: number) => originY + at(x).bottom * scaleY;
      const top = topY(22), bottom = botY(22);
      labels.push({layer, top, bottom});
      rockCtx.beginPath(); rockCtx.moveTo(0, topY(0));
      for (let x = 6; x < width; x += 6) rockCtx.lineTo(x, topY(x));
      rockCtx.lineTo(width, topY(width)); rockCtx.lineTo(width, botY(width));
      for (let x = width - 6; x > 0; x -= 6) rockCtx.lineTo(x, botY(x));
      rockCtx.lineTo(0, botY(0)); rockCtx.closePath();
      paintRock(rockCtx, layer, layer.uncertainInterbed ? .08 : layer.isReservoir ? .48 : .3, textures, originX, originY, scaleX, scaleY);
      rockCtx.beginPath(); rockCtx.moveTo(0, topY(0));
      for (let x = 6; x < width; x += 6) rockCtx.lineTo(x, topY(x));
      rockCtx.lineTo(width, topY(width));
      rockCtx.strokeStyle = layer.isReservoir ? '#e8b44f' : 'rgba(177,198,213,.40)';
      rockCtx.lineWidth = layer.isReservoir ? 2 : 1; rockCtx.setLineDash(layer.uncertainInterbed ? [6,5] : []); rockCtx.stroke(); rockCtx.setLineDash([]);
      if (layer.isReservoir || layer.uncertainInterbed) {
        rockCtx.beginPath(); rockCtx.moveTo(0, botY(0));
        for (let x = 6; x < width; x += 6) rockCtx.lineTo(x, botY(x));
        rockCtx.lineTo(width, botY(width)); rockCtx.strokeStyle = layer.isReservoir ? '#6bb9df' : 'rgba(161,184,200,.25)';
        rockCtx.lineWidth = 1; rockCtx.setLineDash([5,5]); rockCtx.stroke(); rockCtx.setLineDash([]);
      }
    }
    return finish(labels);
  };

  const renderOverview = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const scaleY = (height * 0.82) / Math.max(1800, targetSpec.targetTVD + 200, currentPoint.tvd + 200);
    const targetRadius = scenario.hydraulics?.verticalTarget === undefined ? targetSpec.targetDiameter / 2 : 0;
    let minEast = Math.min(0, currentPoint.east, targetSpec.targetEast - targetRadius);
    let maxEast = Math.max(0, currentPoint.east, targetSpec.targetEast + targetRadius);
    for (const point of trajectory) {
      minEast = Math.min(minEast, point.east);
      maxEast = Math.max(maxEast, point.east);
    }
    const margin = Math.min(64, width * .12);
    const scaleX = Math.min(scaleY * 1.55, (width - 2 * margin) / Math.max(1, maxEast - minEast));
    const hasWestManeuver = targetSpec.profileType === 'TURN_BACK' || currentPoint.east < 25;
    const preferredX = width * (scene.guided ? .39 : hasWestManeuver ? .36 : .24);
    const originX = Math.min(width - margin - maxEast * scaleX, Math.max(margin - minEast * scaleX, preferredX));
    const originY = 56;
    frame={originX,originY,scaleX,scaleY};

    let lastFormationLabelY = 40;
    const layers = drawGeology(originX, originY, scaleX, scaleY);
    for (const {layer,top,bottom} of layers) {
      if (bottom < 60 || top > height - 28) continue;
      const y = Math.max(70, top + 17);
      if ((bottom - top >= 21 || layer.isReservoir || layer.uncertainInterbed) && y - lastFormationLabelY >= 22) {
        drawFormationLabel(ctx, (layer.isReservoir ? '★ ' : '') + layer.name, y, scene.guided ? Math.min(width, (originX - 28) / .62) : width);
        lastFormationLabelY = y;
      }
    }

    // KOP limit line
    if (scenario.hydraulics?.verticalTarget === undefined) {
      const kopY = originY + targetSpec.kopDepthTVD * scaleY;
      ctx.save();
      ctx.strokeStyle = 'rgba(127, 201, 244, 0.60)';
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(originX - 40, kopY);
      ctx.lineTo(Math.min(width - 12, originX + 260), kopY);
      ctx.stroke();
      const label = t("Лимит KOP: не выше {0} м", targetSpec.kopDepthTVD);
      ctx.font = '600 11px system-ui';
      const labelW = ctx.measureText(tx(label)).width + 14;
      const x = Math.max(8, Math.min(originX + 12, width - labelW - 8));
      ctx.fillStyle = '#0b1927e8'; ctx.fillRect(x, kopY - 23, labelW, 20);
      ctx.fillStyle = '#9bd8fa'; ctx.fillText(tx(label), x + 7, kopY - 9);
      ctx.restore();
    }

    drawSurfaceRig(ctx, originX, originY, animation,targetSpec.purpose);

    // Fixed Target Landing Window on Reservoir Roof
    const targetScreenX = originX + targetSpec.targetEast * scaleX;
    const targetScreenY = originY + targetSpec.targetTVD * scaleY;
    const targetHalfWidthPx = Math.max(12, (targetSpec.targetDiameter / 2) * scaleX);
    if (scenario.hydraulics?.verticalTarget === undefined) drawTargetRoofMarkers(ctx, targetScreenX, targetScreenY, targetHalfWidthPx, true);

    drawWellbore(originX, originY, scaleX, scaleY, .38);

    // Projected Future Wellbore Trajectory (subtle & semi-transparent)
    const projectedInOverview = computeProjectedTrajectory(currentPoint, controls, 70, 2.5, installedBha);
    if (projectedInOverview.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = scene.guided ? 'rgba(137,224,255,.95)' : 'rgba(56, 189, 248, 0.28)';
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      const curBitStartX = originX + currentPoint.east * scaleX;
      const curBitStartY = originY + currentPoint.tvd * scaleY;
      ctx.moveTo(curBitStartX, curBitStartY);
      projectedInOverview.forEach((pt) => {
        const px = originX + pt.east * scaleX;
        const py = originY + pt.tvd * scaleY;
        ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    drawAssembly(originX, originY, scaleX, scaleY, .38);

    // Top-Right Live KPI Panel
  };

  /**
   * 2. ADVANCED APPROACH ZOOM: Dynamic camera framing Bit and Target Circle simultaneously
   */
  const drawFormationLabel = (ctx: CanvasRenderingContext2D, name: string, y: number, width: number) => {
    ctx.save(); ctx.font = '500 12px system-ui'; ctx.textAlign = 'left';
    const labelWidth = Math.min(width * .62, ctx.measureText(tx(name)).width + 18);
    ctx.fillStyle = 'rgba(8,17,29,.92)'; ctx.fillRect(8, y - 15, labelWidth, 22);
    ctx.fillStyle = '#e1eaf3'; ctx.fillText(tx(name), 17, y, Math.max(40, labelWidth - 18)); ctx.restore();
  };
  const renderApproachZoom = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const bitEast = currentPoint.east;
    const bitTVD = currentPoint.tvd;
    const tgtEast = targetSpec.targetEast;
    const tgtTVD = targetSpec.targetTVD;
    const targetRadiusWorld = targetSpec.targetDiameter / 2;

    // Projected future trajectory ahead of bit
    const projectedPoints = computeProjectedTrajectory(currentPoint, controls, 70, 2.5, installedBha);

    // Compute bounding box in world meters enclosing:
    // 1) The drill bit position
    // 2) Target interval on roof [tgtEast ± targetRadiusWorld] and tgtTVD
    // 3) Projected future trajectory points
    // 4) KOP depth if bit is near/above KOP (user request 3)
    let minWorldEast = Math.min(bitEast, tgtEast - targetRadiusWorld);
    let maxWorldEast = Math.max(bitEast, tgtEast + targetRadiusWorld);
    let minWorldTVD = Math.min(bitTVD, tgtTVD - targetRadiusWorld);
    let maxWorldTVD = Math.max(bitTVD, tgtTVD + targetRadiusWorld);

    if (bitTVD <= targetSpec.kopDepthTVD + 120) {
      minWorldTVD = Math.min(minWorldTVD, targetSpec.kopDepthTVD - 15);
    }

    projectedPoints.forEach((pt) => {
      minWorldEast = Math.min(minWorldEast, pt.east);
      maxWorldEast = Math.max(maxWorldEast, pt.east);
      minWorldTVD = Math.min(minWorldTVD, pt.tvd);
      maxWorldTVD = Math.max(maxWorldTVD, pt.tvd);
    });

    // World padding in meters:
    // Left/Right margin, extra clearance on the right for target label badge
    const marginEast = 20;
    const marginTVD = 18;
    minWorldEast -= marginEast;
    maxWorldEast += marginEast + 28; // extra room for target label badge
    minWorldTVD -= marginTVD;
    maxWorldTVD += marginTVD;

    const worldW = Math.max(50, maxWorldEast - minWorldEast);
    const worldH = Math.max(40, maxWorldTVD - minWorldTVD);

    // Padding in screen space (pixels)
    const padLeft = 40;
    const padRight = width > 700 ? 60 : 36;
    const padTop = 64; // Under top switcher buttons and header
    const padBottom = 34;

    const availW = Math.max(80, width - (padLeft + padRight));
    const availH = Math.max(80, height - (padTop + padBottom));

    // True isotropic scaling: guarantees 100% fit of both bit and target markers in viewport!
    const scaleX = availW / worldW;
    const scaleY = availH / worldH;
    const zoom = Math.min(4.8, Math.min(scaleX, scaleY));

    // Center world bounding box in available screen viewport
    const availCenterX = padLeft + availW / 2;
    const availCenterY = padTop + availH / 2;

    const worldCenterX = (minWorldEast + maxWorldEast) / 2;
    const worldCenterY = (minWorldTVD + maxWorldTVD) / 2;

    const originX = availCenterX - worldCenterX * zoom;
    const originY = availCenterY - worldCenterY * zoom;
    frame={originX,originY,scaleX:zoom,scaleY:zoom};

    const bitScreenX = originX + bitEast * zoom;
    const bitScreenY = originY + bitTVD * zoom;
    const tgtScreenX = originX + tgtEast * zoom;
    const tgtScreenY = originY + tgtTVD * zoom;
    const tgtRadius = targetRadiusWorld * zoom;

    const formationLabels = drawGeology(originX, originY, zoom, zoom).filter(({top,bottom}) => bottom > 60 && top < height - 28);
    let lastFormationLabel = 42;
    formationLabels.forEach(({layer,top}, index) => {
      const y = Math.max(66, lastFormationLabel + 23, Math.min(top + 16, height - 35 - (formationLabels.length - index - 1) * 23));
      if (y < height - 26) { drawFormationLabel(ctx, (layer.isReservoir ? '★ ' : '') + layer.name, y, width); lastFormationLabel = y; }
    });

    // KOP limit line in Approach Zoom (user request 3)
    const kopY = originY + targetSpec.kopDepthTVD * zoom;
    if (scenario.hydraulics?.verticalTarget === undefined && kopY >= 15 && kopY <= height - 8) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, kopY);
      ctx.lineTo(width, kopY);
      ctx.stroke();

      const kopBadgeW = Math.min(270, width - 32);
      const kopBadgeH = 24;
      const kopBadgeX = 16;
      const kopBadgeY = Math.min(height - kopBadgeH - 4, kopY - 28 >= 56 ? kopY - 28 : kopY + 4);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(kopBadgeX, kopBadgeY, kopBadgeW, kopBadgeH);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.strokeRect(kopBadgeX, kopBadgeY, kopBadgeW, kopBadgeH);

      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 11px system-ui';
      ctx.textAlign = 'left';
      ctx.fillText(tx(t("Лимит KOP: не выше {0} м TVD", targetSpec.kopDepthTVD)), kopBadgeX + 8, kopBadgeY + 16, kopBadgeW - 16);
      ctx.restore();
    }

    // Draw Target Landing Markers directly on Reservoir Roof
    if (scenario.hydraulics?.verticalTarget === undefined) drawTargetRoofMarkers(ctx, tgtScreenX, tgtScreenY, tgtRadius, true);

    // Guide dashed vector from bit to target center:
    // Subtle and semi-transparent as requested by user
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(bitScreenX, bitScreenY);
    ctx.lineTo(tgtScreenX, tgtScreenY);
    ctx.stroke();
    ctx.restore();

    drawWellbore(originX, originY, zoom, zoom, .6);

    // Future Projected Trajectory (subtle & semi-transparent dashed line)
    // As requested: "линию-проекцию будущего ствола скважины, сделай ее не сильно заметной, полупрозрачной"
    if (projectedPoints.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.moveTo(bitScreenX, bitScreenY);
      projectedPoints.forEach((pt) => {
        const px = originX + pt.east * zoom;
        const py = originY + pt.tvd * zoom;
        ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Subtle small terminus dot
      const lastPt = projectedPoints[projectedPoints.length - 1];
      const endX = originX + lastPt.east * zoom;
      const endY = originY + lastPt.tvd * zoom;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.40)';
      ctx.beginPath();
      ctx.arc(endX, endY, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawAssembly(originX, originY, zoom, zoom, .6);


  };

  /**
   * 3. GEOSTEERING MODE: Ultra-high detail micro-cross section of the reservoir layer
   */
  const renderGeosteering = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    ctx.fillStyle = '#080c14';
    ctx.fillRect(0, 0, width, height);

    const projectedInGeo = computeProjectedTrajectory(currentPoint, controls, 60, 2.5, installedBha);
    const { centerX, centerY, zoomX, zoomY } = geosteeringCamera(width, height, currentPoint, projectedInGeo);

    const curEast = currentPoint.east;
    const curTVD = currentPoint.tvd;
    frame={originX:centerX-curEast*zoomX,originY:centerY-curTVD*zoomY,scaleX:zoomX,scaleY:zoomY};

    const visibleLayers = drawGeology(centerX - curEast * zoomX, centerY - curTVD * zoomY, zoomX, zoomY);

    // Draw Landing Target Window on Reservoir Roof if within horizontal view
    const targetGeonavX = centerX + (targetSpec.targetEast - curEast) * zoomX;
    const targetGeonavY = centerY + (targetSpec.targetTVD - curTVD) * zoomY;
    const targetHalfWidthPx = (targetSpec.targetDiameter / 2) * zoomX;

    if (targetGeonavX >= -targetHalfWidthPx - 50 && targetGeonavX <= width + targetHalfWidthPx + 50) {
      drawTargetRoofMarkers(ctx, targetGeonavX, targetGeonavY, targetHalfWidthPx, true);
    }

    const resBounds = getReservoirBounds(curEast);
    const topScreenY = centerY + (resBounds.top - curTVD) * zoomY;
    const botScreenY = centerY + (resBounds.bottom - curTVD) * zoomY;

    let lastLabelY = 45;
    for (const {layer,top,bottom} of visibleLayers) {
      if (bottom < 60 || top > height - 30) continue;
      const y = Math.max(66, top + 20, lastLabelY + 24);
      if (y < height - 28) { drawFormationLabel(ctx, layer.name, y, width); lastLabelY = y; }
    }

    // Distinct Non-overlapping Boundary Name Badges
    if (resBounds.exists !== false && !scene.guided) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(width - 190, Math.max(50, topScreenY - 26), 180, 20);
    ctx.strokeStyle = '#ef4444';
    ctx.strokeRect(width - 190, Math.max(50, topScreenY - 26), 180, 20);
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 9px Consolas, Liberation Mono, monospace';
    ctx.fillText(tx(t("КРОВЛЯ ЦЕЛЕВОГО ПЛАСТА")), width - 182, Math.max(50, topScreenY - 26) + 14);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(width - 190, Math.min(height - 40, botScreenY + 6), 180, 20);
    ctx.strokeStyle = '#38bdf8';
    ctx.strokeRect(width - 190, Math.min(height - 40, botScreenY + 6), 180, 20);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 9px Consolas, Liberation Mono, monospace';
    ctx.fillText(tx(scenario.reservoirBaseLabel ?? t("ВНК / ПОДОШВА (ВОДЯНОЙ ПЛАСТ)")), width - 182, Math.min(height - 40, botScreenY + 6) + 14, 164);
    }

    drawWellbore(centerX - curEast * zoomX, centerY - curTVD * zoomY, zoomX, zoomY, 1);

    // Projected Future Wellbore Trajectory in Geonavigation view (subtle & semi-transparent)
    if (projectedInGeo.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = scene.guided ? 'rgba(137,224,255,.95)' : 'rgba(56, 189, 248, 0.35)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.moveTo(centerX, centerY);
      projectedInGeo.forEach((pt) => {
        const px = centerX + (pt.east - curEast) * zoomX;
        const py = centerY + (pt.tvd - curTVD) * zoomY;
        ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.restore();
    }

    drawAssembly(centerX - curEast * zoomX, centerY - curTVD * zoomY, zoomX, zoomY, 1);

    // Geosteering Targets & Distance HUD
    const distToTop = Math.max(0, currentPoint.tvd - resBounds.top);
    const distToBottom = Math.max(0, resBounds.bottom - currentPoint.tvd);

    // Crosshair
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(centerX - 40, centerY);
    ctx.lineTo(centerX + 60, centerY);
    ctx.moveTo(centerX, centerY - 40);
    ctx.lineTo(centerX, centerY + 40);
    ctx.stroke();
    ctx.setLineDash([]);

    // Geonavigation Info Panel (Top-Right)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    const hudX = Math.max(10, width - 280);
    const hudY = width < 330 ? 79 : width < 620 ? 52 : 12;
    const hudWidth = Math.min(268, width - hudX - 12);
    ctx.fillRect(hudX, hudY, hudWidth, 108);
    ctx.strokeStyle = '#4e6980';
    ctx.strokeRect(hudX, hudY, hudWidth, 108);

    ctx.fillStyle = '#f59e0b';
    ctx.font = '600 12px system-ui';
    ctx.fillText(tx(t("ГЕОНАВИГАЦИОННЫЙ ПЛАНШЕТ")), hudX + 10, hudY + 18, hudWidth - 20);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '12px system-ui';
    ctx.fillText(tx(resBounds.exists === false ? t("ВНЕ РИФОВОЙ ПОСТРОЙКИ") : t("До кровли: {0} м", distToTop.toFixed(2))), hudX + 10, hudY + 38, hudWidth - 20);
    ctx.fillText(tx(resBounds.exists === false ? t("Целевой пласт отсутствует") : t("До {0}: {1} м", scenario.reservoirBaseLabel ? t("подошвы") : t("ВНК"), distToBottom.toFixed(2))), hudX + 10, hudY + 55, hudWidth - 20);
    ctx.fillText(tx(t("Зенитный угол: {0}° {1}", currentPoint.inclination.toFixed(1), currentPoint.sector === 'WEST' ? t("З") : currentPoint.sector === 'EAST' ? t("В") : '')), hudX + 10, hudY + 72, hudWidth - 20);

    const statusColor = currentPoint.inPayZone ? '#10b981' : (distToTop < 0.5 ? '#ef4444' : '#38bdf8');
    ctx.fillStyle = statusColor;
    ctx.font = '600 12px system-ui';
    ctx.fillText(
      tx(currentPoint.inPayZone ? t("● В ЦЕЛЕВОМ ПЛАСТЕ") : resBounds.exists === false ? t("● ВНЕ ЦЕЛЕВОГО ПЛАСТА") : currentPoint.tvd < resBounds.top ? t("▲ ВЫШЕ КРОВЛИ") : t("▼ НИЖЕ ПОДОШВЫ")),
      hudX + 10,
      hudY + 94,
      hudWidth - 20
    );
  };


  ctx.save();
  if(showAxes){ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();}
  if (viewMode === 'OVERVIEW') renderOverview(ctx, width, height);
  else if (viewMode === 'APPROACH_ZOOM') renderApproachZoom(ctx, width, height);
  else renderGeosteering(ctx, width, height);
  ctx.restore();
  if(showAxes&&frame){
    const edgeEast=(width-frame.originX)/frame.scaleX;
    drawSectionAxes(ctx,width,height,frame,sectionDepthMarks(scenario,getReservoirBounds(edgeEast)));
  }
}
