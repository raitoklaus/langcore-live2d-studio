import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WebcamFaceTracker,
  mapWebcamHeadAngles,
  matrixToEulerDeg,
} from '../src/engine/faceTracker.ts';
import { IPhoneVtsTracker } from '../src/engine/iphoneTracker.ts';
import { createDefaultTrackingConfig } from '../src/types/live2d.ts';

/**
 * Build a 4x4 column-major rotation + translation matrix R = Rz(roll) * Ry(yaw) * Rx(pitch),
 * matching MediaPipe FaceLandmarker's OpenGL right-handed column-major layout
 * (+X image-right, +Y image-up, +Z toward camera).
 */
function buildColumnMajorTransform(yawDeg, pitchDeg, rollDeg, tx = 0, ty = 0, tz = -40) {
  const rad = Math.PI / 180;
  const x = pitchDeg * rad;
  const y = yawDeg * rad;
  const z = rollDeg * rad;
  const cx = Math.cos(x);
  const sx = Math.sin(x);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  const cz = Math.cos(z);
  const sz = Math.sin(z);

  const r00 = cz * cy;
  const r01 = cz * sy * sx - sz * cx;
  const r02 = cz * sy * cx + sz * sx;
  const r10 = sz * cy;
  const r11 = sz * sy * sx + cz * cx;
  const r12 = sz * sy * cx - cz * sx;
  const r20 = -sy;
  const r21 = cy * sx;
  const r22 = cy * cx;

  // Column-major: col 0, col 1, col 2, col 3
  return new Float32Array([
    r00, r10, r20, 0,
    r01, r11, r21, 0,
    r02, r12, r22, 0,
    tx, ty, tz, 1,
  ]);
}

test('matrixToEulerDeg extracts ZYX Euler angles from MediaPipe column-major 4x4 matrices', () => {
  const m = buildColumnMajorTransform(-22, -15, 18, -1.5, 2.0, -45.0);
  const euler = matrixToEulerDeg(m);
  assert.ok(Math.abs(euler.yaw - -22) < 1e-4, `expected yaw -22, got ${euler.yaw}`);
  assert.ok(Math.abs(euler.pitch - -15) < 1e-4, `expected pitch -15, got ${euler.pitch}`);
  assert.ok(Math.abs(euler.roll - 18) < 1e-4, `expected roll 18, got ${euler.roll}`);

  // Singular gimbal-lock branches (yaw = +90 deg and -90 deg)
  for (const gimbalYaw of [90, -90]) {
    const singular = buildColumnMajorTransform(gimbalYaw, -25, 0);
    const sEuler = matrixToEulerDeg(singular);
    assert.ok(
      Math.abs(sEuler.yaw - gimbalYaw) < 1e-4,
      `expected singular yaw ${gimbalYaw}, got ${sEuler.yaw}`
    );
    assert.ok(
      Math.abs(sEuler.pitch - -25) < 1e-4,
      `expected singular pitch -25 at yaw=${gimbalYaw}, got ${sEuler.pitch}`
    );
    assert.equal(sEuler.roll, 0);
  }
});

