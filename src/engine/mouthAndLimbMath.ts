import { evalBezierPath1D } from './bezierWarp.ts';

export function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function clampRange(v: number, lo: number, hi: number): number {
  return v <= lo ? lo : v >= hi ? hi : v;
}

export function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

export interface MouthBlendState {
  openT: number;
  openAlpha: number;
  closedAlpha: number;
  poutBlend: number;
  cavityAlpha: number;
  teethAlpha: number;
  tongueAlpha: number;
}

/**
 * Silky center-outward parting alpha across mouthOpen in [0.02, 0.14].
 */
export function computeMouthOpenT(mouthOpen: number): number {
  return smoothstep01(0.02, 0.14, clamp01(mouthOpen));
}

/**
 * Gated pout crossfade: strictly 0 during normal REST/A/I/E/O speech and A<->O transitions
 * so mouth_pout never double-outlines over mouth_cavity/mouth_lip_open.
 * Only blends in cleanly when mouthPucker > 0.72 && mouthOpen < 0.48.
 */
export function computeMouthPoutBlend(mouthOpen: number, mouthPucker: number): number {
  const open = clamp01(mouthOpen);
  const pucker = clamp01(mouthPucker);
  if (pucker <= 0.72 || open >= 0.48) return 0;
  return smoothstep01(0.72, 0.86, pucker) * (1 - smoothstep01(0.36, 0.48, open));
}

export function computeMouthBlendState(
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number,
  hasMouthPout = true
): MouthBlendState {
  const open = clamp01(mouthOpen);
  const form = clampRange(mouthForm, -1, 1);
  const funnel = clamp01(mouthFunnel);
  const pucker = clamp01(mouthPucker);

  const openT = computeMouthOpenT(open);
  const openAlpha = openT;
  const closedAlpha = 1 - openT;
  const poutBlend = hasMouthPout ? computeMouthPoutBlend(open, pucker) : 0;
  const cavityAlpha = openAlpha * (1 - poutBlend);

  const smileBoost = Math.max(0, form) * 0.2;
  const teethVisibility = clampRange(
    0.86 + smileBoost - funnel * 0.66 - pucker * 0.76,
    0.05,
    1.0
  );
  const teethAlpha = cavityAlpha * teethVisibility;
  const tongueAlpha = cavityAlpha;

  return {
    openT,
    openAlpha,
    closedAlpha,
    poutBlend,
    cavityAlpha,
    teethAlpha,
    tongueAlpha,
  };
}

/**
 * Base horizontal scale shared across mouth sub-layers (cavity, lip_open, teeth, tongue).
 */
export function computeMouthBaseScaleX(
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number
): number {
  const smileAmt = Math.max(0, mouthForm);
  const frownAmt = Math.max(0, -mouthForm);
  const roundMax = Math.max(mouthFunnel, mouthPucker);
  const roundMin = Math.min(mouthFunnel, mouthPucker);
  return clampRange(
    0.88 + smileAmt * 0.30 - frownAmt * 0.10 - roundMax * 0.32 - roundMin * 0.08,
    0.54,
    1.28
  );
}

/**
 * Base vertical aperture scale for open-mouth layers.
 */
export function computeMouthBaseScaleY(
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number
): number {
  const smileAmt = Math.max(0, mouthForm);
  return clampRange(
    0.08 + mouthOpen * 0.96 + mouthFunnel * 0.24 - mouthPucker * 0.22 - smileAmt * 0.12 * (1 - mouthOpen * 0.4),
    0.06,
    1.32
  );
}

/**
 * Silky center-outward parting deformation for MOUTH_CLOSED.
 */
export function evalMouthClosedVertexInto(
  bx0: number,
  by0: number,
  u: number,
  v: number,
  boxCx: number,
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number,
  mouthX: number,
  mouthShiftX: number,
  out: Float32Array
): void {
  const cornerCurve = evalBezierPath1D(u, 1.0, -0.15, -0.15, 1.0);
  const centerBell = evalBezierPath1D(u, 0.0, 1.0, 1.0, 0.0);
  const widthFactor = clampRange(
    0.92 + mouthForm * 0.22 - mouthFunnel * 0.16 - mouthPucker * 0.36,
    0.45,
    1.25
  );
  const partingOpen = smoothstep01(0.0, 0.14, mouthOpen);

  out[0] = boxCx + (bx0 - boxCx) * widthFactor + mouthShiftX;
  out[1] =
    by0 -
    mouthForm * 5.0 * cornerCurve +
    (v - 0.5) * partingOpen * 4.4 * centerBell -
    mouthX * (u - 0.5) * 6.0;
}

