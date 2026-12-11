import test from 'node:test';
import assert from 'node:assert/strict';
import { BeatSyncProcessor, computeBassEnergy40To150Hz } from '../src/engine/beatSync.ts';

test('computeBassEnergy40To150Hz isolates 40-150Hz bass bins and ignores high-frequency bins', () => {
  const sampleRate = 48000;
  const fftSize = 2048; // 23.4375 Hz per bin -> bins 1..7 cover ~23..164 Hz (40..150 Hz = bins 1..7)
  const highOnly = new Uint8Array(fftSize / 2);
  // Put energy only around ~2000 Hz (bin ~85)
  for (let i = 70; i <= 110; i++) highOnly[i] = 255;
  assert.equal(computeBassEnergy40To150Hz(highOnly, sampleRate, fftSize), 0);

  const bassOnly = new Uint8Array(fftSize / 2);
  // Fill 40-150 Hz bins (bins 2..6)
  for (let i = 2; i <= 6; i++) bassOnly[i] = 200;
  const energy = computeBassEnergy40To150Hz(bassOnly, sampleRate, fftSize);
  assert.ok(energy > 0.5 && energy <= 1.0, `Expected strong bass energy, got ${energy}`);
});

test('BeatSyncProcessor locks onto 120 BPM kicks, alternates sway, fires Physics3 impulses, and decays cleanly to 0', () => {
  const proc = new BeatSyncProcessor();
  const cfg = { sensitivity: 1.0, intensity: 1.0 };
  const dt = 1 / 60;

  let minAngleY = 0;
  let maxImpY = 0;
  let sawPosSway = false;
  let sawNegSway = false;
  let lastBpm = 0;

  // Simulate 3.0 seconds of 120 BPM kicks (beat every 30 frames = 500ms)
  for (let f = 0; f < 180; f++) {
    const phase = f % 30;
    // Crisp kick transient at phase 1..3 over quiet 0.08 floor
    const bass = phase === 1 ? 0.88 : phase === 2 ? 0.62 : phase === 3 ? 0.32 : 0.08;
    const out = proc.step(dt, bass, true, cfg);
    if (out.angleY < minAngleY) minAngleY = out.angleY;
    if (out.impulseY > maxImpY) maxImpY = out.impulseY;
    if (out.angleZ > 1.5) sawPosSway = true;
    if (out.angleZ < -1.5) sawNegSway = true;
    if (out.bpm > 0) lastBpm = out.bpm;
  }

  assert.ok(minAngleY < -2.5, `Expected noticeable head nod dip, got minAngleY=${minAngleY}`);
  assert.ok(maxImpY > 0.3, `Expected Physics3 bass impulse, got maxImpY=${maxImpY}`);
  assert.ok(sawPosSway && sawNegSway, 'Expected alternating left/right head sway across beats');
  assert.ok(lastBpm >= 105 && lastBpm <= 135, `Expected BPM near 120, got ${lastBpm}`);

  // Stop capture and run 2.5s of decay: all offsets must smoothly settle back to exact 0
  let finalFrame = proc.step(dt, 0, false, cfg);
  for (let f = 0; f < 150; f++) {
    finalFrame = proc.step(dt, 0, false, cfg);
  }
  assert.equal(finalFrame.angleY, 0);
  assert.equal(finalFrame.angleZ, 0);
  assert.equal(finalFrame.bodyAngleZ, 0);
  assert.equal(finalFrame.impulseX, 0);
  assert.equal(finalFrame.impulseY, 0);
  assert.equal(finalFrame.pulse, 0);
  assert.equal(finalFrame.hasMotion, false);
});
