import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCREEN_DIRECTOR_CONFIG,
  commitScreenLook,
  createScreenDirectorState,
  evaluateScreenLook,
  noteScreenLookFailure,
  noteScreenLookSuccess,
  noteScreenMetrics,
  shouldDisableAfterFailures,
} from '../src/engine/screenDirector.ts';
import { computeDHash } from '../src/engine/screenActivity.ts';

function metrics(patch = {}) {
  return {
    motion: 0,
    brightness: 0.5,
    attentionX: 0,
    attentionY: 0,
    hash: { a: 0xaaaaaaaa, b: 0x55555555 },
    hamming: 0,
    changed: false,
    ...patch,
  };
}

test('screen director state seeds sane defaults and tracks day stamps', () => {
  const now = new Date('2026-12-16T10:00:00').getTime();
  const state = createScreenDirectorState({}, now);
  assert.equal(state.lastLookAt, 0);
  assert.equal(state.motionSlowEma, 0);
  assert.equal(state.failures, 0);
  assert.equal(state.currentIntervalMs, DEFAULT_SCREEN_DIRECTOR_CONFIG.minIntervalMs);
  assert.equal(state.dayStamp, '2026-12-16');
});

test('noteScreenMetrics smooths motion and refreshes the idle clock only on real motion', () => {
  const state = createScreenDirectorState({}, 0);
  noteScreenMetrics(state, metrics({ motion: 0.5 }), 1000);
  assert.ok(state.motionSlowEma > 0 && state.motionSlowEma < 0.5);
  assert.equal(state.lastMotionAt, 1000);

  state.lastMotionAt = 0;
  noteScreenMetrics(state, metrics({ motion: 0.001 }), 2000);
  assert.equal(state.lastMotionAt, 0, 'sub-threshold motion must not count as activity');
});

test('evaluateScreenLook gates on busy, interval, and rate/quota limits', () => {
  const now = 100_000;
  const state = createScreenDirectorState({ lastLookAt: now - 2000 }, now);

  assert.deepEqual(evaluateScreenLook(state, metrics(), now, { busy: true }), {
    look: false,
    reason: 'busy',
  });
  assert.equal(evaluateScreenLook(state, metrics(), now).reason, 'interval');

  state.lastLookAt = now - DEFAULT_SCREEN_DIRECTOR_CONFIG.minIntervalMs - 1;
  state.lookTimes = [now - 500, now - 1000, now - 1500];
  assert.equal(evaluateScreenLook(state, metrics(), now).reason, 'rate');

  state.lookTimes = [];
  state.dailyCount = DEFAULT_SCREEN_DIRECTOR_CONFIG.dailyQuota;
  assert.equal(evaluateScreenLook(state, metrics(), now).reason, 'quota');
});

test('evaluateScreenLook distinguishes heartbeat, scene change, motion spike, and idle', () => {
  const now = 200_000;
  const base = createScreenDirectorState({}, now);

  const heartbeat = { ...base, lastLookAt: now - DEFAULT_SCREEN_DIRECTOR_CONFIG.heartbeatMs };
  assert.equal(evaluateScreenLook(heartbeat, metrics(), now).reason, 'heartbeat');

  const black = new Float32Array(64).fill(0.02);
  const changed = new Float32Array(64);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) changed[y * 8 + x] = x < 4 ? 0.05 : 0.95;
  }
  const sceneState = {
    ...base,
    lastLookAt: now - DEFAULT_SCREEN_DIRECTOR_CONFIG.minIntervalMs - 1,
    lastLookHash: computeDHash(black, 8, 8),
  };
  const decision = evaluateScreenLook(sceneState, metrics({ hash: computeDHash(changed, 8, 8) }), now);
  assert.equal(decision.reason, 'scene-change');
  assert.equal(decision.look, true);

  const spikeState = {
    ...base,
    lastLookAt: now - DEFAULT_SCREEN_DIRECTOR_CONFIG.minIntervalMs - 1,
    lastLookHash: metrics().hash,
    motionSlowEma: 0.01,
  };
  assert.equal(
    evaluateScreenLook(spikeState, metrics({ motion: 0.25 }), now).reason,
    'motion-spike'
  );

  const idleState = {
    ...base,
    lastLookAt: now - DEFAULT_SCREEN_DIRECTOR_CONFIG.minIntervalMs - 1,
    lastLookHash: metrics().hash,
    lastMotionAt: now - DEFAULT_SCREEN_DIRECTOR_CONFIG.idleTriggerMs - 1,
  };
  assert.equal(evaluateScreenLook(idleState, metrics({ motion: 0 }), now).reason, 'idle');

  const stillState = {
    ...idleState,
    lastMotionAt: now,
  };
  assert.deepEqual(evaluateScreenLook(stillState, metrics(), now), {
    look: false,
    reason: 'unchanged',
  });
});

test('commitScreenLook reserves the slot immediately and respects the per-minute window', () => {
  const now = 300_000;
  const state = createScreenDirectorState({}, now);
  commitScreenLook(state, metrics(), now);
  assert.equal(state.lastLookAt, now);
  assert.equal(state.dailyCount, 1);
  assert.deepEqual(state.lookTimes, [now]);

  commitScreenLook(state, metrics(), now + 61_000);
  assert.equal(state.dailyCount, 2);
  assert.deepEqual(state.lookTimes, [now + 61_000], 'stale look times must be pruned');
});

test('adaptive interval stretches on slow/failed looks and relaxes on fast ones', () => {
  const state = createScreenDirectorState({}, 0);
  const config = DEFAULT_SCREEN_DIRECTOR_CONFIG;

  noteScreenLookSuccess(state, 9000, config);
  assert.equal(state.currentIntervalMs, config.minIntervalMs + 5000);
  assert.equal(state.failures, 0);

  noteScreenLookSuccess(state, 2000, config);
  noteScreenLookSuccess(state, 2000, config);
  assert.equal(state.currentIntervalMs, config.minIntervalMs + 1000);

  noteScreenLookFailure(state, config);
  assert.equal(state.failures, 1);
  assert.equal(state.currentIntervalMs, config.minIntervalMs + 11000);
  assert.equal(shouldDisableAfterFailures(state), false);

  noteScreenLookFailure(state, config);
  noteScreenLookFailure(state, config);
  assert.equal(state.failures, 3);
  assert.equal(shouldDisableAfterFailures(state), true);

  // Interval never exceeds the configured maximum.
  for (let i = 0; i < 20; i++) noteScreenLookFailure(state, config);
  assert.equal(state.currentIntervalMs, config.maxIntervalMs);

  noteScreenLookSuccess(state, 1000, config);
  assert.equal(state.failures, 0, 'a success clears the failure streak');
});

test('a new day resets the daily quota counter', () => {
  const day1 = new Date('2026-12-16T23:59:00').getTime();
  const state = createScreenDirectorState({ dailyCount: 50 }, day1);
  const day2 = new Date('2026-12-17T00:01:00').getTime();

  state.lastLookAt = day2 - DEFAULT_SCREEN_DIRECTOR_CONFIG.heartbeatMs;
  const decision = evaluateScreenLook(state, metrics(), day2);
  assert.equal(decision.reason, 'heartbeat');
  assert.equal(state.dayStamp, '2026-12-17');
  assert.equal(state.dailyCount, 0);
});