/**
 * Continuous 2D Bezier vowel morpher for MOUTH_CAVITY and MOUTH_LIP_OPEN.
 * Deforms smoothly across (mouthOpen x mouthForm x mouthFunnel x mouthPucker):
 * - High mouthForm (I/E): widens corners, lifts into anime smile arc, flattens lower center into D/trapezoid grin.
 * - High mouthFunnel (O): pinches corners inward into a tall vertical oval aperture.
 * - High mouthPucker (U): tightens both width and height into a compact rounded oval.
 */
export function evalMouthCavityVertexInto(
  bx0: number,
  by0: number,
  u: number,
  v: number,
  boxCx: number,
  topY: number,
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number,
  mouthX: number,
  mouthShiftX: number,
  out: Float32Array
): void {
  const smileAmt = Math.max(0, mouthForm);
  const frownAmt = Math.max(0, -mouthForm);
  const openT = computeMouthOpenT(mouthOpen);

  const edgeBell = evalBezierPath1D(u, 1.0, 0.0, 0.0, 1.0);
  const centerBell = evalBezierPath1D(u, 0.0, 1.0, 1.0, 0.0);
  const ovalRound = Math.sin(clamp01(v) * Math.PI);

  const lowOpenWidthTaper = 0.60 + 0.40 * smoothstep01(0.04, 0.34, clamp01(mouthOpen));
  const baseScaleX = computeMouthBaseScaleX(mouthForm, mouthFunnel, mouthPucker) * lowOpenWidthTaper;
  const cornerPinchX = (mouthFunnel * 0.18 + mouthPucker * 0.16) * (1 - 0.45 * ovalRound);
  const trapezoidTaper = smileAmt * (0.08 * (1 - v) - 0.06 * v);
  const localScaleX = Math.max(
    0.30,
    baseScaleX * (1 - cornerPinchX * (1 - centerBell * 0.5)) + trapezoidTaper
  );

  const baseScaleY = computeMouthBaseScaleY(mouthOpen, mouthForm, mouthFunnel, mouthPucker);
  const partingMod = 1 - (1 - openT) * 0.52 * edgeBell;

  const upperW = (1 - v) * (1 - v);
  const lowerW = v * v;

  const upperArchDy =
    -mouthForm * 4.4 * edgeBell +
    frownAmt * 1.4 * edgeBell -
    mouthFunnel * 2.6 * centerBell +
    mouthFunnel * 1.6 * edgeBell -
    mouthPucker * 1.2 * centerBell +
    mouthPucker * 1.6 * edgeBell;

  const lowerJawDy =
    -smileAmt * 2.8 * centerBell * (0.45 + 0.55 * mouthOpen) -
    smileAmt * 2.2 * edgeBell +
    frownAmt * 1.8 * edgeBell +
    mouthFunnel * 3.0 * centerBell -
    mouthFunnel * 1.8 * edgeBell -
    mouthPucker * 1.6 * centerBell;

  out[0] = boxCx + (bx0 - boxCx) * localScaleX + mouthShiftX;
  out[1] =
    topY +
    (by0 - topY) * baseScaleY * partingMod +
    upperArchDy * upperW +
    lowerJawDy * lowerW -
    mouthX * (u - 0.5) * 4.8;
}

/**
 * Teeth alignment inside the 2D Bezier vowel aperture.
 */
export function evalMouthTeethVertexInto(
  bx0: number,
  by0: number,
  u: number,
  boxCx: number,
  topY: number,
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number,
  mouthX: number,
  mouthShiftX: number,
  out: Float32Array
): void {
  const lowOpenWidthTaper = 0.60 + 0.40 * smoothstep01(0.04, 0.34, clamp01(mouthOpen));
  const baseScaleX = computeMouthBaseScaleX(mouthForm, mouthFunnel, mouthPucker) * lowOpenWidthTaper;
  const smileAmt = Math.max(0, mouthForm);
  const edgeBell = evalBezierPath1D(u, 1.0, 0.0, 0.0, 1.0);
  const scaleX = Math.max(0.46, baseScaleX * 0.94 + smileAmt * 0.06);
  const scaleY = clampRange(0.42 + mouthOpen * 0.56 + smileAmt * 0.10 - mouthFunnel * 0.14, 0.32, 1.08);

  out[0] = boxCx + (bx0 - boxCx) * scaleX + mouthShiftX * 0.96;
  out[1] =
    topY +
    (by0 - topY) * scaleY -
    mouthForm * 1.8 * (0.4 + 0.6 * edgeBell) -
    mouthX * (u - 0.5) * 3.6;
}