test('mapWebcamHeadAngles keeps pitch up->up and aligns yaw/roll mirror parity', () => {
  const zeroCal = { yaw: 0, pitch: 0, roll: 0 };

  // In an unflipped webcam (+X image-right, +Y image-up, +Z toward camera):
  // - User looking UP (chin raised): nose tilts toward +Y => Rx(-15) => rawPitch = -15
  const lookUp = matrixToEulerDeg(buildColumnMajorTransform(0, -15, 0));
  // - User turning head toward SCREEN RIGHT: nose turns toward image-left (-X) => Ry(-20) => rawYaw = -20
  const turnRight = matrixToEulerDeg(buildColumnMajorTransform(-20, 0, 0));
  // - User tilting head toward SCREEN RIGHT (right shoulder): top tilts image-left (CCW) => Rz(+20) => rawRoll = +20
  const tiltRight = matrixToEulerDeg(buildColumnMajorTransform(0, 0, 20));

  // Mirror ON (mirror view: screen-right user motion -> screen-right avatar motion)
  const upMirror = mapWebcamHeadAngles(lookUp, zeroCal, 1, true);
  assert.ok(upMirror.pitchDeg > 15, `expected ParamAngleY > 0 when looking up (mirror=true), got ${upMirror.pitchDeg}`);

  const rightMirror = mapWebcamHeadAngles(turnRight, zeroCal, 1, true);
  assert.ok(rightMirror.yawDeg > 20, `expected ParamAngleX > 0 when turning screen-right (mirror=true), got ${rightMirror.yawDeg}`);

  const tiltMirror = mapWebcamHeadAngles(tiltRight, zeroCal, 1, true);
  assert.ok(tiltMirror.rollDeg > 18, `expected ParamAngleZ > 0 when tilting screen-right (mirror=true), got ${tiltMirror.rollDeg}`);

  // Mirror OFF (anatomical/stage view: looking up stays up; yaw & roll flip to avatar's own right = screen left)
  const upDirect = mapWebcamHeadAngles(lookUp, zeroCal, 1, false);
  assert.ok(upDirect.pitchDeg > 15, `expected ParamAngleY > 0 when looking up (mirror=false), got ${upDirect.pitchDeg}`);

  const rightDirect = mapWebcamHeadAngles(turnRight, zeroCal, 1, false);
  assert.ok(rightDirect.yawDeg < -20, `expected ParamAngleX < 0 when turning screen-right (mirror=false), got ${rightDirect.yawDeg}`);

  const tiltDirect = mapWebcamHeadAngles(tiltRight, zeroCal, 1, false);
  assert.ok(tiltDirect.rollDeg < -18, `expected ParamAngleZ < 0 when tilting screen-right (mirror=false), got ${tiltDirect.rollDeg}`);

  // Non-zero calibration stays centered at 0 across mirror toggles and preserves relative deltas
  const neutralPose = matrixToEulerDeg(buildColumnMajorTransform(-4, 6.7, 3));
  for (const mirror of [true, false]) {
    const atNeutral = mapWebcamHeadAngles(neutralPose, neutralPose, 1.15, mirror);
    assert.ok(Math.abs(atNeutral.yawDeg) < 1e-6);
    assert.ok(Math.abs(atNeutral.pitchDeg) < 1e-6);
    assert.ok(Math.abs(atNeutral.rollDeg) < 1e-6);

    const lookedUpFromNeutral = mapWebcamHeadAngles(
      matrixToEulerDeg(buildColumnMajorTransform(-4, -8.3, 3)),
      neutralPose,
      1,
      mirror
    );
    assert.ok(
      lookedUpFromNeutral.pitchDeg > 18,
      `expected calibrated look-up > 0 (mirror=${mirror}), got ${lookedUpFromNeutral.pitchDeg}`
    );
  }
});

