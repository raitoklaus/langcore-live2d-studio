import type { ParamId, PhysicsExternalForce } from '../types/live2d.ts';

export type NeuroMood = 'auto' | 'chatty' | 'curious' | 'smug' | 'hype' | 'shy';

export type ActiveNeuroMood = Exclude<NeuroMood, 'auto'>;

export interface NeuroLiveConfig {
  mood: NeuroMood;
  /** Motion amplitude & tempo multiplier in [0.2, 1.8] (default 1.0). */
  liveliness: number;
}

export interface NeuroLiveInput {
  dt: number;
  isSpeaking: boolean;
  speechEnergy: number;
  emotionEvents?: readonly string[];
  /** Optional screen-reactivity signals from AI Live screen vision (see `screenVision.ts`). */
  screen?: NeuroScreenSignals | null;
}

/**
 * Cheap screen-derived signals fed every few frames. All fields are optional so
 * callers without screen capture keep the exact previous behavior.
 */
export interface NeuroScreenSignals {
  /** Normalized screen attention target, -1..1 (left..right). */
  attentionX?: number;
  /** Normalized screen attention target, -1..1 (bottom..top). */
  attentionY?: number;
  /** Overall screen activity / arousal, 0..1. */
  arousal?: number;
  /** Optional mood bias produced by screen understanding (auto mood only). */
  moodHint?: ActiveNeuroMood | null;
  /** Sharp scene change: fires a crisp Physics3 impulse + blink. */
  spike?: boolean;
}

export interface NeuroLiveFrame {
  params: Partial<Record<ParamId, number>>;
  externalForce: PhysicsExternalForce;
  blinkTrigger: boolean;
  activeMood: Exclude<NeuroMood, 'auto'>;
  suggestedExpressionId?: string | null;
  /**
   * Raw normalized `[emotion]` tag (e.g. `flustered`). Character packs resolve
   * this first so pack-specific FX expressions win over global preset aliases.
   */
  suggestedExpressionTag?: string | null;
}

export const DEFAULT_NEURO_LIVE_CONFIG: Readonly<NeuroLiveConfig> = Object.freeze({
  mood: 'auto',
  liveliness: 1.0,
});

const ACTIVE_MOODS: readonly ActiveNeuroMood[] = ['chatty', 'curious', 'smug', 'hype', 'shy'];

// Incommensurate irrational frequency constants so multi-octave idle motion never repeats.
const PHI = 1.618033988749895;
const SQRT2 = Math.SQRT2;
const SQRT3 = 1.7320508075688772;
const SQRT5 = 2.23606797749979;
const EULER = Math.E;

const MAX_IMPULSE = 1.25;
const MAX_GRAVITY = 1.2;

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function expAlpha(dt: number, rate: number): number {
  return 1 - Math.exp(-Math.max(0, dt) * Math.max(0, rate));
}

function isNeuroMood(value: unknown): value is NeuroMood {
  return (
    value === 'auto' ||
    value === 'chatty' ||
    value === 'curious' ||
    value === 'smug' ||
    value === 'hype' ||
    value === 'shy'
  );
}

/**
 * Lightweight deterministic Mulberry32 PRNG so procedural motion is organic yet
 * reproducible in unit tests when seeded.
 */
class SeededRng {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  public next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  public sign(): number {
    return this.next() < 0.5 ? -1 : 1;
  }
}

/**
 * Second-order spring integrator for ballistic saccades (zeta = 1.0) and
 * lively head-cock pops (zeta ~ 0.72).
 */
interface Spring1D {
  x: number;
  v: number;
}

function stepSpring(s: Spring1D, target: number, dt: number, omega: number, zeta: number): number {
  const a = omega * omega * (target - s.x) - 2 * zeta * omega * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
  return s.x;
}

interface MoodStyle {
  browY: number;
  browAsym: number;
  browAngle: number;
  browForm: number;
  mouthForm: number;
  mouthX: number;
  eyeSmile: number;
  cheek: number;
  starryChance: number;
  headTiltBias: number;
  tempo: number;
  gazeCameraProb: number;
}

const MOOD_STYLES: Record<ActiveNeuroMood, MoodStyle> = {
  chatty: {
    browY: 0.14,
    browAsym: 0.05,
    browAngle: 0.1,
    browForm: 0.14,
    mouthForm: 0.42,
    mouthX: 0.05,
    eyeSmile: 0.24,
    cheek: 0.34,
    starryChance: 0.22,
    headTiltBias: 1.0,
    tempo: 1.05,
    gazeCameraProb: 0.72,
  },
  curious: {
    browY: 0.24,
    browAsym: 0.26,
    browAngle: 0.18,
    browForm: 0.22,
    mouthForm: 0.22,
    mouthX: -0.06,
    eyeSmile: 0.1,
    cheek: 0.28,
    starryChance: 0.35,
    headTiltBias: 1.45,
    tempo: 0.96,
    gazeCameraProb: 0.58,
  },
  smug: {
    browY: -0.04,
    browAsym: 0.38,
    browAngle: -0.22,
    browForm: -0.08,
    mouthForm: 0.62,
    mouthX: 0.42,
    eyeSmile: 0.34,
    cheek: 0.26,
    starryChance: 0.1,
    headTiltBias: 0.9,
    tempo: 0.92,
    gazeCameraProb: 0.76,
  },
  hype: {
    browY: 0.42,
    browAsym: 0.08,
    browAngle: 0.2,
    browForm: 0.32,
    mouthForm: 0.68,
    mouthX: 0.04,
    eyeSmile: 0.42,
    cheek: 0.58,
    starryChance: 0.68,
    headTiltBias: 1.2,
    tempo: 1.32,
    gazeCameraProb: 0.68,
  },
  shy: {
    browY: 0.12,
    browAsym: -0.06,
    browAngle: 0.38,
    browForm: 0.24,
    mouthForm: 0.04,
    mouthX: -0.14,
    eyeSmile: 0.14,
    cheek: 0.72,
    starryChance: 0.06,
    headTiltBias: 0.85,
    tempo: 0.82,
    gazeCameraProb: 0.45,
  },
};