/**
 * Tongue alignment inside the 2D Bezier vowel aperture.
 */
export function evalMouthTongueVertexInto(
  bx0: number,
  by0: number,
  u: number,
  boxCx: number,
  topY: number,
  mouthOpen: number,
  mouthForm: number,
  mouthFunnel: number,
  mouthPucker: number,
  mouthX: number,
  mouthShiftX: number,
  out: Float32Array
): void {
  const lowOpenWidthTaper = 0.60 + 0.40 * smoothstep01(0.04, 0.34, clamp01(mouthOpen));
  const baseScaleX = computeMouthBaseScaleX(mouthForm, mouthFunnel, mouthPucker) * lowOpenWidthTaper;
  const scaleX = Math.max(0.42, baseScaleX * 0.92);
  const scaleY = clampRange(0.28 + mouthOpen * 0.84 + mouthFunnel * 0.14 - mouthPucker * 0.16, 0.22, 1.18);

  out[0] = boxCx + (bx0 - boxCx) * scaleX + mouthShiftX * 0.96;
  out[1] =
    topY +
    (by0 - topY) * scaleY +
    mouthOpen * 2.8 +
    mouthPucker * 1.8 -
    mouthX * (u - 0.5) * 3.6;
}

/**
 * Compact pout deformation when mouth_pout is active (pucker > 0.72 && open < 0.48).
 */
export function evalMouthPoutVertexInto(
  bx0: number,
  by0: number,
  boxCx: number,
  boxCy: number,
  mouthOpen: number,
  mouthFunnel: number,
  mouthPucker: number,
  mouthShiftX: number,
  out: Float32Array
): void {
  const poutScaleX = clampRange(0.76 + mouthFunnel * 0.24 - mouthPucker * 0.20, 0.48, 1.05);
  const poutScaleY = clampRange(0.48 + mouthOpen * 0.62 + mouthFunnel * 0.14 - mouthPucker * 0.12, 0.36, 1.05);

  out[0] = boxCx + (bx0 - boxCx) * poutScaleX + mouthShiftX * 0.85;
  out[1] = boxCy + (by0 - boxCy) * poutScaleY;
}

/**
 * Resolves hip pivot Y for full-body rigs (when explicit hipPivot or LOWER_BODY parts exist)
 * vs legacy half-body rigs (preserving H * 0.88).
 */
export function resolveFullBodyHipY(
  canvasHeight: number,
  explicitHipPivotY: number | undefined,
  hasLowerBody: boolean,
  skirtBottomY: number | null
): number {
  if (explicitHipPivotY !== undefined && Number.isFinite(explicitHipPivotY)) {
    return explicitHipPivotY;
  }
  if (!hasLowerBody) {
    return canvasHeight * 0.88;
  }
  const fallbackHip = skirtBottomY !== null ? skirtBottomY * 0.92 : canvasHeight * 0.58;
  return Math.min(canvasHeight * 0.88, fallbackHip);
}

/**
 * Resolves stage floor Y for planted-feet LOWER_BODY kinematics.
 */
export function resolveFullBodyFloorY(
  canvasHeight: number,
  explicitFloorY: number | undefined,
  hipY: number,
  maxLowerBodyBottomY: number
): number {
  if (explicitFloorY !== undefined && Number.isFinite(explicitFloorY) && explicitFloorY > hipY + 1) {
    return explicitFloorY;
  }
  if (maxLowerBodyBottomY > hipY + 40) {
    return maxLowerBodyBottomY;
  }
  return Math.max(hipY + 1, canvasHeight * 0.98);
}

export interface FullBodyHipKinematics {
  hipShiftX: number;
  kneeSquatY: number;
  hipBaseRoll: number;
}

/**
 * Computes shared pelvis translation & hip roll applied consistently to both
 * upper body (`evalBodyPointInPlace`) and top of `PartRole.LOWER_BODY` for a 0.00px seam.
 */
