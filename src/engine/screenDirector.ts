/**
 * Pure cadence/gating logic for screen looks.
 *
 * The director decides *whether* an LLM look is worth spending CPU on. It never
 * touches the network or the DOM, so every branch is unit-tested. The goal is a
 * look only when something interesting happened (scene change, motion spike,
 * long idle) or after a heartbeat — never once per sampled frame.
 */

import { hammingDistance, type DHash, type ScreenMetrics } from './screenActivity.ts';

export interface ScreenDirectorConfig {
  minIntervalMs: number;
  maxIntervalMs: number;
  idleTriggerMs: number;
  heartbeatMs: number;
  /** Motion must exceed the slow EMA by this factor to count as a spike. */
  spikeRatio: number;
  /** Minimum absolute motion for a spike (0..1 luma delta). */
  spikeFloor: number;
  hashChangeThreshold: number;
  maxLooksPerMinute: number;
  dailyQuota: number;
}

export const DEFAULT_SCREEN_DIRECTOR_CONFIG: Readonly<ScreenDirectorConfig> = Object.freeze({
  minIntervalMs: 20000,
  maxIntervalMs: 90000,
  idleTriggerMs: 25000,
  heartbeatMs: 45000,
  spikeRatio: 2.2,
  spikeFloor: 0.012,
  hashChangeThreshold: 6,
  maxLooksPerMinute: 3,
  dailyQuota: 1200,
});

export interface ScreenDirectorState {
  lastLookAt: number;
  motionSlowEma: number;
  lastMotionAt: number;
  lastLookHash: DHash | null;
  lookTimes: number[];
  dailyCount: number;
  dayStamp: string;
  failures: number;
  currentIntervalMs: number;
}

export type ScreenLookReason =
  | 'busy'
  | 'interval'
  | 'quota'
  | 'rate'
  | 'unchanged'
  | 'heartbeat'
  | 'scene-change'
  | 'motion-spike'
  | 'idle';

export interface ScreenLookDecision {
  look: boolean;
  reason: ScreenLookReason;
}

function dayStampFor(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

export function createScreenDirectorState(
  seed: Partial<ScreenDirectorState> = {},
  now = Date.now()
): ScreenDirectorState {
  return {
    lastLookAt: 0,
    motionSlowEma: 0,
    lastMotionAt: now,
    lastLookHash: null,
    lookTimes: [],
    dailyCount: 0,
    dayStamp: dayStampFor(now),
    failures: 0,
    currentIntervalMs: DEFAULT_SCREEN_DIRECTOR_CONFIG.minIntervalMs,
    ...seed,
  };
}

/** Cheap per-tick bookkeeping: slow motion EMA + idle clock. */
export function noteScreenMetrics(
  state: ScreenDirectorState,
  metrics: ScreenMetrics,
  now: number,
  config: ScreenDirectorConfig = DEFAULT_SCREEN_DIRECTOR_CONFIG
): void {
  const alpha = 0.08;
  state.motionSlowEma += (metrics.motion - state.motionSlowEma) * alpha;
  if (metrics.motion > config.spikeFloor * 0.5) {
    state.lastMotionAt = now;
  }
}

function syncDay(state: ScreenDirectorState, now: number): void {
  const stamp = dayStampFor(now);
  if (stamp !== state.dayStamp) {
    state.dayStamp = stamp;
    state.dailyCount = 0;
  }
}

export function evaluateScreenLook(
  state: ScreenDirectorState,
  metrics: ScreenMetrics,
  now: number,
  options: { busy: boolean; config?: ScreenDirectorConfig } = { busy: false }
): ScreenLookDecision {
  const config = options.config ?? DEFAULT_SCREEN_DIRECTOR_CONFIG;
  syncDay(state, now);
  state.lookTimes = state.lookTimes.filter((t) => now - t < 60000);

  if (options.busy) return { look: false, reason: 'busy' };
  if (state.dailyCount >= config.dailyQuota) return { look: false, reason: 'quota' };
  if (state.lookTimes.length >= config.maxLooksPerMinute) return { look: false, reason: 'rate' };
  if (now - state.lastLookAt < state.currentIntervalMs) return { look: false, reason: 'interval' };

  if (now - state.lastLookAt >= config.heartbeatMs) {
    return { look: true, reason: 'heartbeat' };
  }
  if (
    state.lastLookHash &&
    hammingDistance(state.lastLookHash, metrics.hash) >= config.hashChangeThreshold
  ) {
    return { look: true, reason: 'scene-change' };
  }
  if (metrics.motion > Math.max(config.spikeFloor, state.motionSlowEma * config.spikeRatio)) {
    return { look: true, reason: 'motion-spike' };
  }
  if (now - state.lastMotionAt >= config.idleTriggerMs) {
    return { look: true, reason: 'idle' };
  }
  return { look: false, reason: 'unchanged' };
}

/** Reserve the look slot *before* awaiting the model so ticks cannot double-fire. */
export function commitScreenLook(
  state: ScreenDirectorState,
  metrics: ScreenMetrics,
  now: number
): void {
  state.lastLookAt = now;
  state.lastLookHash = metrics.hash;
  state.dailyCount += 1;
  state.lookTimes.push(now);
  state.lookTimes = state.lookTimes.filter((t) => now - t < 60000);
}

export function noteScreenLookSuccess(
  state: ScreenDirectorState,
  latencyMs: number,
  config: ScreenDirectorConfig = DEFAULT_SCREEN_DIRECTOR_CONFIG
): void {
  state.failures = 0;
  if (latencyMs > 8000) {
    state.currentIntervalMs = Math.min(config.maxIntervalMs, state.currentIntervalMs + 5000);
  } else if (latencyMs < 3500 && state.currentIntervalMs > config.minIntervalMs) {
    state.currentIntervalMs = Math.max(config.minIntervalMs, state.currentIntervalMs - 2000);
  }
}

export function noteScreenLookFailure(
  state: ScreenDirectorState,
  config: ScreenDirectorConfig = DEFAULT_SCREEN_DIRECTOR_CONFIG
): void {
  state.failures += 1;
  state.currentIntervalMs = Math.min(config.maxIntervalMs, state.currentIntervalMs + 10000);
}

/** Three consecutive failures => stop spending CPU on looks until re-enabled. */
export function shouldDisableAfterFailures(state: ScreenDirectorState): boolean {
  return state.failures >= 3;
}