interface EmotionReaction {
  mood: ActiveNeuroMood;
  expressionId: string;
  impulseX: number;
  impulseY: number;
  headTiltDeg: number;
  headPitchDeg: number;
  starryBoost: number;
  blink: boolean;
}

function resolveEmotionTag(rawTag: string, sign: number): EmotionReaction | null {
  const tag = rawTag.trim().toLowerCase().replace(/^\[+|\]+$/g, '').trim();
  if (!tag) return null;

  switch (tag) {
    case 'curious':
    case 'question':
    case 'wonder':
    case 'hmm':
      return {
        mood: 'curious',
        expressionId: 'default',
        impulseX: sign * 0.68,
        impulseY: 0.25,
        headTiltDeg: sign * 13.5,
        headPitchDeg: 3.0,
        starryBoost: 0.45,
        blink: false,
      };
    case 'thinking':
    case 'focused':
    case 'serious':
      return {
        mood: 'curious',
        expressionId: 'focused',
        impulseX: -0.45,
        impulseY: 0.18,
        headTiltDeg: -10.5,
        headPitchDeg: 4.5,
        starryBoost: 0.0,
        blink: true,
      };
    case 'smug':
    case 'teasing':
    case 'mischievous':
      return {
        mood: 'smug',
        expressionId: 'smug',
        impulseX: sign * 0.58,
        impulseY: -0.22,
        headTiltDeg: sign * 9.0,
        headPitchDeg: -2.0,
        starryBoost: 0.15,
        blink: false,
      };
    case 'amused':
    case 'wink':
    case 'playful':
      return {
        mood: 'smug',
        expressionId: 'amused',
        impulseX: sign * 0.62,
        impulseY: 0.28,
        headTiltDeg: sign * 10.5,
        headPitchDeg: 1.5,
        starryBoost: 0.35,
        blink: true,
      };
    case 'hype':
    case 'excited':
    case 'wow':
    case 'starry':
      return {
        mood: 'hype',
        expressionId: 'surprised',
        impulseX: sign * 0.72,
        impulseY: 0.92,
        headTiltDeg: sign * 8.5,
        headPitchDeg: 6.0,
        starryBoost: 0.95,
        blink: false,
      };
    case 'shocked':
    case 'surprised':
    case 'gasp':
    case 'startled':
      return {
        mood: 'hype',
        expressionId: 'surprised',
        impulseX: sign * 0.95,
        impulseY: 1.05,
        headTiltDeg: sign * 7.0,
        headPitchDeg: 7.5,
        starryBoost: 0.85,
        blink: true,
      };
    case 'flustered':
    case 'shy':
    case 'blush':
    case 'embarrassed':
    case 'pout':
      return {
        mood: 'shy',
        expressionId: 'shy',
        impulseX: -sign * 0.65,
        impulseY: -0.35,
        headTiltDeg: -sign * 9.5,
        headPitchDeg: -4.5,
        starryBoost: 0.0,
        blink: true,
      };
    case 'sleepy':
    case 'tired':
      return {
        mood: 'shy',
        expressionId: 'sleepy',
        impulseX: 0.22,
        impulseY: -0.32,
        headTiltDeg: sign * 8.0,
        headPitchDeg: -5.5,
        starryBoost: 0.0,
        blink: true,
      };
    case 'happy':
    case 'joy':
    case 'laugh':
    case 'cheerful':
    case 'chatty':
      return {
        mood: 'chatty',
        expressionId: 'happy',
        impulseX: sign * 0.48,
        impulseY: 0.66,
        headTiltDeg: sign * 7.5,
        headPitchDeg: 3.5,
        starryBoost: 0.55,
        blink: false,
      };
    case 'neutral':
    case 'default':
    case 'calm':
      return {
        mood: 'chatty',
        expressionId: 'default',
        impulseX: 0.25,
        impulseY: 0.15,
        headTiltDeg: 0,
        headPitchDeg: 0,
        starryBoost: 0,
        blink: false,
      };
    default:
      return null;
  }
}

/**
 * Pure-math 60–120fps autonomous procedural VTuber controller.
 *
 * Character-agnostic (zero hardcoded character IDs). Drives organic multi-octave
 * idle motion, saccadic gaze & blink coupling, curious head-cocks, mood micro-expressions,
 * speech prosody reactivity, and crisp Physics3 impulses. Never opens `ParamMouthOpenY`
 * when silent.
 */
export class NeuroLiveEngine {
  private config: NeuroLiveConfig;
  private rng: SeededRng;

  private elapsed = 0;
  private activeMood: ActiveNeuroMood = 'chatty';
  private moodTimer = 8.5;
  private moodOverrideTimer = 0;

  // Smoothly blended mood style channels
  private blendBrowY = MOOD_STYLES.chatty.browY;
  private blendBrowAsym = MOOD_STYLES.chatty.browAsym;
  private blendBrowAngle = MOOD_STYLES.chatty.browAngle;
  private blendBrowForm = MOOD_STYLES.chatty.browForm;
  private blendMouthForm = MOOD_STYLES.chatty.mouthForm;
  private blendMouthX = MOOD_STYLES.chatty.mouthX;
  private blendEyeSmile = MOOD_STYLES.chatty.eyeSmile;
  private blendCheek = MOOD_STYLES.chatty.cheek;

  // Starry-eye twinkle burst envelope
  private starryLevel = 0;
  private starryTimer = 4.2;
  private starryHold = 0;

  // Saccadic eye gaze state (ballistic critically-damped springs ~50-70ms)
  private gazeX: Spring1D = { x: 0, v: 0 };
  private gazeY: Spring1D = { x: 0, v: 0 };
  private gazeTargetX = 0;
  private gazeTargetY = 0;
  private gazeFixationTimer = 1.6;
  private microSaccadeTimer = 0.45;
  private microOffsetX = 0;
  private microOffsetY = 0;
  private gazeKind: 'camera' | 'side' | 'think' = 'camera';
  private blinkCooldown = 0;

