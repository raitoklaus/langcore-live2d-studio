import { useCallback, useEffect, useRef, useState } from 'react';
import { ScreenActivitySampler } from '../engine/screenActivity';
import {
  commitScreenLook,
  createScreenDirectorState,
  evaluateScreenLook,
  noteScreenLookFailure,
  noteScreenLookSuccess,
  noteScreenMetrics,
  shouldDisableAfterFailures,
  type ScreenDirectorConfig,
  type ScreenDirectorState,
} from '../engine/screenDirector';
import {
  DEFAULT_SCREEN_VISION_SETTINGS,
  ScreenVisionClient,
  type ScreenRead,
  type ScreenVisionSettings,
  type ScreenVisionStatus,
} from '../engine/screenVision';
import type { NeuroScreenSignals } from '../engine/neuroLiveEngine';

const SCREEN_VISION_ENABLED_KEY = 'live2d-studio-screen-vision-enabled';
const SCREEN_VISION_SETTINGS_KEY = 'live2d-studio-screen-vision-settings';

const TICK_MS = 250;

function readEnabled(): boolean {
  try {
    return window.localStorage.getItem(SCREEN_VISION_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SCREEN_VISION_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function normalizeSettings(raw: Partial<ScreenVisionSettings> | null): ScreenVisionSettings {
  const base = DEFAULT_SCREEN_VISION_SETTINGS;
  if (!raw) return { ...base };
  const model = typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : base.model;
  const minIntervalMs =
    typeof raw.minIntervalMs === 'number' && Number.isFinite(raw.minIntervalMs)
      ? Math.max(10000, Math.min(120000, raw.minIntervalMs))
      : base.minIntervalMs;
  const resolution = raw.resolution === 768 ? 768 : 512;
  return { model, minIntervalMs, resolution };
}

function readSettings(): ScreenVisionSettings {
  try {
    const raw = window.localStorage.getItem(SCREEN_VISION_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SCREEN_VISION_SETTINGS };
    return normalizeSettings(JSON.parse(raw) as Partial<ScreenVisionSettings>);
  } catch {
    return { ...DEFAULT_SCREEN_VISION_SETTINGS };
  }
}

function writeSettings(settings: ScreenVisionSettings): void {
  try {
    window.localStorage.setItem(SCREEN_VISION_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

function directorConfigFor(settings: ScreenVisionSettings): ScreenDirectorConfig {
  return {
    minIntervalMs: settings.minIntervalMs,
    maxIntervalMs: Math.max(settings.minIntervalMs * 3, 90000),
    idleTriggerMs: 25000,
    heartbeatMs: Math.max(settings.minIntervalMs * 2, 45000),
    spikeRatio: 2.2,
    spikeFloor: 0.012,
    hashChangeThreshold: 6,
    maxLooksPerMinute: 3,
    dailyQuota: 1200,
  };
}

export interface UseScreenVisionOptions {
  /** True only while AI Live is the active tracking mode. */
  active: boolean;
  /** Speak a generated line (speech engine handles `[emotion]` tags). */
  speak: (line: string) => void;
  /** Low-rate signals handed to NeuroLiveEngine every tick. */
  onSignals: (signals: NeuroScreenSignals) => void;
  onRead?: (read: ScreenRead) => void;
}

export interface ScreenVisionController {
  enabled: boolean;
  status: ScreenVisionStatus;
  lastRead: ScreenRead | null;
  settings: ScreenVisionSettings;
  supportsScreenShare: boolean;
  enable: () => void;
  disable: () => void;
  resume: () => void;
  lookNow: () => void;
  updateSettings: (patch: Partial<ScreenVisionSettings>) => void;
}

export function useScreenVision(options: UseScreenVisionOptions): ScreenVisionController {
  const [enabled, setEnabled] = useState<boolean>(() => readEnabled());
  const [settings, setSettings] = useState<ScreenVisionSettings>(() => readSettings());
  const [status, setStatus] = useState<ScreenVisionStatus>(() => (readEnabled() ? 'paused' : 'off'));
  const [lastRead, setLastRead] = useState<ScreenRead | null>(null);

  const samplerRef = useRef<ScreenActivitySampler | null>(null);
  const clientRef = useRef<ScreenVisionClient | null>(null);
  const directorRef = useRef<ScreenDirectorState>(createScreenDirectorState());
  const timerRef = useRef<number | null>(null);
  const lookingRef = useRef(false);
  const recentRef = useRef<string[]>([]);
  const lastReadRef = useRef<ScreenRead | null>(null);
  const settingsRef = useRef(settings);
  const enabledRef = useRef(enabled);

  settingsRef.current = settings;
  enabledRef.current = enabled;

  const speakRef = useRef(options.speak);
  const signalsRef = useRef(options.onSignals);
  const readCbRef = useRef(options.onRead);
  speakRef.current = options.speak;
  signalsRef.current = options.onSignals;
  readCbRef.current = options.onRead;

  const stopTicker = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  /** Drop stale attention/arousal so the avatar returns to its own idle rhythm. */
  const resetSignals = useCallback(() => {
    signalsRef.current({ attentionX: 0, attentionY: 0, arousal: 0, moodHint: null, spike: false });
  }, []);

  const ensureClient = useCallback(() => {
    const model = settingsRef.current.model;
    if (!clientRef.current || clientRef.current.getModel() !== model) {
      clientRef.current = new ScreenVisionClient({ model });
    }
    return clientRef.current;
  }, []);

  const tick = useCallback(() => {
    const sampler = samplerRef.current;
    if (!sampler || !sampler.isActive) return;
    const metrics = sampler.sampleMetrics();
    if (!metrics) return;

    const now = Date.now();
    const config = directorConfigFor(settingsRef.current);
    const state = directorRef.current;
    const slowBefore = state.motionSlowEma;
    const spike = metrics.motion > Math.max(config.spikeFloor, slowBefore * config.spikeRatio);
    noteScreenMetrics(state, metrics, now, config);

    signalsRef.current({
      attentionX: metrics.attentionX,
      attentionY: metrics.attentionY,
      arousal: Math.min(1, metrics.motion * 8 + (metrics.hamming / 64) * 0.45),
      moodHint: lastReadRef.current?.mood ?? null,
      spike,
    });

    if (lookingRef.current || state.failures >= 3) return;
    const decision = evaluateScreenLook(state, metrics, now, { busy: false, config });
    if (!decision.look) return;

    const client = ensureClient();
    const jpeg = sampler.captureJpegBase64(settingsRef.current.resolution, 0.62);
    if (!jpeg) return;

    lookingRef.current = true;
    commitScreenLook(state, metrics, now);
    setStatus('looking');

    void client
      .look(jpeg, { recentLines: recentRef.current, mood: lastReadRef.current?.mood ?? undefined })
      .then((read) => {
        if (read) {
          noteScreenLookSuccess(state, read.latencyMs, config);
          recentRef.current = [...recentRef.current.slice(-2), read.line];
          lastReadRef.current = read;
          setLastRead(read);
          readCbRef.current?.(read);
          speakRef.current(read.line);
          setStatus('sharing');
        } else {
          noteScreenLookFailure(state, config);
          setStatus(shouldDisableAfterFailures(state) ? 'error' : 'sharing');
        }
      })
      .finally(() => {
        lookingRef.current = false;
      });
  }, [ensureClient]);

  const tickRef = useRef(tick);
  tickRef.current = tick;

  const startTicker = useCallback(() => {
    stopTicker();
    timerRef.current = window.setInterval(() => tickRef.current(), TICK_MS);
  }, [stopTicker]);

  const stopSampler = useCallback(() => {
    stopTicker();
    samplerRef.current?.stop();
    resetSignals();
  }, [stopTicker, resetSignals]);

  const startSharing = useCallback(async () => {
    if (!ScreenActivitySampler.isSupported()) {
      setStatus('unsupported');
      return;
    }
    let sampler = samplerRef.current;
    if (!sampler) {
      sampler = new ScreenActivitySampler({
        onEnded: () => {
          stopTicker();
          resetSignals();
          setStatus('ended');
        },
      });
      samplerRef.current = sampler;
    }
    setStatus('starting');
    const ok = await sampler.start();
    if (!ok) {
      setStatus('error');
      return;
    }
    setStatus('sharing');
    startTicker();
    const health = await ensureClient().health();
    if (!health.ok) setStatus('server-offline');
    else if (!health.hasModel) setStatus('model-missing');
    else setStatus('sharing');
  }, [ensureClient, startTicker, stopTicker, resetSignals]);

  const enable = useCallback(() => {
    writeEnabled(true);
    setEnabled(true);
    directorRef.current.failures = 0;
    directorRef.current.lastLookAt = 0;
    directorRef.current.currentIntervalMs = settingsRef.current.minIntervalMs;
    void startSharing();
  }, [startSharing]);

  const disable = useCallback(() => {
    writeEnabled(false);
    setEnabled(false);
    stopSampler();
    setStatus('off');
  }, [stopSampler]);

  const resume = useCallback(() => {
    writeEnabled(true);
    setEnabled(true);
    directorRef.current.failures = 0;
    void startSharing();
  }, [startSharing]);

  const lookNow = useCallback(() => {
    const state = directorRef.current;
    state.failures = 0;
    state.lastLookAt = 0;
    state.currentIntervalMs = settingsRef.current.minIntervalMs;
    if (!timerRef.current) {
      setStatus('paused');
      return;
    }
    tickRef.current();
  }, []);

  const updateSettings = useCallback((patch: Partial<ScreenVisionSettings>) => {
    setSettings((prev) => {
      const next = normalizeSettings({ ...prev, ...patch });
      writeSettings(next);
      return next;
    });
    directorRef.current.currentIntervalMs = normalizeSettings({
      ...settingsRef.current,
      ...patch,
    }).minIntervalMs;
    directorRef.current.failures = 0;
    if (patch.model) clientRef.current = null;
  }, []);

  // Stop capturing the instant AI Live is no longer the active mode.
  useEffect(() => {
    if (options.active) return;
    if (!samplerRef.current?.isActive) return;
    stopSampler();
    setStatus(enabledRef.current ? 'paused' : 'off');
  }, [options.active, stopSampler]);

  // Pause the ticker while the tab is hidden; the share stream stays alive.
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        stopTicker();
        resetSignals();
      } else if (samplerRef.current?.isActive) {
        startTicker();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [startTicker, stopTicker, resetSignals]);

  useEffect(() => {
    return () => {
      stopTicker();
      samplerRef.current?.stop();
    };
  }, [stopTicker]);

  return {
    enabled,
    status,
    lastRead,
    settings,
    supportsScreenShare: ScreenActivitySampler.isSupported(),
    enable,
    disable,
    resume,
    lookNow,
    updateSettings,
  };
}