test('WebcamFaceTracker.step aligns head X/Y/Z, eye blink, eye gaze, and mouth X across mirror modes', () => {
  function runFrame(mirror) {
    const tracker = new WebcamFaceTracker();
    // User facing screen: turns head screen-right (Ry -20), looks up (Rx -15),
    // tilts head toward right shoulder (Rz +15), winks right eye, glances right, shifts mouth right.
    const matrixData = buildColumnMajorTransform(-20, -15, 15);
    const categories = [
      { categoryName: 'eyeBlinkRight', score: 0.9 },
      { categoryName: 'eyeBlinkLeft', score: 0.0 },
      { categoryName: 'eyeLookOutRight', score: 0.6 },
      { categoryName: 'eyeLookInLeft', score: 0.6 },
      { categoryName: 'mouthRight', score: 0.7 },
      { categoryName: 'mouthLeft', score: 0.0 },
      { categoryName: 'browOuterUpRight', score: 0.8 },
      { categoryName: 'browOuterUpLeft', score: 0.0 },
    ];
    tracker.running = true;
    tracker.video = { readyState: 4, currentTime: 1.0 };
    tracker.landmarker = {
      detectForVideo: () => ({
        faceLandmarks: [[{ x: 0.5, y: 0.5, z: 0 }]],
        faceBlendshapes: [{ categories }],
        facialTransformationMatrixes: [{ rows: 4, columns: 4, data: matrixData }],
      }),
    };

    const cfg = createDefaultTrackingConfig({
      mode: 'webcam',
      mirror,
      headSensitivity: 1,
      eyeSensitivity: 1,
      mouthSensitivity: 1,
    });
    return tracker.step(cfg);
  }

  const mirrored = runFrame(true);
  assert.ok(mirrored.params, 'expected tracked params');
  assert.ok(mirrored.params.ParamAngleX > 0, `mirror=true yaw should turn screen-right, got ${mirrored.params.ParamAngleX}`);
  assert.ok(mirrored.params.ParamAngleY > 0, `mirror=true pitch should look up, got ${mirrored.params.ParamAngleY}`);
  assert.ok(mirrored.params.ParamAngleZ > 0, `mirror=true roll should tilt screen-right, got ${mirrored.params.ParamAngleZ}`);
  assert.ok(mirrored.params.ParamBodyAngleX > 0);
  assert.ok(mirrored.params.ParamBodyAngleY > 0);
  assert.ok(mirrored.params.ParamBodyAngleZ > 0);
  assert.ok(mirrored.params.ParamEyeLOpen < 0.2 && mirrored.params.ParamEyeROpen > 0.9, 'mirror=true right wink closes screen-right eye (EyeL)');
  assert.ok(mirrored.params.ParamEyeBallX > 0.5, `mirror=true right gaze should look screen-right, got ${mirrored.params.ParamEyeBallX}`);
  assert.ok(mirrored.params.ParamMouthX > 0.5, `mirror=true right mouth should shift screen-right, got ${mirrored.params.ParamMouthX}`);
  assert.ok(mirrored.params.ParamBrowLY > mirrored.params.ParamBrowRY, 'mirror=true right brow raises screen-right brow (BrowL)');

  const direct = runFrame(false);
  assert.ok(direct.params, 'expected tracked params');
  assert.ok(direct.params.ParamAngleX < 0, `mirror=false yaw should turn screen-left, got ${direct.params.ParamAngleX}`);
  assert.ok(direct.params.ParamAngleY > 0, `mirror=false pitch should still look up, got ${direct.params.ParamAngleY}`);
  assert.ok(direct.params.ParamAngleZ < 0, `mirror=false roll should tilt screen-left, got ${direct.params.ParamAngleZ}`);
  assert.ok(direct.params.ParamEyeROpen < 0.2 && direct.params.ParamEyeLOpen > 0.9, 'mirror=false right wink closes avatar right eye (EyeR)');
  assert.ok(direct.params.ParamEyeBallX < -0.5, `mirror=false right gaze should look screen-left, got ${direct.params.ParamEyeBallX}`);
  assert.ok(direct.params.ParamMouthX < -0.5, `mirror=false right mouth should shift screen-left, got ${direct.params.ParamMouthX}`);
  assert.ok(direct.params.ParamBrowRY > direct.params.ParamBrowLY, 'mirror=false right brow raises avatar right brow (BrowR)');
});

test('WebcamFaceTracker.calibrateNeutral keeps neutral centered across mirror toggle', () => {
  const tracker = new WebcamFaceTracker();
  const neutralMatrix = buildColumnMajorTransform(-5, 7, 4);
  let frameTime = 1.0;
  let activeMatrix = neutralMatrix;
  tracker.running = true;
  tracker.video = {
    readyState: 4,
    get currentTime() {
      return frameTime;
    },
  };
  tracker.landmarker = {
    detectForVideo: () => ({
      faceLandmarks: [[{ x: 0.5, y: 0.5, z: 0 }]],
      faceBlendshapes: [{ categories: [] }],
      facialTransformationMatrixes: [{ rows: 4, columns: 4, data: activeMatrix }],
    }),
  };

  const mirrorOn = createDefaultTrackingConfig({ mode: 'webcam', mirror: true, headSensitivity: 1 });
  const mirrorOff = createDefaultTrackingConfig({ mode: 'webcam', mirror: false, headSensitivity: 1 });

  tracker.step(mirrorOn);
  tracker.calibrateNeutral();
  tracker.filters.clear();

  frameTime = 2.0;
  const zeroMirror = tracker.step(mirrorOn);
  assert.ok(Math.abs(zeroMirror.telemetry.headYaw) < 1e-6);
  assert.ok(Math.abs(zeroMirror.telemetry.headPitch) < 1e-6);
  assert.ok(Math.abs(zeroMirror.telemetry.headRoll) < 1e-6);
  assert.ok(Math.abs(zeroMirror.params.ParamAngleX) < 1e-6);
  assert.ok(Math.abs(zeroMirror.params.ParamAngleY) < 1e-6);
  assert.ok(Math.abs(zeroMirror.params.ParamAngleZ) < 1e-6);

  frameTime = 3.0;
  const zeroDirect = tracker.step(mirrorOff);
  assert.ok(Math.abs(zeroDirect.telemetry.headYaw) < 1e-6);
  assert.ok(Math.abs(zeroDirect.telemetry.headPitch) < 1e-6);
  assert.ok(Math.abs(zeroDirect.telemetry.headRoll) < 1e-6);
  assert.ok(Math.abs(zeroDirect.params.ParamAngleX) < 1e-6);
  assert.ok(Math.abs(zeroDirect.params.ParamAngleY) < 1e-6);
  assert.ok(Math.abs(zeroDirect.params.ParamAngleZ) < 1e-6);

  // Looking up relative to calibrated posture stays positive regardless of mirror
  activeMatrix = buildColumnMajorTransform(-5, -8, 4);
  frameTime = 4.0;
  const upMirror = tracker.step(mirrorOn);
  assert.ok(upMirror.telemetry.headPitch > 15, `expected calibrated pitch up > 0, got ${upMirror.telemetry.headPitch}`);
  assert.ok(upMirror.params.ParamAngleY > 0, `expected smoothed calibrated ParamAngleY > 0, got ${upMirror.params.ParamAngleY}`);
});