  // Gaze-coupled head follow springs
  private headGazeX: Spring1D = { x: 0, v: 0 };
  private headGazeY: Spring1D = { x: 0, v: 0 };

  // Curious head-cock event state
  private headCock: Spring1D = { x: 0, v: 0 };
  private headCockTarget = 0;
  private headCockNextTimer = 2.8;
  private headCockHoldTimer = 0;
  private lastCockSign = 1;

  // Emotion reaction impulse & pitch pop decay
  private reactionPitch: Spring1D = { x: 0, v: 0 };
  private reactionPitchTarget = 0;
  private reactionPitchTimer = 0;
  private reactionImpulseX = 0;
  private reactionImpulseY = 0;

  // Speech prosody state
  private prevSpeechEnergy = 0;
  private smoothEnergy = 0;
  private speechNod: Spring1D = { x: 0, v: 0 };
  private speechPhase = 0;
  private speechOnsetSmooth = 0;

  // Previous head pose for crisp angular-velocity Physics3 impulse coupling
  private prevHeadX = 0;
  private prevHeadY = 0;
  private prevHeadZ = 0;
  private prevHeadInitialized = false;

  // Screen reactivity (AI Live screen vision): attention bias, arousal tempo, spike impulse
  private screenGazeX: Spring1D = { x: 0, v: 0 };
  private screenGazeY: Spring1D = { x: 0, v: 0 };
  private screenArousal = 0;
  private screenMoodHint: ActiveNeuroMood | null = null;
  private screenSpikeCooldown = 0;

  // Autonomous blink cadence (independent of gaze/head shifts)
  private blinkTimer = 2.6;

  constructor(config?: Partial<NeuroLiveConfig>, seed = 0x517cc1b7) {
    this.config = {
      mood: isNeuroMood(config?.mood) ? config.mood : DEFAULT_NEURO_LIVE_CONFIG.mood,
      liveliness: clamp(
        typeof config?.liveliness === 'number' ? config.liveliness : DEFAULT_NEURO_LIVE_CONFIG.liveliness,
        0.2,
        1.8
      ),
    };
    this.rng = new SeededRng(seed);
    if (this.config.mood !== 'auto') {
      this.activeMood = this.config.mood;
      this.snapMoodBlend(this.activeMood);
    } else {
      this.activeMood = 'chatty';
      this.moodTimer = this.rng.range(6.0, 14.0);
    }
    this.gazeFixationTimer = this.rng.range(1.1, 2.6);
    this.headCockNextTimer = this.rng.range(2.2, 4.8);
    this.starryTimer = this.rng.range(3.0, 7.0);
  }

  public getConfig(): NeuroLiveConfig {
    return { ...this.config };
  }

  public setConfig(patch: Partial<NeuroLiveConfig>): void {
    if (isNeuroMood(patch.mood)) {
      this.config.mood = patch.mood;
      if (patch.mood !== 'auto') {
        this.activeMood = patch.mood;
        this.moodOverrideTimer = 0;
      }
    }
    if (typeof patch.liveliness === 'number' && Number.isFinite(patch.liveliness)) {
      this.config.liveliness = clamp(patch.liveliness, 0.2, 1.8);
    }
  }

  public reset(seed = 0x517cc1b7): void {
    this.rng = new SeededRng(seed);
    this.elapsed = 0;
    this.activeMood = this.config.mood === 'auto' ? 'chatty' : this.config.mood;
    this.moodTimer = this.rng.range(6.0, 14.0);
    this.moodOverrideTimer = 0;
    this.snapMoodBlend(this.activeMood);
    this.starryLevel = 0;
    this.starryHold = 0;
    this.starryTimer = this.rng.range(3.0, 7.0);

    this.gazeX = { x: 0, v: 0 };
    this.gazeY = { x: 0, v: 0 };
    this.gazeTargetX = 0;
    this.gazeTargetY = 0;
    this.gazeFixationTimer = this.rng.range(1.1, 2.6);
    this.microSaccadeTimer = 0.45;
    this.microOffsetX = 0;
    this.microOffsetY = 0;
    this.gazeKind = 'camera';
    this.blinkCooldown = 0;

    this.headGazeX = { x: 0, v: 0 };
    this.headGazeY = { x: 0, v: 0 };

    this.headCock = { x: 0, v: 0 };
    this.headCockTarget = 0;
    this.headCockNextTimer = this.rng.range(2.2, 4.8);
    this.headCockHoldTimer = 0;
    this.lastCockSign = 1;

    this.reactionPitch = { x: 0, v: 0 };
    this.reactionPitchTarget = 0;
    this.reactionPitchTimer = 0;
    this.reactionImpulseX = 0;
    this.reactionImpulseY = 0;

    this.prevSpeechEnergy = 0;
    this.smoothEnergy = 0;
    this.speechNod = { x: 0, v: 0 };
    this.speechPhase = 0;
    this.speechOnsetSmooth = 0;

    this.prevHeadX = 0;
    this.prevHeadY = 0;
    this.prevHeadZ = 0;
    this.prevHeadInitialized = false;

    this.screenGazeX = { x: 0, v: 0 };
    this.screenGazeY = { x: 0, v: 0 };
    this.screenArousal = 0;
    this.screenMoodHint = null;
    this.screenSpikeCooldown = 0;
    this.blinkTimer = 2.6;
  }

  private snapMoodBlend(mood: ActiveNeuroMood): void {
    const s = MOOD_STYLES[mood];
    this.blendBrowY = s.browY;
    this.blendBrowAsym = s.browAsym;
    this.blendBrowAngle = s.browAngle;
    this.blendBrowForm = s.browForm;
    this.blendMouthForm = s.mouthForm;
    this.blendMouthX = s.mouthX;
    this.blendEyeSmile = s.eyeSmile;
    this.blendCheek = s.cheek;
  }