export function computeFullBodyHipKinematics(
  bx: number,
  by: number,
  bzRad: number,
  breath: number,
  hasLowerBody: boolean
): FullBodyHipKinematics {
  const hipBaseRoll = bzRad * 0.52 * 0.32;
  if (!hasLowerBody) {
    return { hipShiftX: 0, kneeSquatY: 0, hipBaseRoll };
  }
  const hipShiftX = bx * 9.5 + bzRad * 24.0;
  const kneeSquatY = -by * 14.0 - (breath - 0.5) * 2.8 + Math.abs(bx) * 2.2;
  return { hipShiftX, kneeSquatY, hipBaseRoll };
}

/**
 * Planted-feet knee-flex deformation for PartRole.LOWER_BODY (`leg_*`, `shoe_*`):
 * - At legT = 0 (y <= hipY): matches exact live pelvis transform (hipBaseRoll + hipShiftX/kneeSquatY) -> 0.00px seam.
 * - At legT = 1 (y >= floorY): tapers displacement cleanly to (0, 0) -> shoes stay firmly planted on floorY.
 * - Mid-leg (sin(legT * PI)): natural outward/vertical knee-flex bow during squats/bounces.
 */
export function evalLowerBodyVertexInto(
  x: number,
  y: number,
  hipX: number,
  hipY: number,
  floorY: number,
  hipShiftX: number,
  kneeSquatY: number,
  hipBaseRoll: number,
  sideSign: number,
  out: Float32Array
): void {
  const span = Math.max(1, floorY - hipY);
  const legT = clamp01((y - hipY) / span);
  const hipWeight = 1 - smoothstep01(0, 1, legT);

  const roll = hipBaseRoll * hipWeight;
  let rx = x;
  let ry = y;
  if (Math.abs(roll) > 1e-6) {
    const dx = x - hipX;
    const dy = y - hipY;
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    rx = hipX + dx * c - dy * s;
    ry = hipY + dx * s + dy * c;
  }

  const kneeBell = Math.sin(legT * Math.PI);
  const sideDir = sideSign !== 0 ? sideSign : x >= hipX ? 1 : -1;
  const squatFlex = Math.max(0, kneeSquatY);
  const kneeOutX = sideDir * (squatFlex * 0.28 + Math.abs(hipShiftX) * 0.10) * kneeBell;
  const kneeFlexY = kneeSquatY * 0.14 * kneeBell;

  out[0] = rx + hipShiftX * hipWeight + kneeOutX;
  out[1] = ry + kneeSquatY * hipWeight + kneeFlexY;
}

/**
 * Elbow-articulated secondary forearm/wrist curve for PartRole.ARM_LIMB.
 * Vertices above the elbow (armT <= 0.42) receive zero elbow bend; vertices below
 * (armT > 0.42) bend smoothly and monotonically around the elbow line with breathing
 * follow-through and ribbon/cuff sway.
 */
export function evalArmForearmArticulationInto(
  x: number,
  y: number,
  armShX: number,
  armTopY: number,
  armH: number,
  armParam: number,
  breath: number,
  ribbonSway: number,
  isLeftArm: boolean,
  out: Float32Array
): void {
  const armT = clamp01((y - armTopY) / Math.max(1, armH));
  const cuffWeight = Math.pow(armT, 1.65);
  let lx = x + ribbonSway * 9.5 * cuffWeight;
  let ly = y;

  if (armT > 0.42) {
    const forearmU = (armT - 0.42) / 0.58;
    const elbowBendW = forearmU * forearmU * (3 - 2 * forearmU);
    const sideDir = isLeftArm ? -1 : 1;
    const forearmAngle =
      (armParam * 0.19 + (breath - 0.5) * 0.055) * sideDir - ribbonSway * 0.065;
    const theta = forearmAngle * elbowBendW;

    const elbowY = armTopY + armH * 0.42;
    const elbowX = armShX + (lx - armShX) * 0.35;
    const dx = lx - elbowX;
    const dy = ly - elbowY;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    lx = elbowX + dx * c - dy * s;
    ly = elbowY + dx * s + dy * c;
    // Gentle wrist breathing follow-through
    ly -= (breath - 0.5) * 2.4 * elbowBendW;
  }

  out[0] = lx;
  out[1] = ly;
}

/**
 * Matches head-mounted hairclips (`hairclip_*`, `ribbon_clip_*`) so they follow
 * head + bangs parallax cleanly instead of body/skirt ribbon sway.
 */
export function isHeadHairclipPartId(id: string): boolean {
  return (
    id === 'hairclip' ||
    id.startsWith('hairclip_') ||
    id === 'ribbon_clip' ||
    id.startsWith('ribbon_clip_')
  );
}
