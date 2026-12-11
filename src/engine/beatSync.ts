/**
 * Zero-dependency Web Audio Music Beat-Sync Engine (Nod & Sway)
 *
 * Supports three live audio sources:
 * 1. Tab / System Audio via `getDisplayMedia({ video: true, audio: true })` (video track stopped immediately)
 * 2. Local Audio File / `<audio>` element via `MediaElementAudioSourceNode`
 * 3. Microphone fallback via `getUserMedia({ audio: true })`
 *
 * Analyzes 40–150 Hz low-frequency bass energy with an adaptive moving-average onset detector,
 * tempo-aware refractory cooldown, smooth spring head nod, alternating side sway, and Physics3 impulse.
 */

export type BeatSyncSource = 'tab' | 'file' | 'mic';

export interface BeatSyncConfig {
  /** Onset sensitivity multiplier [0.2 .. 2.0], default 1.0 */
  sensitivity: number;
  /** Motion amplitude multiplier [0.2 .. 1.8], default 1.0 */
  intensity: number;
}

export interface BeatSyncFrame {
  /** Additive Head Pitch Y offset (degrees, negative = dip down on beat) */
  angleY: number;
  /** Additive Head Roll Z offset (degrees, alternates left/right per beat) */
  angleZ: number;
  /** Additive Body Roll Z offset (degrees) */
  bodyAngleZ: number;
  /** Additive Body Yaw X offset (degrees) */
  bodyAngleX: number;
  /** Physics3 lateral impulse [-1.2 .. 1.2] for hair/skirt bounce */
  impulseX: number;
  /** Physics3 vertical impulse [-1.2 .. 1.2] for bass kick bounce */
  impulseY: number;
  /** Live beat pulse envelope [0 .. 1] for UI dot indicator */
  pulse: number;
  /** Normalized instantaneous 40–150 Hz bass level [0 .. 1] */
  bassLevel: number;
  /** Estimated BPM (0 when not yet locked) */
  bpm: number;
  /** True while either actively listening or smoothly decaying back to 0 */
  hasMotion: boolean;
}