  private pickNextAutoMood(): ActiveNeuroMood {
    const roll = this.rng.next();
    let candidate: ActiveNeuroMood;
    if (roll < 0.34) candidate = 'chatty';
    else if (roll < 0.62) candidate = 'curious';
    else if (roll < 0.78) candidate = 'smug';
    else if (roll < 0.91) candidate = 'hype';
    else candidate = 'shy';

    if (candidate === this.activeMood) {
      const idx = ACTIVE_MOODS.indexOf(candidate);
      candidate = ACTIVE_MOODS[(idx + 1 + Math.floor(this.rng.next() * 3)) % ACTIVE_MOODS.length];
    }
    return candidate;
  }

  private pickNextFixation(style: MoodStyle, isSpeaking: boolean): number {
    const prevX = this.gazeTargetX;
    const prevY = this.gazeTargetY;

    // While speaking, maintain slightly higher viewer camera contact
    const cameraProb = clamp(style.gazeCameraProb + (isSpeaking ? 0.08 : 0), 0.38, 0.82);
    const sideProb = (1 - cameraProb) * 0.57; // ~20% at 65% camera contact
    const r = this.rng.next();

    if (r < cameraProb) {
      this.gazeKind = 'camera';
      this.gazeTargetX = this.rng.range(-0.07, 0.07);
      this.gazeTargetY = this.rng.range(-0.05, 0.06);
      this.gazeFixationTimer = this.rng.range(1.4, 3.2);
    } else if (r < cameraProb + sideProb) {
      this.gazeKind = 'side';
      const dir = this.rng.sign();
      this.gazeTargetX = dir * this.rng.range(0.36, 0.78);
      this.gazeTargetY = this.rng.range(-0.14, 0.16);
      this.gazeFixationTimer = this.rng.range(0.85, 2.0);
    } else {
      this.gazeKind = 'think';
      const dir = this.rng.sign();
      this.gazeTargetX = dir * this.rng.range(0.28, 0.72);
      this.gazeTargetY = this.rng.range(0.28, 0.62);
      this.gazeFixationTimer = this.rng.range(0.9, 2.2);
    }

    this.microOffsetX = 0;
    this.microOffsetY = 0;

    // Approximate visual shift in degrees (full gaze span ~ +/-28 deg, head coupling adds more)
    const dxDeg = (this.gazeTargetX - prevX) * 26;
    const dyDeg = (this.gazeTargetY - prevY) * 20;
    return Math.hypot(dxDeg, dyDeg);
  }

  public update(input: NeuroLiveInput): NeuroLiveFrame {
    const dt = clamp(Number.isFinite(input.dt) ? input.dt : 1 / 60, 1 / 240, 0.05);
    const liveliness = this.config.liveliness;
    const isSpeaking = Boolean(input.isSpeaking);
    const rawEnergy = isSpeaking ? clamp(input.speechEnergy, 0, 1) : 0;

    this.elapsed += dt;
    this.blinkCooldown = Math.max(0, this.blinkCooldown - dt);

    let blinkTrigger = false;
    let suggestedExpressionId: string | null = null;
    let suggestedExpressionTag: string | null = null;

    const screen = input.screen ?? null;
    this.screenMoodHint = screen?.moodHint ?? null;
    const screenArousalTarget =
      screen && typeof screen.arousal === 'number' && Number.isFinite(screen.arousal)
        ? clamp(screen.arousal, 0, 1)
        : 0;
    this.screenArousal += (screenArousalTarget - this.screenArousal) * expAlpha(dt, 2.4);
    this.screenSpikeCooldown = Math.max(0, this.screenSpikeCooldown - dt);

    // Autonomous blink cadence, slightly faster when the screen is busy.
    this.blinkTimer -= dt * (1 + 0.3 * this.screenArousal);
    if (this.blinkTimer <= 0) {
      this.blinkTimer = this.rng.range(2.2, 5.6);
      if (this.blinkCooldown <= 0) {
        blinkTrigger = true;
        this.blinkCooldown = 0.22;
      }
    }

    // ------------------------------------------------------------------
    // 1. Incoming [emotion] tag reactivity
    // ------------------------------------------------------------------
    if (input.emotionEvents && input.emotionEvents.length > 0) {
      for (const rawTag of input.emotionEvents) {
        if (typeof rawTag !== 'string') continue;
        const normalizedTag = rawTag.trim().toLowerCase().replace(/^\[+|\]+$/g, '').trim();
        if (!normalizedTag) continue;
        const nextSign = -this.lastCockSign;
        const reaction = resolveEmotionTag(rawTag, nextSign);
        if (!reaction) continue;

        this.activeMood = reaction.mood;
        suggestedExpressionId = reaction.expressionId;
        suggestedExpressionTag = normalizedTag;
        this.moodOverrideTimer = this.config.mood === 'auto' ? 0 : 4.2;
        this.moodTimer = this.rng.range(6.5, 13.0);

        // Crisp reaction head-cock & pitch pop
        if (Math.abs(reaction.headTiltDeg) > 0.5) {
          this.lastCockSign = reaction.headTiltDeg >= 0 ? 1 : -1;
          this.headCockTarget = clamp(reaction.headTiltDeg * clamp(liveliness, 0.6, 1.35), -18, 18);
          this.headCockHoldTimer = this.rng.range(1.2, 2.4);
          this.headCockNextTimer = this.rng.range(3.5, 6.5);
        } else {
          this.headCockTarget = 0;
          this.headCockHoldTimer = 0;
        }

        this.reactionPitchTarget = reaction.headPitchDeg;
        this.reactionPitchTimer = 0.85;

        // Crisp reaction Physics3 impulse
        this.reactionImpulseX = clamp(
          this.reactionImpulseX + reaction.impulseX * clamp(liveliness, 0.5, 1.35),
          -MAX_IMPULSE,
          MAX_IMPULSE
        );
        this.reactionImpulseY = clamp(
          this.reactionImpulseY + reaction.impulseY * clamp(liveliness, 0.5, 1.35),
          -MAX_IMPULSE,
          MAX_IMPULSE
        );

        if (reaction.starryBoost > this.starryLevel) {
          this.starryLevel = clamp(reaction.starryBoost, 0, 1);
          this.starryHold = 1.6;
        }
        if (reaction.blink && this.blinkCooldown <= 0) {
          blinkTrigger = true;
          this.blinkCooldown = 0.22;
        }
      }
    }

    // ------------------------------------------------------------------
    // 2. Autonomous Mood & Micro-Expression State Machine
    // ------------------------------------------------------------------
    if (this.config.mood === 'auto') {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) {
        const hint = this.screenMoodHint;
        this.activeMood =
          hint && this.rng.next() < 0.7 ? hint : this.pickNextAutoMood();
        this.moodTimer = this.rng.range(6.0, 14.0);
      }
    } else if (this.moodOverrideTimer > 0) {
      this.moodOverrideTimer -= dt;
      if (this.moodOverrideTimer <= 0) {
        this.activeMood = this.config.mood;
      }
    } else {
      this.activeMood = this.config.mood;
    }