test('IPhoneVtsTracker.step aligns gaze and mouth lateral direction with head mirror mode', () => {
  function runIphoneFrame(mirror) {
    const tracker = new IPhoneVtsTracker();
    tracker.status = { ...tracker.getStatus(), connected: true, receiving: true };
    tracker.lastPacketMs = performance.now();
    // VTS iOS convention: user turning/tilting right sends negative Rotation.x / Rotation.z;
    // looking up sends positive Rotation.y; ARKit anatomical-right gaze/mouth blendshapes are positive.
    tracker.latestPacket = {
      timestamp: Date.now(),
      hotkey: -1,
      faceFound: true,
      rotation: { x: -20, y: 15, z: -15 },
      position: { x: -2, y: 0, z: 0 },
      eyeLeft: { x: 0, y: 0, z: 0 },
      eyeRight: { x: 0, y: 0, z: 0 },
      blendShapes: {
        eyeBlinkRight: 0.9,
        eyeBlinkLeft: 0.0,
        eyeLookOutRight: 0.6,
        eyeLookInLeft: 0.6,
        mouthRight: 0.7,
        mouthLeft: 0.0,
      },
      pps: 60,
    };
    const cfg = createDefaultTrackingConfig({
      mode: 'webcam',
      mirror,
      headSensitivity: 1,
      eyeSensitivity: 1,
      mouthSensitivity: 1,
    });
    return tracker.step(cfg);
  }

  const mirrored = runIphoneFrame(true);
  assert.ok(mirrored.params);
  assert.ok(mirrored.params.ParamAngleX > 0);
  assert.ok(mirrored.params.ParamAngleY > 0);
  assert.ok(mirrored.params.ParamAngleZ > 0);
  assert.ok(mirrored.params.ParamEyeLOpen < 0.2 && mirrored.params.ParamEyeROpen > 0.9);
  assert.ok(mirrored.params.ParamEyeBallX > 0.5, `mirror=true iPhone gaze should look screen-right, got ${mirrored.params.ParamEyeBallX}`);
  assert.ok(mirrored.params.ParamMouthX > 0.5, `mirror=true iPhone mouth should shift screen-right, got ${mirrored.params.ParamMouthX}`);

  const direct = runIphoneFrame(false);
  assert.ok(direct.params);
  assert.ok(direct.params.ParamAngleX < 0);
  assert.ok(direct.params.ParamAngleY > 0);
  assert.ok(direct.params.ParamAngleZ < 0);
  assert.ok(direct.params.ParamEyeROpen < 0.2 && direct.params.ParamEyeLOpen > 0.9);
  assert.ok(direct.params.ParamEyeBallX < -0.5, `mirror=false iPhone gaze should look screen-left, got ${direct.params.ParamEyeBallX}`);
  assert.ok(direct.params.ParamMouthX < -0.5, `mirror=false iPhone mouth should shift screen-left, got ${direct.params.ParamMouthX}`);
});
