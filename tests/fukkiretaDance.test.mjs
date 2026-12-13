import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FukkiretaDanceEngine,
  applyFukkiretaToParams,
} from '../src/engine/fukkiretaDance.ts';
import { createDefaultParams } from '../src/types/live2d.ts';

test('FukkiretaDanceEngine produces symmetrical 1x sway, 2x U-bounce, Physics3 impulse, and 0.3s/0.4s smooth blend', () => {
  const engine = new FukkiretaDanceEngine();
  engine.setConfig({ enabled: true, bpm: 150, intensity: 1.0 });

  // After 0.15s should be mid blend-in (~0.5)
  let midFrame;
  for (let i = 0; i < 9; i++) midFrame = engine.step(1 / 60);
  assert.ok(midFrame.blend > 0.35 && midFrame.blend < 0.65, `expected mid blend-in, got ${midFrame.blend}`);

  // Run 2 full cycles at 150 BPM (1 cycle = 0.8s)
  let minZ = 0, maxZ = 0, minBodyY = 0, maxBodyY = 0, maxImpX = 0, maxImpY = 0;
  for (let i = 0; i < 120; i++) {
    const f = engine.step(1 / 60);
    minZ = Math.min(minZ, f.angleZ);
    maxZ = Math.max(maxZ, f.angleZ);
    minBodyY = Math.min(minBodyY, f.bodyAngleY);
    maxBodyY = Math.max(maxBodyY, f.bodyAngleY);
    maxImpX = Math.max(maxImpX, Math.abs(f.impulseX));
    maxImpY = Math.max(maxImpY, Math.abs(f.impulseY));
  }

  // Symmetrical ±18..22° Head Roll Z and clear U-bounce
  assert.ok(maxZ >= 18 && maxZ <= 22, `maxZ=${maxZ}`);
  assert.ok(minZ <= -18 && minZ >= -22, `minZ=${minZ}`);
  assert.ok(Math.abs(maxZ + minZ) < 1.0, `sway should be symmetric: min=${minZ}, max=${maxZ}`);
  assert.ok(maxBodyY >= 5.5 && minBodyY <= -5.5, `U-bounce range: [${minBodyY}, ${maxBodyY}]`);
  assert.ok(maxImpX > 0.6 && maxImpY > 0.4, `expected Physics3 impulses: X=${maxImpX}, Y=${maxImpY}`);

  // Disable -> should blend smoothly over ~0.4s back to 0
  engine.setConfig({ enabled: false });
  let after200ms;
  for (let i = 0; i < 12; i++) after200ms = engine.step(1 / 60);
  assert.ok(after200ms.blend > 0.25 && after200ms.blend < 0.75, `expected mid blend-out, got ${after200ms.blend}`);

  let settled;
  for (let i = 0; i < 20; i++) settled = engine.step(1 / 60);
  assert.equal(settled.active, false);
  assert.equal(settled.blend, 0);
  assert.equal(settled.angleZ, 0);
});

test('applyFukkiretaToParams respects active audio lip-sync mouth override', () => {
  const engine = new FukkiretaDanceEngine();
  engine.setConfig({ enabled: true, bpm: 150, intensity: 1.0 });
  let frame;
  for (let i = 0; i < 25; i++) frame = engine.step(1 / 60);

  const pNoAudio = createDefaultParams();
  applyFukkiretaToParams(pNoAudio, frame, false);
  assert.ok(pNoAudio.ParamMouthOpenY > 0.35, 'should open cheerful smile mouth when no audio override');
  assert.ok(pNoAudio.ParamEyeLSmile > 0.7, 'should blend happy eye smile');

  const pWithAudio = createDefaultParams();
  pWithAudio.ParamMouthOpenY = 0.12;
  applyFukkiretaToParams(pWithAudio, frame, true);
  assert.equal(pWithAudio.ParamMouthOpenY, 0.12, 'audio lip-sync should keep control of mouth open');
  assert.ok(pWithAudio.ParamEyeLSmile > 0.7, 'eyes should still smile happily');
});