    const style = MOOD_STYLES[this.activeMood];
    const moodAlpha = expAlpha(dt, 3.2);
    this.blendBrowY += (style.browY - this.blendBrowY) * moodAlpha;
    this.blendBrowAsym += (style.browAsym - this.blendBrowAsym) * moodAlpha;
    this.blendBrowAngle += (style.browAngle - this.blendBrowAngle) * moodAlpha;
    this.blendBrowForm += (style.browForm - this.blendBrowForm) * moodAlpha;
    this.blendMouthForm += (style.mouthForm - this.blendMouthForm) * moodAlpha;
    this.blendMouthX += (style.mouthX - this.blendMouthX) * moodAlpha;
    this.blendEyeSmile += (style.eyeSmile - this.blendEyeSmile) * moodAlpha;
    this.blendCheek += (style.cheek - this.blendCheek) * moodAlpha;

    // Starry-eye twinkle bursts
    if (this.starryHold > 0) {
      this.starryHold -= dt;
    } else {
      this.starryLevel += (0 - this.starryLevel) * expAlpha(dt, 3.8);
      this.starryTimer -= dt * style.tempo;
      if (this.starryTimer <= 0) {
        if (this.rng.next() < style.starryChance * clamp(liveliness, 0.5, 1.4)) {
          this.starryLevel = this.rng.range(0.35, 0.82);
          this.starryHold = this.rng.range(0.6, 1.5);
        }
        this.starryTimer = this.rng.range(3.2, 8.5);
      }
    }

    // ------------------------------------------------------------------
    // 3. Saccadic Eye Gaze & Blink Coupling
    // ------------------------------------------------------------------
    this.gazeFixationTimer -=
      dt * style.tempo * (0.75 + 0.25 * liveliness + 0.35 * this.screenArousal);
    if (this.gazeFixationTimer <= 0) {
      const shiftDeg = this.pickNextFixation(style, isSpeaking);
      if (shiftDeg > 10 && this.blinkCooldown <= 0) {
        blinkTrigger = true;
        this.blinkCooldown = 0.22;
      }
    }

    // Tiny micro-saccades during camera contact so eyes never look dead-locked
    this.microSaccadeTimer -= dt;
    if (this.microSaccadeTimer <= 0) {
      this.microSaccadeTimer = this.rng.range(0.32, 0.88);
      if (this.gazeKind === 'camera') {
        this.microOffsetX = this.rng.range(-0.065, 0.065);
        this.microOffsetY = this.rng.range(-0.045, 0.045);
      } else {
        this.microOffsetX = this.rng.range(-0.04, 0.04);
        this.microOffsetY = this.rng.range(-0.03, 0.03);
      }
    }

    // Screen attention bias: glide towards the region of the screen that changed.
    const screenTargetX = screen
      ? clamp(typeof screen.attentionX === 'number' ? screen.attentionX : 0, -1, 1) * 0.5
      : 0;
    const screenTargetY = screen
      ? clamp(typeof screen.attentionY === 'number' ? screen.attentionY : 0, -1, 1) * 0.36
      : 0;
    const screenGazeX = stepSpring(this.screenGazeX, screenTargetX, dt, 3.4, 0.95);
    const screenGazeY = stepSpring(this.screenGazeY, screenTargetY, dt, 3.4, 0.95);

    // Ballistic critically-damped saccadic snap (~50–70ms settle: omega = 40, zeta = 1.0)
    const desiredGazeX = clamp(this.gazeTargetX + this.microOffsetX + screenGazeX, -0.95, 0.95);
    const desiredGazeY = clamp(this.gazeTargetY + this.microOffsetY + screenGazeY, -0.85, 0.85);
    const eyeBallX = clamp(stepSpring(this.gazeX, desiredGazeX, dt, 40.0, 1.0), -1, 1);
    const eyeBallY = clamp(stepSpring(this.gazeY, desiredGazeY, dt, 40.0, 1.0), -1, 1);

    // Eyes lead, head follows smoothly
    const headFollowTargetX = desiredGazeX * 11.5 * clamp(liveliness, 0.4, 1.45);
    const headFollowTargetY = desiredGazeY * 7.5 * clamp(liveliness, 0.4, 1.45);
    const headGazeX = stepSpring(this.headGazeX, headFollowTargetX, dt, 6.2, 0.92);
    const headGazeY = stepSpring(this.headGazeY, headFollowTargetY, dt, 6.2, 0.92);

    // ------------------------------------------------------------------
    // 4. Non-Repeating Multi-Octave Organic Idle + Curious Head-Tilts
    // ------------------------------------------------------------------
    const t = this.elapsed * (0.85 + 0.15 * liveliness) * style.tempo;

