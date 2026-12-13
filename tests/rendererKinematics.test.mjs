import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRigManifest } from '../src/characters/parseRig.ts';
import {
  computeFullBodyHipKinematics,
  computeMouthBlendState,
  computeMouthOpenT,
  computeMouthPoutBlend,
  evalArmForearmArticulationInto,
  evalLowerBodyVertexInto,
  evalMouthCavityVertexInto,
  evalMouthClosedVertexInto,
  isHeadHairclipPartId,
  resolveFullBodyFloorY,
  resolveFullBodyHipY,
} from '../src/engine/mouthAndLimbMath.ts';

const VOWELS = {
  REST: { open: 0.0, form: 0.25, funnel: 0.0, pucker: 0.0 },
  A: { open: 0.94, form: 0.28, funnel: 0.14, pucker: 0.0 },
  I: { open: 0.28, form: 1.0, funnel: 0.0, pucker: 0.0 },
  U: { open: 0.34, form: -0.68, funnel: 0.42, pucker: 0.96 },
  E: { open: 0.58, form: 0.72, funnel: 0.06, pucker: 0.0 },
  O: { open: 0.78, form: -0.48, funnel: 0.96, pucker: 0.42 },
};

const MOUTH_BOX = { x: 405, y: 293, w: 54, h: 37 };

function sampleMouthMetric(v) {
  const out = new Float32Array(2);
  const cx = MOUTH_BOX.x + MOUTH_BOX.w * 0.5;
  const topY = MOUTH_BOX.y + MOUTH_BOX.h * 0.24;

  // Left/right corners at v=0.35
  evalMouthCavityVertexInto(MOUTH_BOX.x, MOUTH_BOX.y + MOUTH_BOX.h * 0.35, 0, 0.35, cx, topY, v.open, v.form, v.funnel, v.pucker, 0, 0, out);
  const leftX = out[0];
  const leftY = out[1];
  evalMouthCavityVertexInto(MOUTH_BOX.x + MOUTH_BOX.w, MOUTH_BOX.y + MOUTH_BOX.h * 0.35, 1, 0.35, cx, topY, v.open, v.form, v.funnel, v.pucker, 0, 0, out);
  const rightX = out[0];

  // Top/bottom center at u=0.5
  evalMouthCavityVertexInto(cx, MOUTH_BOX.y, 0.5, 0, cx, topY, v.open, v.form, v.funnel, v.pucker, 0, 0, out);
  const topCenterY = out[1];
  evalMouthCavityVertexInto(cx, MOUTH_BOX.y + MOUTH_BOX.h, 0.5, 1, cx, topY, v.open, v.form, v.funnel, v.pucker, 0, 0, out);
  const botCenterY = out[1];

  return {
    width: rightX - leftX,
    height: botCenterY - topCenterY,
    cornerY: leftY,
    topCenterY,
    botCenterY,
  };
}

test('parseRigManifest parses optional hipPivot and floorY while staying backwards-compatible', () => {
  const baseRig = {
    schema: 2,
    modelName: 'FullBody Demo',
    version: '2.0.0',
    canvasWidth: 864,
    canvasHeight: 1728,
    headPivot: [432, 336],
    neckPivot: [432, 376],
    eyeLCenter: [480, 260],
    eyeRCenter: [384, 260],
    mouthCenter: [432, 312],
    parts: [
      {
        id: 'face_base',
        name: 'Face',
        group: 'face',
        zIndex: 10,
        pivot: [432, 336],
        meshCols: 4,
        meshRows: 4,
        src: 'parts/face_base.png',
        bounds: { x: 350, y: 200, w: 164, h: 160 },
      },
    ],
  };

  const legacy = parseRigManifest(baseRig, 'demo-legacy');
  assert.equal(legacy.hipPivot, undefined);
  assert.equal(legacy.floorY, undefined);

  const fullBody = parseRigManifest(
    { ...baseRig, hipPivot: [432, 920], floorY: 1694 },
    'demo-fullbody'
  );
  assert.deepEqual(fullBody.hipPivot, [432, 920]);
  assert.equal(fullBody.floorY, 1694);
  assert.notEqual(fullBody.contentHash, legacy.contentHash);
});

