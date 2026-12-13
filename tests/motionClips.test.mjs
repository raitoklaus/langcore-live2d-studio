import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTION_CLIPS, MotionClipRunner } from '../src/engine/motionClips.ts';

test('All 4 Project SEKAI motion clips run smoothly over 1.2-2.0s, fire cues, and settle cleanly to 0', () => {
  for (const clip of MOTION_CLIPS) {
    assert.ok(clip.duration >= 1.2 && clip.duration <= 2.0, `${clip.id} duration ${clip.duration}s out of 1.2-2.0s`);
    const runner = new MotionClipRunner();
    assert.equal(runner.play(clip.id), true);

    let peakMag = 0;
    let totalEvents = 0;
    let totalImpulse = 0;
    const dt = 1 / 60;
    let lastOut = null;

    for (let f = 0; f < 160; f++) {
      const out = runner.step(dt);
      lastOut = out;
      for (const v of Object.values(out.offsets)) {
        if (typeof v === 'number') peakMag = Math.max(peakMag, Math.abs(v));
      }
      totalEvents += out.triggeredEvents.length;
      totalImpulse += Math.abs(out.impulseX) + Math.abs(out.impulseY);
      if (!out.active) break;
    }

    assert.ok(peakMag >= 5, `${clip.id} should produce clear visible motion (peak=${peakMag})`);
    assert.equal(totalEvents, clip.events.length, `${clip.id} should fire all timed events`);
    assert.ok(totalImpulse > 0, `${clip.id} should trigger Physics3 impulse`);
    assert.equal(lastOut.active, false, `${clip.id} should finish cleanly`);
    assert.deepEqual(lastOut.offsets, {}, `${clip.id} should return to zero offsets`);
  }
});

test('Cheer Bounce triggers hype expression, cheer pose at bounce peak, and strong Physics3 bounce', () => {
  const runner = new MotionClipRunner();
  runner.play('cheer_bounce');
  const seenExpressions = [];
  const seenPoses = [];
  let maxBodyUp = 0;
  let minBodyDip = 0;

  for (let i = 0; i < 120; i++) {
    const out = runner.step(1 / 60);
    for (const ev of out.triggeredEvents) {
      if (ev.expressionId) seenExpressions.push(ev.expressionId);
      if (ev.poseId) seenPoses.push(ev.poseId);
    }
    const by = out.offsets.ParamBodyAngleY ?? 0;
    if (by > maxBodyUp) maxBodyUp = by;
    if (by < minBodyDip) minBodyDip = by;
    if (!out.active) break;
  }

  assert.deepEqual(seenExpressions, ['hype']);
  assert.deepEqual(seenPoses, ['cheer']);
  assert.ok(minBodyDip <= -5, `expected anticipation dip, got ${minBodyDip}`);
  assert.ok(maxBodyUp >= 8, `expected energetic bounce peak, got ${maxBodyUp}`);
});
