/**
 * Ultra-low-cost screen activity sampler for AI Live screen reactivity.
 *
 * Only a *metrics* frame is read every tick (default 48x27 luma), and a JPEG is
 * produced solely when the director decides a real "look" is due. All buffers are
 * reused, so a running sampler allocates nothing per tick.
 *
 * The pure math helpers (`computeLuma`, `computeMotion`, `computeGridActivity`,
 * `computeDHash`, `hammingDistance`) contain no DOM access and are unit-tested.
 */

export const SCREEN_METRIC_WIDTH = 48;
export const SCREEN_METRIC_HEIGHT = 27;

export interface DHash {
  /** Lower 32 bits of the 64-bit average hash. */
  a: number;
  /** Upper 32 bits of the 64-bit average hash. */
  b: number;
}

export interface ScreenMetrics {
  /** Mean absolute luma delta vs the previous metrics frame, 0..1. */
  motion: number;
  /** Mean luma of the current frame, 0..1. */
  brightness: number;
  /** Normalized attention target of the hottest activity cell, -1..1 (left..right). */
  attentionX: number;
  /** Normalized attention target, -1..1 (bottom..top). */
  attentionY: number;
  /** 64-bit average hash of the metrics frame. */
  hash: DHash;
  /** Hamming distance vs the previous metrics frame (0..64). */
  hamming: number;
  /** True when the previous frame exists and differs perceptually. */
  changed: boolean;
}

/** Relative luma of an RGBA buffer (0..1) into a reused float buffer. */
export function computeLuma(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  out?: Float32Array
): Float32Array {
  const count = Math.min(width * height, Math.floor(rgba.length / 4));
  const luma = out && out.length >= count ? out : new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    luma[i] = (rgba[o] * 0.299 + rgba[o + 1] * 0.587 + rgba[o + 2] * 0.114) / 255;
  }
  return luma;
}

/**
 * Mean absolute luma delta between two equally sized frames (0..1).
 * Deltas below `noiseFloor` are ignored so static screens read as zero motion.
 */
export function computeMotion(
  previous: Float32Array | null,
  next: Float32Array,
  noiseFloor = 0.01
): number {
  if (!previous || previous.length !== next.length || next.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < next.length; i++) {
    const delta = Math.abs(next[i] - previous[i]);
    if (delta > noiseFloor) total += delta;
  }
  return total / next.length;
}

/** Mean luma (0..1). */
export function computeBrightness(luma: Float32Array): number {
  if (luma.length === 0) return 0;
  let total = 0;
  for (let i = 0; i < luma.length; i++) total += luma[i];
  return total / luma.length;
}

export interface GridActivity {
  /** Normalized attention target -1..1 (left..right). */
  x: number;
  /** Normalized attention target -1..1 (bottom..top). */
  y: number;
  /** Mean delta of the hottest cell (0..1). */
  energy: number;
}

/**
 * Coarse 4x3 activity grid over the frame delta. The centroid of cell deltas
 * becomes a normalized attention target so the avatar can look where things moved.
 */
export function computeGridActivity(
  previous: Float32Array | null,
  next: Float32Array,
  width: number,
  height: number,
  cols = 4,
  rows = 3
): GridActivity {
  if (!previous || previous.length !== next.length || width <= 0 || height <= 0) {
    return { x: 0, y: 0, energy: 0 };
  }
  const cellW = Math.max(1, Math.floor(width / cols));
  const cellH = Math.max(1, Math.floor(height / rows));
  const sums = new Float32Array(cols * rows);
  const counts = new Float32Array(cols * rows);

  for (let y = 0; y < height; y++) {
    const row = Math.min(rows - 1, Math.floor(y / cellH));
    for (let x = 0; x < width; x++) {
      const col = Math.min(cols - 1, Math.floor(x / cellW));
      const idx = row * cols + col;
      const i = y * width + x;
      sums[idx] += Math.abs(next[i] - previous[i]);
      counts[idx] += 1;
    }
  }

  let total = 0;
  let hottest = 0;
  let wx = 0;
  let wy = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const mean = counts[idx] > 0 ? sums[idx] / counts[idx] : 0;
      if (mean > hottest) hottest = mean;
      if (mean <= 0) continue;
      const cx = ((c + 0.5) / cols) * 2 - 1;
      const cy = 1 - ((r + 0.5) / rows) * 2;
      wx += cx * mean;
      wy += cy * mean;
      total += mean;
    }
  }

  if (total <= 1e-6) return { x: 0, y: 0, energy: 0 };
  return {
    x: Math.max(-1, Math.min(1, wx / total)),
    y: Math.max(-1, Math.min(1, wy / total)),
    energy: Math.max(0, Math.min(1, hottest)),
  };
}