    // Scheduled signature curious head-cock events (+/- 8..16 deg held 1.2..2.8s)
    if (this.headCockHoldTimer > 0) {
      this.headCockHoldTimer -= dt;
      if (this.headCockHoldTimer <= 0) {
        this.headCockTarget = 0;
      }
    } else {
      this.headCockNextTimer -= dt * style.headTiltBias * (0.7 + 0.3 * liveliness);
      if (this.headCockNextTimer <= 0) {
        const flip = this.rng.next() < 0.78 ? -this.lastCockSign : this.lastCockSign;
        this.lastCockSign = flip;
        const mag = this.rng.range(8.0, 16.0) * clamp(0.75 + 0.25 * liveliness, 0.65, 1.2);
        this.headCockTarget = clamp(flip * mag, -18, 18);
        this.headCockHoldTimer = this.rng.range(1.2, 2.8);
        this.headCockNextTimer = this.rng.range(3.2, 6.8);

        if (Math.abs(this.headCockTarget - this.headCock.x) > 10 && this.blinkCooldown <= 0) {
          blinkTrigger = true;
          this.blinkCooldown = 0.22;
        }
      }
    }
    const headCockZ = stepSpring(this.headCock, this.headCockTarget, dt, 10.5, 0.72);

    // Screen scene-change spike: crisp startle impulse + blink (edge-triggered upstream)
    if (screen?.spike && this.screenSpikeCooldown <= 0) {
      const sign = (typeof screen.attentionX === 'number' ? screen.attentionX : 0) >= 0 ? 1 : -1;
      this.reactionImpulseX = clamp(
        this.reactionImpulseX + sign * 0.5 * clamp(liveliness, 0.5, 1.35),
        -MAX_IMPULSE,
        MAX_IMPULSE
      );
      this.reactionImpulseY = clamp(
        this.reactionImpulseY + 0.38 * clamp(liveliness, 0.5, 1.35),
        -MAX_IMPULSE,
        MAX_IMPULSE
      );
      this.screenSpikeCooldown = 1.4;
      this.headCockTarget = clamp(sign * 9.5, -18, 18);
      this.headCockHoldTimer = this.rng.range(0.9, 1.6);
      if (this.blinkCooldown <= 0) {
        blinkTrigger = true;
        this.blinkCooldown = 0.22;
      }
    }

    // Reaction pitch pop decay
    if (this.reactionPitchTimer > 0) {
      this.reactionPitchTimer -= dt;
      if (this.reactionPitchTimer <= 0) {
        this.reactionPitchTarget = 0;
      }
    }
    const reactionPitchY = stepSpring(this.reactionPitch, this.reactionPitchTarget, dt, 12.0, 0.78);

    // Multi-octave irrational-frequency organic waves
    const idleHeadX =
      (Math.sin(t * 0.61) * 3.2 +
        Math.sin(t * 0.61 * SQRT2 + 1.1) * 1.65 +
        Math.cos(t * 0.61 * PHI + 2.3) * 0.85) *
      liveliness;
    const idleHeadY =
      (Math.sin(t * 0.73 + 0.4) * 2.1 +
        Math.cos(t * 0.73 * SQRT3 + 1.7) * 1.1 +
        Math.sin(t * 0.73 * EULER + 0.9) * 0.45) *
      liveliness;
    const idleHeadZ =
      (Math.cos(t * 0.53 + 0.6) * 2.4 +
        Math.sin(t * 0.53 * PHI + 2.1) * 1.35 +
        Math.cos(t * 0.53 * SQRT5 + 0.3) * 0.55) *
      liveliness;

    // ------------------------------------------------------------------
    // 5. Speech Prosody Reactivity (energy + positive onset derivative)
    // ------------------------------------------------------------------
    const energyAlpha = expAlpha(dt, isSpeaking ? 18.0 : 9.0);
    this.smoothEnergy += (rawEnergy - this.smoothEnergy) * energyAlpha;

    const rawOnset = isSpeaking ? Math.max(0, (rawEnergy - this.prevSpeechEnergy) / dt) : 0;
    this.prevSpeechEnergy = rawEnergy;
    const onsetNorm = clamp(rawOnset * 0.14, 0, 1.2);
    this.speechOnsetSmooth += (onsetNorm - this.speechOnsetSmooth) * expAlpha(dt, isSpeaking ? 24.0 : 10.0);

    if (isSpeaking) {
      this.speechPhase += dt * (4.6 + this.smoothEnergy * 3.8);
    }

    const speechNodTarget = isSpeaking
      ? (-this.smoothEnergy * 4.2 - this.speechOnsetSmooth * 5.8 + Math.sin(this.speechPhase) * this.smoothEnergy * 3.2) *
        liveliness
      : 0;
    const speechNodY = stepSpring(this.speechNod, speechNodTarget, dt, 16.0, 0.76);

    const speechHeadX = isSpeaking
      ? (Math.sin(this.speechPhase * 0.47 + 0.5) * 4.4 + Math.cos(this.speechPhase * 0.29 * PHI) * 2.0) *
        this.smoothEnergy *
        liveliness
      : 0;
    const speechHeadZ = isSpeaking
      ? Math.cos(this.speechPhase * 0.38) * 3.2 * this.smoothEnergy * liveliness
      : 0;

    const speechBrowLift = isSpeaking
      ? clamp((this.smoothEnergy * 0.24 + this.speechOnsetSmooth * 0.26) * liveliness, 0, 0.55)
      : 0;
    const speechBodyLeanY = isSpeaking
      ? clamp((this.smoothEnergy * 2.6 + this.speechOnsetSmooth * 1.8) * liveliness, 0, 5.2)
      : 0;
    const speechArmBoost = isSpeaking
      ? clamp((this.smoothEnergy * 0.26 + this.speechOnsetSmooth * 0.22) * liveliness, 0, 0.55)
      : 0;