test('2D Bezier vowel mesh morpher transitions smoothly across REST/A/I/U/E/O with distinct shapes', () => {
  assert.equal(computeMouthOpenT(0.0), 0);
  assert.equal(computeMouthOpenT(0.02), 0);
  assert.ok(computeMouthOpenT(0.08) > 0.4 && computeMouthOpenT(0.08) < 0.6);
  assert.equal(computeMouthOpenT(0.14), 1);

  const mA = sampleMouthMetric(VOWELS.A);
  const mI = sampleMouthMetric(VOWELS.I);
  const mE = sampleMouthMetric(VOWELS.E);
  const mO = sampleMouthMetric(VOWELS.O);
  const mU = sampleMouthMetric(VOWELS.U);

  // I is wider than A and has lifted corners and narrower vertical gap
  assert.ok(mI.width > mA.width, `expected I width (${mI.width}) > A width (${mA.width})`);
  assert.ok(mI.height < mA.height, `expected I height (${mI.height}) < A height (${mA.height})`);
  assert.ok(mI.cornerY < mO.cornerY, `expected I corners (${mI.cornerY}) higher than O (${mO.cornerY})`);

  // E is medium-wide grin between I and A vertically
  assert.ok(mE.width > mA.width);
  assert.ok(mE.height > mI.height && mE.height < mA.height);

  // O pinches corners inward into a tall vertical oval
  assert.ok(mO.width < mA.width * 0.68, `expected O width (${mO.width}) significantly narrower than A (${mA.width})`);
  assert.ok(mO.height > mI.height * 1.8, `expected O height (${mO.height}) tall vertical oval`);

  // U is compact in both width and height
  assert.ok(mU.width < mA.width * 0.65);
  assert.ok(mU.height < mO.height * 0.65);

  // Continuity check: dense sweep along every pairwise transition has bounded step deltas
  const seq = [VOWELS.REST, VOWELS.A, VOWELS.I, VOWELS.E, VOWELS.O, VOWELS.U, VOWELS.REST];
  const out = new Float32Array(2);
  const cx = MOUTH_BOX.x + MOUTH_BOX.w * 0.5;
  const topY = MOUTH_BOX.y + MOUTH_BOX.h * 0.24;

  for (let s = 0; s < seq.length - 1; s++) {
    const a = seq[s];
    const b = seq[s + 1];
    let prevX = null;
    let prevY = null;
    const steps = 40;
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const open = a.open + (b.open - a.open) * t;
      const form = a.form + (b.form - a.form) * t;
      const funnel = a.funnel + (b.funnel - a.funnel) * t;
      const pucker = a.pucker + (b.pucker - a.pucker) * t;
      evalMouthCavityVertexInto(
        MOUTH_BOX.x + MOUTH_BOX.w * 0.85,
        MOUTH_BOX.y + MOUTH_BOX.h * 0.75,
        0.85,
        0.75,
        cx,
        topY,
        open,
        form,
        funnel,
        pucker,
        0,
        0,
        out
      );
      if (prevX !== null && prevY !== null) {
        const stepDist = Math.hypot(out[0] - prevX, out[1] - prevY);
        assert.ok(stepDist < 2.0, `discontinuous mouth jump (${stepDist.toFixed(3)}px) on segment ${s} step ${k}`);
      }
      prevX = out[0];
      prevY = out[1];
    }
  }

  // MOUTH_CLOSED parts gently at center as mouthOpen rises 0 -> 0.14
  const closedTop0 = new Float32Array(2);
  const closedTop1 = new Float32Array(2);
  evalMouthClosedVertexInto(cx, 301, 0.5, 0.0, cx, 0.0, 0.25, 0, 0, 0, 0, closedTop0);
  evalMouthClosedVertexInto(cx, 301, 0.5, 0.0, cx, 0.14, 0.25, 0, 0, 0, 0, closedTop1);
  assert.ok(closedTop1[1] < closedTop0[1], 'upper edge of MOUTH_CLOSED should lift gently as mouth parts');
});