/** 8x8 average hash packaged as two 32-bit halves (64 bits total). */
export function computeDHash(luma: Float32Array, width: number, height: number): DHash {
  const grid = 8;
  const cells = new Float32Array(grid * grid);
  const counts = new Float32Array(grid * grid);
  if (luma.length === 0 || width <= 0 || height <= 0) return { a: 0, b: 0 };

  for (let y = 0; y < height; y++) {
    const gy = Math.min(grid - 1, Math.floor((y / height) * grid));
    for (let x = 0; x < width; x++) {
      const gx = Math.min(grid - 1, Math.floor((x / width) * grid));
      const idx = gy * grid + gx;
      cells[idx] += luma[y * width + x];
      counts[idx] += 1;
    }
  }

  let total = 0;
  for (let i = 0; i < cells.length; i++) {
    if (counts[i] > 0) cells[i] /= counts[i];
    total += cells[i];
  }
  const mean = total / cells.length;

  let a = 0;
  let b = 0;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] <= mean) continue;
    if (i < 32) a = (a | (1 << i)) >>> 0;
    else b = (b | (1 << (i - 32))) >>> 0;
  }
  return { a, b };
}

function popcount32(value: number): number {
  let v = value >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  v = (v + (v >>> 4)) & 0x0f0f0f0f;
  return (v * 0x01010101) >>> 24;
}

/** Hamming distance between two 64-bit average hashes (0..64). */
export function hammingDistance(a: DHash, b: DHash): number {
  return popcount32(a.a ^ b.a) + popcount32(a.b ^ b.b);
}

export interface AnalyzeScreenFrameInput {
  luma: Float32Array;
  previousLuma: Float32Array | null;
  previousHash: DHash | null;
  width: number;
  height: number;
  hashChangeThreshold?: number;
}

export function analyzeScreenFrame(input: AnalyzeScreenFrameInput): ScreenMetrics {
  const { luma, previousLuma, previousHash, width, height } = input;
  const grid = computeGridActivity(previousLuma, luma, width, height);
  const hash = computeDHash(luma, width, height);
  const hamming = previousHash ? hammingDistance(previousHash, hash) : 0;
  const threshold = input.hashChangeThreshold ?? 6;
  return {
    motion: computeMotion(previousLuma, luma),
    brightness: computeBrightness(luma),
    attentionX: grid.x,
    attentionY: grid.y,
    hash,
    hamming,
    changed: previousHash ? hamming >= threshold : false,
  };
}

// ---------------------------------------------------------------------------
// DOM sampler
// ---------------------------------------------------------------------------

export interface ScreenActivitySamplerOptions {
  metricWidth?: number;
  metricHeight?: number;
  /** Requested capture frame rate; we only read frames when sampling anyway. */
  frameRate?: number;
  /** Fired when the user stops sharing from the browser's own UI. */
  onEnded?: () => void;
}

export class ScreenActivitySampler {
  private readonly metricWidth: number;
  private readonly metricHeight: number;
  private readonly frameRate: number;
  private readonly onEnded?: () => void;

  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  private lumaA: Float32Array;
  private lumaB: Float32Array;
  private useB = false;
  private previousLuma: Float32Array | null = null;
  private previousHash: DHash | null = null;
  private endedHandler: (() => void) | null = null;