    // ------------------------------------------------------------------
    // Combine Head, Body, Arms, Brows, Micro-Expressions
    // ------------------------------------------------------------------
    const angleX = clamp(idleHeadX + headGazeX + speechHeadX, -30, 30);
    const angleY = clamp(idleHeadY + headGazeY + speechNodY + reactionPitchY, -30, 30);
    const angleZ = clamp(idleHeadZ + headCockZ + speechHeadZ, -30, 30);

    // Asymmetric body weight shifts (lagged head coupling + hip/knee bounce)
    const bodyWeightWave =
      Math.sin(t * 0.41 + 0.8) * 2.8 + Math.sin(t * 0.41 * SQRT2 + 2.4) * 1.5;
    const bodyAngleX = clamp(
      angleX * 0.34 + bodyWeightWave * 0.65 * liveliness,
      -15,
      15
    );
    const bodyAngleZ = clamp(
      -headCockZ * 0.22 +
        (Math.cos(t * 0.47 + 1.2) * 2.2 + Math.sin(t * 0.47 * PHI + 0.4) * 1.1) * liveliness,
      -12,
      12
    );
    const hipKneeBounce =
      (Math.sin(t * 0.92 * SQRT2) * 1.25 + Math.cos(t * 0.92 * PHI + 1.1) * 0.65) * liveliness;
    const bodyAngleY = clamp(
      hipKneeBounce + speechBodyLeanY + (this.activeMood === 'hype' ? Math.sin(t * 3.1) * 1.1 * liveliness : 0),
      -10,
      10
    );

    // Natural arm/elbow breathing arcs
    const armBreathL =
      (Math.sin(t * 0.83) * 0.14 + Math.cos(t * 0.83 * SQRT3 + 0.7) * 0.07) * liveliness +
      speechArmBoost * (0.75 + 0.25 * Math.sin(this.speechPhase * 0.7));
    const armBreathR =
      (Math.sin(t * 0.83 + 1.05) * 0.14 + Math.sin(t * 0.83 * PHI + 1.9) * 0.07) * liveliness +
      speechArmBoost * (0.75 + 0.25 * Math.cos(this.speechPhase * 0.65 + 0.4));
    const armL = clamp(armBreathL, -1, 1);
    const armR = clamp(armBreathR, -1, 1);

    // Brows (mood + curious head-cock asymmetry + speech emphasis + micro-drift)
    const browMicro = Math.sin(t * 0.67 * SQRT2 + 0.3) * 0.05 * liveliness;
    const cockAsym = clamp(headCockZ / 16, -1, 1) * 0.16;
    const browLY = clamp(this.blendBrowY + this.blendBrowAsym * 0.5 + cockAsym + speechBrowLift + browMicro, -1, 1);
    const browRY = clamp(this.blendBrowY - this.blendBrowAsym * 0.5 - cockAsym + speechBrowLift - browMicro * 0.6, -1, 1);
    const browLAngle = clamp(this.blendBrowAngle + cockAsym * 0.35, -1, 1);
    const browRAngle = clamp(this.blendBrowAngle - cockAsym * 0.35, -1, 1);
    const browLForm = clamp(this.blendBrowForm + speechBrowLift * 0.45, -1, 1);
    const browRForm = clamp(this.blendBrowForm + speechBrowLift * 0.45, -1, 1);

    // Subtle playful half-smile & cheek warmth (NEVER touches ParamMouthOpenY!)
    const mouthMicro = Math.sin(t * 0.57 * PHI + 0.6) * 0.06 * liveliness;
    const mouthForm = clamp(this.blendMouthForm + mouthMicro, -1, 1);
    const mouthX = clamp(this.blendMouthX + Math.cos(t * 0.43 * SQRT3) * 0.05 * liveliness, -1, 1);
    const eyeSmile = clamp(
      this.blendEyeSmile + (isSpeaking ? this.smoothEnergy * 0.12 : 0) + Math.sin(t * 0.71) * 0.03,
      0,
      1
    );
    const cheek = clamp(this.blendCheek + Math.sin(t * 0.51) * 0.04, 0, 1);
    const eyeStarry = clamp(this.starryLevel, 0, 1);

    // ------------------------------------------------------------------
    // 6. Crisp Physics3 External Force on Head Turns & Speech Onsets
    // ------------------------------------------------------------------
    if (!this.prevHeadInitialized) {
      this.prevHeadX = angleX;
      this.prevHeadY = angleY;
      this.prevHeadZ = angleZ;
      this.prevHeadInitialized = true;
    }
    const velX = (angleX - this.prevHeadX) / dt;
    const velY = (angleY - this.prevHeadY) / dt;
    const velZ = (angleZ - this.prevHeadZ) / dt;
    this.prevHeadX = angleX;
    this.prevHeadY = angleY;
    this.prevHeadZ = angleZ;

    // Decay transient reaction impulses smoothly
    const impDecay = Math.exp(-dt * 11.0);
    const speechImpulseY = isSpeaking ? this.speechOnsetSmooth * 0.58 * liveliness : 0;
    const speechImpulseX = isSpeaking
      ? Math.sin(this.speechPhase * 0.5) * this.speechOnsetSmooth * 0.35 * liveliness
      : 0;

    const impulseX = clamp(
      (velX * 0.011 + velZ * 0.014) * clamp(liveliness, 0.5, 1.35) + this.reactionImpulseX + speechImpulseX,
      -MAX_IMPULSE,
      MAX_IMPULSE
    );
    const impulseY = clamp(
      velY * 0.013 * clamp(liveliness, 0.5, 1.35) + this.reactionImpulseY + speechImpulseY,
      -MAX_IMPULSE,
      MAX_IMPULSE
    );

    this.reactionImpulseX *= impDecay;
    this.reactionImpulseY *= impDecay;
    if (Math.abs(this.reactionImpulseX) < 1e-4) this.reactionImpulseX = 0;
    if (Math.abs(this.reactionImpulseY) < 1e-4) this.reactionImpulseY = 0;