test('zero double-outline pout overlap during A/I/E/O and A<->O transitions; clean pout only when pucker>0.72 && open<0.48', () => {
  for (const name of ['REST', 'A', 'I', 'E', 'O']) {
    const v = VOWELS[name];
    const st = computeMouthBlendState(v.open, v.form, v.funnel, v.pucker, true);
    assert.equal(st.poutBlend, 0, `${name} must have zero poutBlend`);
  }

  // Sweep A <-> O: poutBlend stays strictly 0 the entire transition
  for (let k = 0; k <= 20; k++) {
    const t = k / 20;
    const open = VOWELS.A.open + (VOWELS.O.open - VOWELS.A.open) * t;
    const pucker = VOWELS.A.pucker + (VOWELS.O.pucker - VOWELS.A.pucker) * t;
    assert.equal(computeMouthPoutBlend(open, pucker), 0);
  }

  // Teeth visibility: high on I/E, progressively hidden on O
  const stI = computeMouthBlendState(VOWELS.I.open, VOWELS.I.form, VOWELS.I.funnel, VOWELS.I.pucker, true);
  const stO = computeMouthBlendState(VOWELS.O.open, VOWELS.O.form, VOWELS.O.funnel, VOWELS.O.pucker, true);
  assert.ok(stI.teethAlpha > 0.95);
  assert.ok(stO.teethAlpha < 0.25);

  // Flustered pout preset (high pucker > 0.72, low open < 0.48) blends pout cleanly
  assert.equal(computeMouthPoutBlend(0.50, 0.95), 0);
  assert.equal(computeMouthPoutBlend(0.25, 0.72), 0);
  assert.ok(computeMouthPoutBlend(0.25, 0.90) > 0.95);
});

test('planted-feet LOWER_BODY has 0.00px hip seam at legT=0, exact floor lock at legT=1, and knee flex at mid-leg', () => {
  const H = 1728;
  const hipX = 432;
  const hipY = resolveFullBodyHipY(H, 920, true, 1020);
  const floorY = resolveFullBodyFloorY(H, 1694, hipY, 1694);
  assert.equal(hipY, 920);
  assert.equal(floorY, 1694);

  // Half-body rig without LOWER_BODY preserves H * 0.88 and zero hip shift
  assert.equal(resolveFullBodyHipY(1152, undefined, false, 980), 1152 * 0.88);
  const legacyKin = computeFullBodyHipKinematics(0.8, -0.6, 0.12, 0.7, false);
  assert.equal(legacyKin.hipShiftX, 0);
  assert.equal(legacyKin.kneeSquatY, 0);

  // Full-body pelvis kinematics under weight shift + squat + roll
  const bx = 0.7;
  const by = -0.8;
  const bzRad = 0.10;
  const breath = 0.6;
  const kin = computeFullBodyHipKinematics(bx, by, bzRad, breath, true);
  assert.ok(kin.hipShiftX > 0);
  assert.ok(kin.kneeSquatY > 0); // squat dips pelvis downward (+Y)

  // Upper body evalBodyPointInPlace at y = hipY (uw = 0): rotate around (hipX, hipY) by hipBaseRoll then add (hipShiftX, kneeSquatY)
  const testX = 468;
  const c = Math.cos(kin.hipBaseRoll);
  const s = Math.sin(kin.hipBaseRoll);
  const upperAtHipX = hipX + (testX - hipX) * c + kin.hipShiftX;
  const upperAtHipY = hipY + (testX - hipX) * s + kin.kneeSquatY;

  const lowerAtHip = new Float32Array(2);
  evalLowerBodyVertexInto(
    testX,
    hipY,
    hipX,
    hipY,
    floorY,
    kin.hipShiftX,
    kin.kneeSquatY,
    kin.hipBaseRoll,
    1,
    lowerAtHip
  );
  assert.ok(Math.abs(lowerAtHip[0] - upperAtHipX) < 1e-4, '0.00px hip seam X');
  assert.ok(Math.abs(lowerAtHip[1] - upperAtHipY) < 1e-4, '0.00px hip seam Y');

  // At floorY (legT = 1): shoes stay firmly planted with (0, 0) displacement
  const lowerAtFloor = new Float32Array(2);
  evalLowerBodyVertexInto(
    testX,
    floorY,
    hipX,
    hipY,
    floorY,
    kin.hipShiftX,
    kin.kneeSquatY,
    kin.hipBaseRoll,
    1,
    lowerAtFloor
  );
  assert.ok(Math.abs(lowerAtFloor[0] - testX) < 1e-4, 'floor X must remain planted');
  assert.ok(Math.abs(lowerAtFloor[1] - floorY) < 1e-4, 'floor Y must remain planted');

  // Mid-leg (legT = 0.5): left (+1) and right (-1) knees bow outward symmetrically under pure squat
  const pureSquat = computeFullBodyHipKinematics(0, -1.0, 0, 0.5, true);
  const midY = (hipY + floorY) * 0.5;
  const midL = new Float32Array(2);
  const midR = new Float32Array(2);
  evalLowerBodyVertexInto(hipX + 36, midY, hipX, hipY, floorY, 0, pureSquat.kneeSquatY, 0, 1, midL);
  evalLowerBodyVertexInto(hipX - 36, midY, hipX, hipY, floorY, 0, pureSquat.kneeSquatY, 0, -1, midR);
  assert.ok(midL[0] > hipX + 36, 'left knee should bow outward (+X) during squat');
  assert.ok(midR[0] < hipX - 36, 'right knee should bow outward (-X) during squat');
});