  constructor(options: ScreenActivitySamplerOptions = {}) {
    this.metricWidth = Math.max(8, Math.floor(options.metricWidth ?? SCREEN_METRIC_WIDTH));
    this.metricHeight = Math.max(8, Math.floor(options.metricHeight ?? SCREEN_METRIC_HEIGHT));
    this.frameRate = Math.max(1, Math.min(5, options.frameRate ?? 1));
    this.onEnded = options.onEnded;
    this.lumaA = new Float32Array(this.metricWidth * this.metricHeight);
    this.lumaB = new Float32Array(this.metricWidth * this.metricHeight);
  }

  public static isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices) &&
      typeof navigator.mediaDevices.getDisplayMedia === 'function'
    );
  }

  public get isActive(): boolean {
    return Boolean(this.stream && this.video);
  }

  public get displayStream(): MediaStream | null {
    return this.stream;
  }

  /** Must be called from a user gesture (browser share picker requirement). */
  public async start(): Promise<boolean> {
    if (this.isActive) return true;
    if (!ScreenActivitySampler.isSupported()) return false;
    if (typeof document === 'undefined') return false;

    const options = {
      video: {
        frameRate: { ideal: this.frameRate, max: this.frameRate + 1 },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
      selfBrowserSurface: 'exclude',
      surfaceSwitching: 'include',
      systemAudio: 'exclude',
    } as DisplayMediaStreamOptions;

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia(options);
    } catch {
      return false;
    }

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.autoplay = true;
    video.srcObject = stream;

    try {
      await video.play();
    } catch {
      // Autoplay can reject before metadata; sampling still works once ready.
    }

    const track = stream.getVideoTracks()[0] ?? null;
    if (track) {
      this.endedHandler = () => {
        this.stop();
        this.onEnded?.();
      };
      track.addEventListener('ended', this.endedHandler);
    }

    const canvas = document.createElement('canvas');
    canvas.width = this.metricWidth;
    canvas.height = this.metricHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    this.stream = stream;
    this.video = video;
    this.ctx = ctx;
    this.previousLuma = null;
    this.previousHash = null;
    this.useB = false;
    return true;
  }

  public stop(): void {
    const track = this.stream?.getVideoTracks()[0] ?? null;
    if (track && this.endedHandler) {
      track.removeEventListener('ended', this.endedHandler);
    }
    this.endedHandler = null;
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        try {
          t.stop();
        } catch {
          // Already stopped
        }
      }
    }
    if (this.video) {
      try {
        this.video.srcObject = null;
      } catch {
        // Ignore teardown races
      }
    }
    this.stream = null;
    this.video = null;
    this.ctx = null;
    this.previousLuma = null;
    this.previousHash = null;
    this.useB = false;
  }

  private isReady(): boolean {
    const video = this.video;
    return Boolean(this.ctx && video && video.readyState >= 2 && video.videoWidth > 0);
  }

  /** Reads one low-res metrics frame. Cheap enough for a 4-5 Hz tick. */
  public sampleMetrics(): ScreenMetrics | null {
    if (!this.isReady()) return null;
    const ctx = this.ctx!;
    const video = this.video!;
    const target = this.useB ? this.lumaB : this.lumaA;
    try {
      ctx.drawImage(video, 0, 0, this.metricWidth, this.metricHeight);
      const data = ctx.getImageData(0, 0, this.metricWidth, this.metricHeight).data;
      computeLuma(data, this.metricWidth, this.metricHeight, target);
    } catch {
      return null;
    }

    const metrics = analyzeScreenFrame({
      luma: target,
      previousLuma: this.previousLuma,
      previousHash: this.previousHash,
      width: this.metricWidth,
      height: this.metricHeight,
    });

    this.previousLuma = target;
    this.previousHash = metrics.hash;
    this.useB = !this.useB;
    return metrics;
  }

  /** Encodes the current frame as base64 JPEG (no `data:` prefix). */
  public captureJpegBase64(maxEdge = 512, quality = 0.62): string | null {
    if (!this.isReady() || typeof document === 'undefined') return null;
    const video = this.video!;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(2, Math.round(video.videoWidth * scale));
    const height = Math.max(2, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, width, height);
    try {
      const url = canvas.toDataURL('image/jpeg', Math.max(0.3, Math.min(0.9, quality)));
      const comma = url.indexOf(',');
      return comma >= 0 ? url.slice(comma + 1) : null;
    } catch {
      return null;
    }
  }
}
