import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCREEN_METRIC_HEIGHT,
  SCREEN_METRIC_WIDTH,
  analyzeScreenFrame,
  computeBrightness,
  computeDHash,
  computeGridActivity,
  computeLuma,
  computeMotion,
  hammingDistance,
} from '../src/engine/screenActivity.ts';

function fill(width, height, value) {
  return new Float32Array(width * height).fill(value);
}

function withBlock(width, height, x0, x1, y0, y1, value) {
  const out = new Float32Array(width * height);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) out[y * width + x] = value;
  }
  return out;
}

test('computeLuma converts RGBA to relative luma and reuses the provided buffer', () => {
  const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
  const out = new Float32Array(3);
  const luma = computeLuma(rgba, 3, 1, out);
  assert.equal(luma, out, 'must reuse the caller buffer');
  assert.ok(Math.abs(luma[0] - 0.299) < 1e-6);
  assert.ok(Math.abs(luma[1] - 0.587) < 1e-6);
  assert.ok(Math.abs(luma[2] - 0.114) < 1e-6);
});

test('computeMotion is zero on identical frames, ignores tiny noise, and grows with real change', () => {
  const a = fill(12, 9, 0.3);
  const b = new Float32Array(a.length).fill(0.3);
  assert.equal(computeMotion(a, b), 0);

  const noisy = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) noisy[i] = 0.3 + (i % 2 === 0 ? 0.004 : -0.004);
  assert.equal(computeMotion(a, noisy, 0.01), 0, 'sub-threshold noise must read as still');

  const changed = withBlock(12, 9, 0, 6, 0, 9, 0.9);
  assert.ok(computeMotion(a, changed) > 0.2);
});

test('computeBrightness reports the mean luma', () => {
  assert.equal(computeBrightness(fill(4, 4, 0.5)), 0.5);
  assert.equal(computeBrightness(new Float32Array(0)), 0);
});

test('computeGridActivity points towards the side of the frame that changed', () => {
  const width = SCREEN_METRIC_WIDTH;
  const height = SCREEN_METRIC_HEIGHT;
  const previous = fill(width, height, 0.1);

  const leftChange = withBlock(width, height, 0, Math.floor(width / 2), 0, height, 0.9);
  const left = computeGridActivity(previous, leftChange, width, height);
  assert.ok(left.x < -0.25, `expected left attention, got ${left.x}`);
  assert.ok(left.energy > 0.3);

  const rightChange = withBlock(width, height, Math.ceil(width / 2), width, 0, height, 0.9);
  const right = computeGridActivity(previous, rightChange, width, height);
  assert.ok(right.x > 0.25, `expected right attention, got ${right.x}`);

  const bottomChange = withBlock(
    width,
    height,
    0,
    width,
    Math.ceil(height / 2),
    height,
    0.9
  );
  const bottom = computeGridActivity(previous, bottomChange, width, height);
  assert.ok(bottom.y < -0.25, `expected downward attention, got ${bottom.y}`);

  assert.deepEqual(computeGridActivity(null, leftChange, width, height), { x: 0, y: 0, energy: 0 });
});

test('computeDHash is stable for identical frames and separates structural changes', () => {
  const width = 16;
  const height = 16;
  const a = withBlock(width, height, 0, 8, 0, 16, 0.9);
  const b = new Float32Array(a);
  const c = withBlock(width, height, 8, 16, 0, 16, 0.9);

  const hashA = computeDHash(a, width, height);
  const hashB = computeDHash(b, width, height);
  const hashC = computeDHash(c, width, height);

  assert.equal(hammingDistance(hashA, hashB), 0);
  assert.ok(hammingDistance(hashA, hashC) > 0, 'a left/right flip must change the hash');
  assert.equal(hammingDistance(hashA, hashA), 0);
});

test('analyzeScreenFrame flags a perceptual change only after the first frame', () => {
  const width = 16;
  const height = 16;
  const dark = fill(width, height, 0.05);
  const bright = withBlock(width, height, 8, 16, 0, 16, 0.95);

  const first = analyzeScreenFrame({
    luma: dark,
    previousLuma: null,
    previousHash: null,
    width,
    height,
  });
  assert.equal(first.changed, false);
  assert.equal(first.motion, 0);

  const second = analyzeScreenFrame({
    luma: bright,
    previousLuma: dark,
    previousHash: first.hash,
    width,
    height,
  });
  assert.ok(second.motion > 0);
  assert.equal(second.changed, true);
  assert.ok(second.hamming >= 6);
  assert.ok(second.brightness > first.brightness);
});