test('elbow forearm articulation is zero above armT=0.42 and strictly monotonic below elbow', () => {
  const armShX = 520;
  const armTopY = 440;
  const armH = 300;
  const out = new Float32Array(2);

  // Above elbow (armT <= 0.42) with ribbonSway=0: zero bend displacement
  for (const t of [0.0, 0.2, 0.42]) {
    const y = armTopY + armH * t;
    evalArmForearmArticulationInto(535, y, armShX, armTopY, armH, 0.85, 0.5, 0, true, out);
    assert.ok(Math.abs(out[0] - 535) < 1e-9, `expected zero bend X at armT=${t}`);
    assert.ok(Math.abs(out[1] - y) < 1e-9, `expected zero bend Y at armT=${t}`);
  }

  // Below elbow (armT > 0.42): bend magnitude increases strictly monotonically to wrist (armT = 1.0)
  let prevDisp = 0;
  for (const t of [0.5, 0.65, 0.8, 0.92, 1.0]) {
    const y = armTopY + armH * t;
    evalArmForearmArticulationInto(535, y, armShX, armTopY, armH, 0.85, 0.7, 0, true, out);
    const disp = Math.hypot(out[0] - 535, out[1] - y);
    assert.ok(disp > prevDisp, `expected monotonic forearm bend at armT=${t}: ${disp} > ${prevDisp}`);
    prevDisp = disp;
  }
});

test('isHeadHairclipPartId routes hairclip_* and ribbon_clip_* to head/bangs parallax, not body ribbons', () => {
  assert.equal(isHeadHairclipPartId('hairclip_top'), true);
  assert.equal(isHeadHairclipPartId('hairclip_bot'), true);
  assert.equal(isHeadHairclipPartId('ribbon_clip_top'), true);
  assert.equal(isHeadHairclipPartId('ribbon_clip_bot'), true);
  assert.equal(isHeadHairclipPartId('ribbon_R'), false);
  assert.equal(isHeadHairclipPartId('waist_ribbon'), false);
  assert.equal(isHeadHairclipPartId('skirt_ribbon_L'), false);
});