export interface BeatSyncStatusSnapshot {
  active: boolean;
  source: BeatSyncSource | null;
  bpm: number;
  pulse: number;
  bassLevel: number;
  error: string | null;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Pure helper: computes normalized average bass energy in the 40–150 Hz band
 * from `AnalyserNode.getByteFrequencyData()` output (`0..255`).
 */
export function computeBassEnergy40To150Hz(
  freqBytes: Uint8Array,
  sampleRate: number,
  fftSize: number
): number {
  if (freqBytes.length === 0 || sampleRate <= 0 || fftSize <= 0) return 0;
  const hzPerBin = sampleRate / fftSize;
  const binStart = clamp(Math.floor(40 / hzPerBin), 1, freqBytes.length - 1);
  const binEnd = clamp(Math.ceil(150 / hzPerBin), binStart, freqBytes.length - 1);
  let sumSq = 0;
  let count = 0;
  for (let i = binStart; i <= binEnd; i++) {
    const norm = freqBytes[i] / 255;
    sumSq += norm * norm;
    count++;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

const HISTORY_LEN = 48; // ~0.8s at 60Hz

/**
 * Pure onset + spring kinematics processor (decoupled from DOM/AudioContext for deterministic unit testing).
 */
export class BeatSyncProcessor {
  private history = new Float32Array(HISTORY_LEN);
  private historyIdx = 0;
  private historyCount = 0;

  private elapsedMs = 0;
  private lastBeatMs = -1000;
  private estimatedIoiMs = 500; // ~120 BPM initial prior
  private lockedBpm = 0;
  private prevBass = 0;
  private smoothBass = 0;

  // Damped spring state for head nod (negative = dip down)
  private nodPos = 0;
  private nodVel = 0;

  // Alternating side sway state
  private swayDir = 1;
  private swayTarget = 0;
  private swayPos = 0;
  private swayVel = 0;

  // Short-lived Physics3 impulse & UI pulse envelope
  private impX = 0;
  private impY = 0;
  private pulse = 0;

  public reset(): void {
    this.history.fill(0);
    this.historyIdx = 0;
    this.historyCount = 0;
    this.elapsedMs = 0;
    this.lastBeatMs = -1000;
    this.estimatedIoiMs = 500;
    this.lockedBpm = 0;
    this.prevBass = 0;
    this.smoothBass = 0;
    this.swayTarget = 0;
  }

  public clearMotionImmediately(): void {
    this.reset();
    this.nodPos = 0;
    this.nodVel = 0;
    this.swayPos = 0;
    this.swayVel = 0;
    this.impX = 0;
    this.impY = 0;
    this.pulse = 0;
  }

  /**
   * Advances onset detection and spring kinematics by one frame.
   * When `active` is false, `bassEnergy` is ignored and all motion smoothly decays to 0.
   */
  public step(
    dtRaw: number,
    bassEnergy: number,
    active: boolean,
    config: BeatSyncConfig
  ): BeatSyncFrame {
    const dt = clamp(dtRaw, 0.001, 0.05);
    this.elapsedMs += dt * 1000;

    const sens = clamp(config.sensitivity, 0.2, 2.0);
    const inten = clamp(config.intensity, 0.2, 1.8);

    let beatTriggered = false;
    let beatStrength = 0;

    if (active) {
      const clampedBass = clamp(bassEnergy, 0, 1);
      // Fast attack, moderate release envelope so bass transients stay crisp
      const envAlpha = clampedBass > this.smoothBass ? 0.55 : 0.22;
      this.smoothBass += (clampedBass - this.smoothBass) * envAlpha;

      // Compute adaptive local mean & std before inserting current frame
      let mean = 0;
      let std = 0;
      if (this.historyCount >= 6) {
        for (let i = 0; i < this.historyCount; i++) mean += this.history[i];
        mean /= this.historyCount;
        let varSum = 0;
        for (let i = 0; i < this.historyCount; i++) {
          const d = this.history[i] - mean;
          varSum += d * d;
        }
        std = Math.sqrt(varSum / this.historyCount);
      }

      // Push into ring buffer
      this.history[this.historyIdx] = clampedBass;
      this.historyIdx = (this.historyIdx + 1) % HISTORY_LEN;
      if (this.historyCount < HISTORY_LEN) this.historyCount++;

      // Adaptive onset threshold scaled by sensitivity (higher sensitivity => lower threshold)
      const ratioMult = clamp(1.36 - (sens - 1.0) * 0.24, 1.08, 1.65);
      const noiseFloor = clamp(0.16 - (sens - 1.0) * 0.055, 0.07, 0.24);
      const threshold = Math.max(noiseFloor, mean * ratioMult + std * (0.62 / Math.sqrt(sens)));

      const timeSinceBeat = this.elapsedMs - this.lastBeatMs;
      const cooldownMs = clamp(this.estimatedIoiMs * 0.54, 220, 420);
      const isRisingEdge = clampedBass > this.prevBass * 1.02;

      if (
        this.historyCount >= 8 &&
        timeSinceBeat >= cooldownMs &&
        clampedBass >= threshold &&
        isRisingEdge
      ) {
        beatTriggered = true;
        // Update smoothed tempo estimate when IOI is within musical range (60–220 BPM)
        if (timeSinceBeat >= 260 && timeSinceBeat <= 1050) {
          this.estimatedIoiMs = this.estimatedIoiMs * 0.72 + timeSinceBeat * 0.28;
          this.lockedBpm = Math.round(60000 / this.estimatedIoiMs);
        } else if (timeSinceBeat > 1600) {
          // Reset tempo lock after long silence
          this.lockedBpm = 0;
        }
        this.lastBeatMs = this.elapsedMs;

        const excess = (clampedBass - threshold) / Math.max(0.08, 1 - threshold);
        beatStrength = clamp(0.45 + excess * 0.95, 0.4, 1.0);
      }

      this.prevBass = clampedBass;

      if (beatTriggered) {
        // 1. Head nod downward impulse (negative Pitch Y)
        this.nodVel -= (58 + 46 * beatStrength) * inten;
        // 2. Alternate side sway direction on each beat
        this.swayDir = -this.swayDir;
        this.swayTarget = this.swayDir * (0.55 + 0.45 * beatStrength) * inten;
        this.swayVel += this.swayDir * (2.6 + 2.2 * beatStrength) * inten;
        // 3. Physics3 impulse on strong beats so hair & skirt bounce with the bass
        const strongBoost = beatStrength >= 0.58 ? beatStrength : beatStrength * 0.55;
        this.impX = clamp(this.impX + this.swayDir * strongBoost * 0.62 * inten, -1.25, 1.25);
        this.impY = clamp(this.impY + strongBoost * 0.72 * inten, -1.25, 1.25);
        // 4. UI live beat pulse
        this.pulse = 1.0;
      }

      // Gently relax sway target back toward center if music pauses (> 1.4s without beat)
      if (this.elapsedMs - this.lastBeatMs > 1400) {
        this.swayTarget *= Math.exp(-3.2 * dt);
        if (this.elapsedMs - this.lastBeatMs > 2600) {
          this.lockedBpm = 0;
        }
      }
    } else {
      // Smoothly decay everything back to 0 when stopped
      const decay = Math.exp(-6.5 * dt);
      this.smoothBass *= decay;
      this.swayTarget *= decay;
      this.prevBass = 0;
      this.lockedBpm = 0;
    }

    // Integrate Head Nod spring (critically-damped crisp dip + smooth recovery)
    const nodK = active ? 95 : 85;
    const nodD = active ? 15.5 : 17.0;
    const nodAcc = -nodK * this.nodPos - nodD * this.nodVel;
    this.nodVel += nodAcc * dt;
    this.nodPos += this.nodVel * dt;
    this.nodPos = clamp(this.nodPos, -13.5, 6.0);

    // Integrate Alternating Side Sway spring
    const swayK = active ? 32 : 42;
    const swayD = active ? 7.8 : 11.5;
    const swayAcc = swayK * (this.swayTarget - this.swayPos) - swayD * this.swayVel;
    this.swayVel += swayAcc * dt;
    this.swayPos += this.swayVel * dt;
    this.swayPos = clamp(this.swayPos, -1.6, 1.6);

    // Exponential decay for Physics3 impulses & UI pulse
    const impDecay = Math.exp(-11.5 * dt);
    this.impX *= impDecay;
    this.impY *= impDecay;
    this.pulse *= Math.exp(-7.8 * dt);

    // Snap microscopic residuals to exact 0 when inactive
    if (!active) {
      if (Math.abs(this.nodPos) < 0.008 && Math.abs(this.nodVel) < 0.02) {
        this.nodPos = 0;
        this.nodVel = 0;
      }
      if (Math.abs(this.swayPos) < 0.004 && Math.abs(this.swayVel) < 0.01) {
        this.swayPos = 0;
        this.swayVel = 0;
      }
      if (Math.abs(this.impX) < 0.004) this.impX = 0;
      if (Math.abs(this.impY) < 0.004) this.impY = 0;
      if (this.pulse < 0.005) this.pulse = 0;
    }

    const angleY = this.nodPos;
    const angleZ = this.swayPos * 6.8;
    const bodyAngleZ = this.swayPos * 3.1;
    const bodyAngleX = this.swayPos * 2.0;
    const hasMotion =
      active ||
      Math.abs(angleY) > 0.01 ||
      Math.abs(angleZ) > 0.01 ||
      Math.abs(this.impX) > 0.005 ||
      Math.abs(this.impY) > 0.005;

    return {
      angleY,
      angleZ,
      bodyAngleZ,
      bodyAngleX,
      impulseX: this.impX,
      impulseY: this.impY,
      pulse: this.pulse,
      bassLevel: this.smoothBass,
      bpm: this.lockedBpm,
      hasMotion,
    };
  }
}

// Cache MediaElementAudioSourceNode per HTMLAudioElement (Web Audio only allows creating it once per element)
const mediaElementSourceCache = new WeakMap<
  HTMLAudioElement,
  { ctx: AudioContext; node: MediaElementAudioSourceNode }
>();

/**
 * Full Web Audio Beat-Sync Engine managing live Tab/System audio, Local Audio element, or Microphone capture.
 */
export class BeatSyncEngine {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: AudioNode | null = null;
  private mediaStream: MediaStream | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
  private processor = new BeatSyncProcessor();

  private active = false;
  private source: BeatSyncSource | null = null;
  private error: string | null = null;
  private config: BeatSyncConfig = { sensitivity: 1.0, intensity: 1.0 };
  private onStatusChange: ((status: BeatSyncStatusSnapshot) => void) | null = null;

  public setOnStatusChange(cb: ((status: BeatSyncStatusSnapshot) => void) | null): void {
    this.onStatusChange = cb;
  }

  public setConfig(patch: Partial<BeatSyncConfig>): void {
    this.config = {
      sensitivity:
        patch.sensitivity !== undefined
          ? clamp(patch.sensitivity, 0.2, 2.0)
          : this.config.sensitivity,
      intensity:
        patch.intensity !== undefined
          ? clamp(patch.intensity, 0.2, 1.8)
          : this.config.intensity,
    };
  }

  public getConfig(): BeatSyncConfig {
    return { ...this.config };
  }

  public isActive(): boolean {
    return this.active;
  }

  public getStatus(): BeatSyncStatusSnapshot {
    return {
      active: this.active,
      source: this.source,
      bpm: 0,
      pulse: 0,
      bassLevel: 0,
      error: this.error,
    };
  }

  private emitStatus(bpm = 0, pulse = 0, bassLevel = 0): void {
    this.onStatusChange?.({
      active: this.active,
      source: this.source,
      bpm,
      pulse,
      bassLevel,
      error: this.error,
    });
  }

  private ensureContext(): { ctx: AudioContext; analyser: AnalyserNode } {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx();
    }
    if (!this.analyser) {
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.35;
      this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    }
    return { ctx: this.audioCtx, analyser: this.analyser };
  }

  private disconnectCurrentSource(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore already disconnected node
      }
      // If a cached MediaElementAudioSourceNode was detached, reconnect it directly to destination
      // so the <audio> element continues playing audible BGM normally!
      if (this.source === 'file' && this.audioCtx && this.audioCtx.state !== 'closed') {
        try {
          this.sourceNode.connect(this.audioCtx.destination);
        } catch {
          // Ignore reconnect failure
        }
      }
      this.sourceNode = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.onended = null;
        try {
          track.stop();
        } catch {
          // Ignore
        }
      }
      this.mediaStream = null;
    }
  }

  /**
   * Capture live browser tab / system audio (e.g. YouTube Music tab) via getDisplayMedia.
   * Immediately stops and discards the video track; routes only audio into AnalyserNode.
   */
  public async startTabAudio(): Promise<boolean> {
    this.stop();
    this.error = null;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      this.error = 'tab_unsupported';
      this.emitStatus();
      return false;
    }

    try {
      const displayOpts = {
        video: true,
        audio: {
          suppressLocalAudioPlayback: false,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        systemAudio: 'include',
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
      } as DisplayMediaStreamOptions;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getDisplayMedia(displayOpts);
      } catch (innerErr) {
        const innerName = innerErr instanceof Error ? innerErr.name : '';
        if (innerName === 'NotAllowedError' || innerName === 'AbortError') throw innerErr;
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      }

      // Immediately stop & discard all video tracks — we only need audio
      for (const videoTrack of stream.getVideoTracks()) {
        videoTrack.stop();
        stream.removeTrack(videoTrack);
      }

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        this.error = 'no_audio_track';
        this.emitStatus();
        return false;
      }

      const { ctx, analyser } = this.ensureContext();
      if (ctx.state === 'suspended') await ctx.resume();

      const src = ctx.createMediaStreamSource(stream);
      src.connect(analyser); // Do NOT connect to destination (prevents tab audio echo)

      this.mediaStream = stream;
      this.sourceNode = src;
      this.source = 'tab';
      this.active = true;
      this.processor.reset();

      audioTracks[0].onended = () => {
        if (this.mediaStream === stream) {
          this.stop();
        }
      };

      this.emitStatus();
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      this.error = name === 'NotAllowedError' || name === 'AbortError' ? 'cancelled' : 'capture_failed';
      this.emitStatus();
      return false;
    }
  }

  /**
   * Fallback: capture live microphone input into AnalyserNode.
   */
  public async startMicrophone(): Promise<boolean> {
    this.stop();
    this.error = null;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      this.error = 'mic_unsupported';
      this.emitStatus();
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const { ctx, analyser } = this.ensureContext();
      if (ctx.state === 'suspended') await ctx.resume();

      const src = ctx.createMediaStreamSource(stream);
      src.connect(analyser);

      this.mediaStream = stream;
      this.sourceNode = src;
      this.source = 'mic';
      this.active = true;
      this.processor.reset();

      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.onended = () => {
          if (this.mediaStream === stream) this.stop();
        };
      }

      this.emitStatus();
      return true;
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      this.error = name === 'NotAllowedError' ? 'cancelled' : 'capture_failed';
      this.emitStatus();
      return false;
    }
  }

  /**
   * Fallback: sync directly to a local audio file played through the Studio's `<audio>` element.
   */
  public async startAudioElement(audioEl: HTMLAudioElement): Promise<boolean> {
    this.stop();
    this.error = null;

    try {
      const existing = mediaElementSourceCache.get(audioEl);
      let ctx: AudioContext;
      let src: MediaElementAudioSourceNode;

      if (existing && existing.ctx.state !== 'closed') {
        ctx = existing.ctx;
        this.audioCtx = ctx;
        if (!this.analyser) {
          this.analyser = ctx.createAnalyser();
          this.analyser.fftSize = 2048;
          this.analyser.smoothingTimeConstant = 0.35;
          this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
        }
        src = existing.node;
        try {
          src.disconnect();
        } catch {
          // Ignore
        }
      } else {
        const created = this.ensureContext();
        ctx = created.ctx;
        src = ctx.createMediaElementSource(audioEl);
        mediaElementSourceCache.set(audioEl, { ctx, node: src });
      }

      if (ctx.state === 'suspended') await ctx.resume();

      src.connect(this.analyser!);
      this.analyser!.connect(ctx.destination);

      this.sourceNode = src;
      this.source = 'file';
      this.active = true;
      this.processor.reset();
      this.emitStatus();
      return true;
    } catch {
      this.error = 'capture_failed';
      this.emitStatus();
      return false;
    }
  }

  public stop(): void {
    const wasActive = this.active;
    this.disconnectCurrentSource();
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // Ignore
      }
    }
    this.active = false;
    this.source = null;
    if (wasActive) {
      this.emitStatus(0, 0, 0);
    }
  }

  /**
   * Called once per animation frame in App.tsx.
   * Smoothly decays back to 0 when stopped (zero allocations in steady state).
   */
  public step(dt: number): BeatSyncFrame {
    let bassEnergy = 0;
    if (this.active && this.analyser && this.audioCtx && this.freqData.length > 0) {
      this.analyser.getByteFrequencyData(this.freqData);
      bassEnergy = computeBassEnergy40To150Hz(
        this.freqData,
        this.audioCtx.sampleRate,
        this.analyser.fftSize
      );
    }
    return this.processor.step(dt, bassEnergy, this.active, this.config);
  }

  public dispose(): void {
    this.stop();
    this.processor.clearMotionImmediately();
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      void this.audioCtx.close().catch(() => {});
    }
    this.audioCtx = null;
    this.analyser = null;
  }
}