    const externalForce: PhysicsExternalForce = {
      gravityX: clamp((bodyAngleZ / 12) * 0.12, -MAX_GRAVITY, MAX_GRAVITY),
      gravityY: 0,
      impulseX,
      impulseY,
    };

    // NOTE: ParamMouthOpenY is intentionally omitted so silent mode NEVER flaps the mouth open.
    const params: Partial<Record<ParamId, number>> = {
      ParamAngleX: angleX,
      ParamAngleY: angleY,
      ParamAngleZ: angleZ,
      ParamEyeBallX: eyeBallX,
      ParamEyeBallY: eyeBallY,
      ParamEyeLSmile: eyeSmile,
      ParamEyeRSmile: eyeSmile,
      ParamEyeStarry: eyeStarry,
      ParamBrowLY: browLY,
      ParamBrowRY: browRY,
      ParamBrowLAngle: browLAngle,
      ParamBrowRAngle: browRAngle,
      ParamBrowLForm: browLForm,
      ParamBrowRForm: browRForm,
      ParamMouthForm: mouthForm,
      ParamMouthX: mouthX,
      ParamCheek: cheek,
      ParamBodyAngleX: bodyAngleX,
      ParamBodyAngleY: bodyAngleY,
      ParamBodyAngleZ: bodyAngleZ,
      ParamArmL: armL,
      ParamArmR: armR,
    };

    return {
      params,
      externalForce,
      blinkTrigger,
      activeMood: this.activeMood,
      suggestedExpressionId,
      suggestedExpressionTag,
    };
  }
}

// ---------------------------------------------------------------------------
// Cursor-Pause Ambient Overlay
// ---------------------------------------------------------------------------

interface AmbientOverlayState {
  weight: number;
  elapsed: number;
  saccadeTimer: number;
  saccadeTargetX: number;
  saccadeTargetY: number;
  saccadeX: number;
  saccadeY: number;
  rng: SeededRng;
}

const ambientState: AmbientOverlayState = {
  weight: 0,
  elapsed: 0,
  saccadeTimer: 0.7,
  saccadeTargetX: 0,
  saccadeTargetY: 0,
  saccadeX: 0,
  saccadeY: 0,
  rng: new SeededRng(0xa5a51337),
};

/**
 * Resets internal state for `sampleAmbientOverlay` (useful in tests or mode switches).
 */
export function resetAmbientOverlayState(seed = 0xa5a51337): void {
  ambientState.weight = 0;
  ambientState.elapsed = 0;
  ambientState.saccadeTimer = 0.7;
  ambientState.saccadeTargetX = 0;
  ambientState.saccadeTargetY = 0;
  ambientState.saccadeX = 0;
  ambientState.saccadeY = 0;
  ambientState.rng = new SeededRng(seed);
}

/**
 * Cursor-Pause Ambient Overlay.
 *
 * When the pointer has been stationary for > 0.6s, smoothly fades in subtle
 * micro-saccades, gentle head-tilt drift, and brow life. Smoothly fades back
 * to 0 (and returns `{}`) once the cursor moves again.
 */
export function sampleAmbientOverlay(
  dt: number,
  cursorIdleSec: number
): Partial<Record<ParamId, number>> {
  const safeDt = clamp(Number.isFinite(dt) ? dt : 1 / 60, 1 / 240, 0.1);
  const idle = Number.isFinite(cursorIdleSec) ? Math.max(0, cursorIdleSec) : 0;

  const targetWeight = idle > 0.6 ? smoothstep(0.6, 1.8, idle) : 0;
  const fadeRate = targetWeight > ambientState.weight ? 3.6 : 7.5;
  ambientState.weight += (targetWeight - ambientState.weight) * expAlpha(safeDt, fadeRate);

  if (ambientState.weight < 1e-4 && targetWeight === 0) {
    ambientState.weight = 0;
    return {};
  }

  ambientState.elapsed += safeDt;
  ambientState.saccadeTimer -= safeDt;
  if (ambientState.saccadeTimer <= 0) {
    ambientState.saccadeTimer = ambientState.rng.range(0.55, 1.65);
    ambientState.saccadeTargetX = ambientState.rng.range(-0.14, 0.14);
    ambientState.saccadeTargetY = ambientState.rng.range(-0.08, 0.1);
  }

  const saccadeAlpha = expAlpha(safeDt, 22.0);
  ambientState.saccadeX += (ambientState.saccadeTargetX - ambientState.saccadeX) * saccadeAlpha;
  ambientState.saccadeY += (ambientState.saccadeTargetY - ambientState.saccadeY) * saccadeAlpha;

  const w = clamp(ambientState.weight, 0, 1);
  const t = ambientState.elapsed;

  return {
    ParamAngleX: (Math.sin(t * 0.52) * 1.65 + Math.cos(t * 0.52 * PHI + 0.9) * 0.75) * w,
    ParamAngleY: (Math.sin(t * 0.64 * SQRT2 + 0.4) * 1.15 + Math.cos(t * 0.64 * SQRT3) * 0.5) * w,
    ParamAngleZ: (Math.cos(t * 0.46 + 0.5) * 2.2 + Math.sin(t * 0.46 * PHI + 1.8) * 1.05) * w,
    ParamBodyAngleZ: Math.cos(t * 0.46 + 0.2) * 0.95 * w,
    ParamEyeBallX: clamp(ambientState.saccadeX * w, -0.3, 0.3),
    ParamEyeBallY: clamp(ambientState.saccadeY * w, -0.25, 0.25),
    ParamBrowLY: (Math.sin(t * 0.58 * SQRT2) * 0.08 + Math.cos(t * 0.58 * EULER + 1.1) * 0.04) * w,
    ParamBrowRY: (Math.sin(t * 0.58 * SQRT2 + 0.6) * 0.08 - Math.sin(t * 0.58 * PHI) * 0.03) * w,
  };
}
