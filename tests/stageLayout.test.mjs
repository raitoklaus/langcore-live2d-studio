import test from 'node:test';
import assert from 'node:assert/strict';
import { needsSafariBleed, stageHome } from '../src/stage/stageLayout.ts';

test('home framing leaves room above the face in portrait, landscape and tablet viewports', () => {
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [390, 844],
    [844, 390],
    [768, 1024],
    [1024, 768],
  ]) {
    const home = stageHome(width, height);
    const occupied = Math.min(1, width / height / 0.75) * home.zoom;
    assert.ok(occupied <= 0.89);
    const headRoom = ((1 - home.panY - occupied) * height) / 2;
    assert.ok(headRoom >= (width < 568 ? 108 : 56) - 1e-6);
    assert.ok(stageHome(width, height, 1).zoom <= 1.05);
  }
  assert.ok(stageHome(390, 844).zoom > stageHome(844, 390).zoom);
});

test('limit expanded scroll band to mobile Safari, including desktop-mode iPad', () => {
  const safari = 'AppleWebKit/605.1 Version/26.0 Mobile Safari/605.1';
  assert.ok(needsSafariBleed('iPhone ' + safari, 5));
  assert.ok(needsSafariBleed('Macintosh ' + safari, 5));
  assert.equal(needsSafariBleed('Macintosh ' + safari, 0), false);
  assert.equal(needsSafariBleed('iPhone AppleWebKit/605.1 Mobile', 5), false);
  assert.equal(needsSafariBleed('iPhone CriOS/125 ' + safari, 5), false);
  assert.equal(needsSafariBleed('Linux Android Chrome/125 Mobile Safari/537.36', 5), false);
});

test('four actors stay between the desktop panels and inside a portrait stage', () => {
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [1024, 768],
    [1440, 900],
    [1920, 1080],
  ]) {
    const { zoom, panX } = stageHome(w, h, 3);
    const left = ((1 + panX - zoom * 0.84) * w) / 2;
    const right = ((1 + panX + zoom * 0.84) * w) / 2;
    assert.ok(zoom >= 0.3 && zoom <= 0.88);
    assert.ok(left > (w >= 1024 ? 276 : 0) + 0.1 * w * zoom);
    assert.ok(right < w - (w >= 1024 ? 324 : 0) - 0.1 * w * zoom);
  }
});
