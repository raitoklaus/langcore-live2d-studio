import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { PNG } from 'pngjs';
import {
  alphaBounds,
  assertSourcesExist,
  clamp,
  createEmpty,
  extractLayerAlpha,
  hasNativeAlpha,
  interpPiecewise,
  loadRequiredPng,
  smoothstep,
} from '../rigkit/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DEFAULT_MAIN_REPO = 'C:\\Users\\ThinkPad\\Documents\\Antigravity\\langcore-live2d-studio';

// Full-body logical canvas 864x1728 (extending downward from 864x1152 while keeping ALL top
// 864x1152 coordinates 100% identical!). Every HD part PNG is emitted at exact 2x Retina (1728x3456),
// and a companion 1x Mobile Lite pack (axia-aoi-lite) is emitted automatically in the same run.
const LOGICAL_W = 864;
const LOGICAL_H = 1728;
const SRC_LOGICAL_H = 1152;
const SCALE = 2;
const W = LOGICAL_W * SCALE; // 1728
const H = LOGICAL_H * SCALE; // 3456
const SRC_H = SRC_LOGICAL_H * SCALE; // 2304

const PACK_ID = 'axia-aoi';
const LITE_PACK_ID = 'axia-aoi-lite';

const SRC_DIR =
  process.env.AXIA_AOI_SRC_DIR ||
  (fs.existsSync(path.join(REPO_ROOT, 'assets-src', 'axia-aoi-2x'))
    ? path.join(REPO_ROOT, 'assets-src', 'axia-aoi-2x')
    : path.join(DEFAULT_MAIN_REPO, 'assets-src', 'axia-aoi-2x'));

const REF_PNG_PATH =
  process.env.AXIA_AOI_REF_PNG ||
  (fs.existsSync(path.join(REPO_ROOT, 'Axia Aoi.png'))
    ? path.join(REPO_ROOT, 'Axia Aoi.png')
    : path.join(DEFAULT_MAIN_REPO, 'Axia Aoi.png'));

const TARGET_DIR = path.join(REPO_ROOT, 'public', 'characters', PACK_ID);
const LITE_TARGET_DIR = path.join(REPO_ROOT, 'public', 'characters', LITE_PACK_ID);
const SANITY_PATH = path.join(SRC_DIR, 'sanity_composite_2x.png');

const REQUIRED_SHEETS = [
  'master_front.png',
  'sheet_face_clean.png',
  'sheet_back_hair.png',
  'sheet_front_hair.png',
  'sheet_body_nohair.png',
  'sheet_expr_happy_open.png',
  'sheet_expr_pout_starry.png',
];

assertSourcesExist(SRC_DIR, REQUIRED_SHEETS);
if (!fs.existsSync(REF_PNG_PATH)) {
  throw new Error(`Missing full-body reference PNG: ${REF_PNG_PATH} (set AXIA_AOI_REF_PNG to override)`);
}

// ---------- Resampling & Alpha Hygiene Helpers ----------

function cubicW(t) {
  const a = -0.5;
  const x = Math.abs(t);
  if (x <= 1) return (a + 2) * x * x * x - (a + 3) * x * x + 1;
  if (x < 2) return a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a;
  return 0;
}

/**
 * Resamples any 3:4 NB3 sheet (e.g. 1752x2336) cleanly into the top 1728x2304 region of our
 * full-body 1728x3456 2x canvas using premultiplied-alpha Catmull-Rom bicubic filtering.
 */
function normalizeSheetTo2x(rawPng, label) {
  const rgba = extractLayerAlpha(rawPng, { mode: 'native', label });
  const ratio = rgba.width / rgba.height;
  if (Math.abs(ratio - 0.75) > 0.01) {
    throw new Error(`${label}: expected 3:4 aspect ratio, got ${rgba.width}x${rgba.height}`);
  }
  const out = createEmpty(W, H);
  if (rgba.width === W && rgba.height === SRC_H) {
    rgba.data.copy(out.data, 0, 0, W * SRC_H * 4);
  } else {
    const SW = rgba.width;
    const SH = rgba.height;
    const scaleX = SW / W;
    const scaleY = SH / SRC_H;
    for (let dy = 0; dy < SRC_H; dy++) {
      const fy = (dy + 0.5) * scaleY - 0.5;
      const iy = Math.floor(fy);
      const wy = [cubicW(fy - (iy - 1)), cubicW(fy - iy), cubicW(fy - (iy + 1)), cubicW(fy - (iy + 2))];
      for (let dx = 0; dx < W; dx++) {
        const fx = (dx + 0.5) * scaleX - 0.5;
        const ix = Math.floor(fx);
        let pr = 0, pg = 0, pb = 0, pa = 0;
        for (let j = 0; j < 4; j++) {
          const sy = clamp(iy - 1 + j, 0, SH - 1);
          const wj = wy[j];
          for (let k = 0; k < 4; k++) {
            const sx = clamp(ix - 1 + k, 0, SW - 1);
            const w = wj * cubicW(fx - (ix - 1 + k));
            const si = (sy * SW + sx) * 4;
            const sa = rgba.data[si + 3] / 255;
            pa += sa * w;
            pr += rgba.data[si] * sa * w;
            pg += rgba.data[si + 1] * sa * w;
            pb += rgba.data[si + 2] * sa * w;
          }
        }
        const a = clamp(pa, 0, 1);
        if (a > 0.004) {
          const oi = (dy * W + dx) * 4;
          out.data[oi] = clamp(Math.round(pr / a), 0, 255);
          out.data[oi + 1] = clamp(Math.round(pg / a), 0, 255);
          out.data[oi + 2] = clamp(Math.round(pb / a), 0, 255);
          out.data[oi + 3] = clamp(Math.round(a * 255), 0, 255);
        }
      }
    }
  }
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3] === 0) {
      out.data[i] = 0;
      out.data[i + 1] = 0;
      out.data[i + 2] = 0;
    }
  }
  return out;
}

/**
 * Un-premultiplies white-background anti-aliasing on Axia Aoi.png (RGB on pure white 255,255,255)
 * via exterior flood-fill + dark-ink edge un-premultiplication so there is ZERO white halo on dark
 * studio backgrounds, then bicubic-resamples into 2x 1728x3456 space aligned to sheet_body_nohair.png.
 */
function loadAndAlignFullBodyRef(refPath) {
  const raw = PNG.sync.read(fs.readFileSync(refPath));
  const RW = raw.width;
  const RH = raw.height;
  const unmatte = new PNG({ width: RW, height: RH });
  raw.data.copy(unmatte.data);

  // 1) Flood-fill exterior pure/near-white background from all 4 image edges (never touches interior highlights!)
  const isBg = new Uint8Array(RW * RH);
  const queue = new Int32Array(RW * RH);
  let qh = 0, qt = 0;
  function trySeed(x, y) {
    const idx = y * RW + x;
    if (isBg[idx]) return;
    const i = idx * 4;
    if (raw.data[i] >= 246 && raw.data[i + 1] >= 246 && raw.data[i + 2] >= 246) {
      isBg[idx] = 1;
      queue[qt++] = idx;
    }
  }
  for (let x = 0; x < RW; x++) { trySeed(x, 0); trySeed(x, RH - 1); }
  for (let y = 0; y < RH; y++) { trySeed(0, y); trySeed(RW - 1, y); }
  while (qh < qt) {
    const cur = queue[qh++];
    const cx = cur % RW, cy = (cur - cx) / RW;
    if (cx > 0) trySeed(cx - 1, cy);
    if (cx + 1 < RW) trySeed(cx + 1, cy);
    if (cy > 0) trySeed(cx, cy - 1);
    if (cy + 1 < RH) trySeed(cx, cy + 1);
  }

  // Zero out exterior white pixels
  for (let idx = 0; idx < RW * RH; idx++) {
    if (isBg[idx]) {
      const i = idx * 4;
      unmatte.data[i] = 0;
      unmatte.data[i + 1] = 0;
      unmatte.data[i + 2] = 0;
      unmatte.data[i + 3] = 0;
    }
  }

  // 2) Compute exterior border band (within 3px of isBg) and un-premultiply white AA against (255,255,255)
  const borderDist = new Uint8Array(RW * RH).fill(255);
  let bqh = 0, bqt = 0;
  for (let idx = 0; idx < RW * RH; idx++) {
    if (isBg[idx]) {
      borderDist[idx] = 0;
      queue[bqt++] = idx;
    }
  }
  while (bqh < bqt) {
    const cur = queue[bqh++];
    const d = borderDist[cur];
    if (d >= 3) continue;
    const cx = cur % RW, cy = (cur - cx) / RW;
    const neighbors = [
      cx > 0 ? cur - 1 : -1,
      cx + 1 < RW ? cur + 1 : -1,
      cy > 0 ? cur - RW : -1,
      cy + 1 < RH ? cur + RW : -1,
    ];
    for (const ni of neighbors) {
      if (ni >= 0 && borderDist[ni] > d + 1) {
        borderDist[ni] = d + 1;
        queue[bqt++] = ni;
      }
    }
  }

  for (let y = 1; y < RH - 1; y++) {
    for (let x = 1; x < RW - 1; x++) {
      const idx = y * RW + x;
      const d = borderDist[idx];
      if (d === 0 || d > 3) continue;
      const i = idx * 4;
      const r = raw.data[i], g = raw.data[i + 1], b = raw.data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      // Only un-matte pixels that are blended toward white (lum > 48 on the dark-ink exterior silhouette)
      if (lum <= 48) continue;

      // Sample nearest deep interior pixel (borderDist >= 3 & darkest) to estimate true foreground ink color F
      let fr = 14, fg = 7, fb = 14, bestLum = 999;
      for (let dy = -3; dy <= 3; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= RW || ny < 0 || ny >= RH) continue;
          const nidx = ny * RW + nx;
          if (borderDist[nidx] < 3) continue;
          const ni = nidx * 4;
          const nl = 0.299 * raw.data[ni] + 0.587 * raw.data[ni + 1] + 0.114 * raw.data[ni + 2];
          if (nl < bestLum) {
            bestLum = nl;
            fr = raw.data[ni];
            fg = raw.data[ni + 1];
            fb = raw.data[ni + 2];
          }
        }
      }
      const fLum = 0.299 * fr + 0.587 * fg + 0.114 * fb;
      if (fLum < 120) {
        // C = a * F + (1 - a) * 255  =>  a = (255 - lum(C)) / (255 - lum(F))
        const a = clamp((255 - lum) / Math.max(1, 255 - fLum), 0, 1);
        if (a < 0.03) {
          unmatte.data[i] = 0; unmatte.data[i + 1] = 0; unmatte.data[i + 2] = 0; unmatte.data[i + 3] = 0;
        } else {
          // Un-premultiply RGB cleanly back to true ink/foreground color (eliminates 100% of white fringe!)
          const ur = clamp(Math.round((r - (1 - a) * 255) / a), 0, 255);
          const ug = clamp(Math.round((g - (1 - a) * 255) / a), 0, 255);
          const ub = clamp(Math.round((b - (1 - a) * 255) / a), 0, 255);
          unmatte.data[i] = Math.round(ur * 0.5 + fr * 0.5);
          unmatte.data[i + 1] = Math.round(ug * 0.5 + fg * 0.5);
          unmatte.data[i + 2] = Math.round(ub * 0.5 + fb * 0.5);
          unmatte.data[i + 3] = clamp(Math.round(a * 255), 0, 255);
        }
      }
    }
  }

  // 3) Resample lower body region (y2x = 1960..3455) into exact 2x 1728x3456 space using measured fit:
  //    s = 1.438, cxRef = 830.5 -> cx2x = 864.25, dy = -189 (RMSE = 0.79px in 2x = 0.39 logical px!)
  const REF_SCALE = 1.438;
  const REF_CX = 830.5;
  const TARGET_CX = 864.25;
  const REF_DY = -189.0;

  const aligned = createEmpty(W, H);
  const yStart = 1960;
  const yEnd = Math.min(H - 1, Math.ceil(REF_DY + RH * REF_SCALE));
  const xStart = 440;
  const xEnd = 1288;

  for (let dy = yStart; dy <= yEnd; dy++) {
    const fy = (dy - REF_DY) / REF_SCALE;
    if (fy < 1 || fy >= RH - 2) continue;
    const iy = Math.floor(fy);
    const wy = [cubicW(fy - (iy - 1)), cubicW(fy - iy), cubicW(fy - (iy + 1)), cubicW(fy - (iy + 2))];
    for (let dx = xStart; dx <= xEnd; dx++) {
      const fx = REF_CX + (dx - TARGET_CX) / REF_SCALE;
      if (fx < 1 || fx >= RW - 2) continue;
      const ix = Math.floor(fx);
      let pr = 0, pg = 0, pb = 0, pa = 0;
      for (let j = 0; j < 4; j++) {
        const sy = clamp(iy - 1 + j, 0, RH - 1);
        const wj = wy[j];
        for (let k = 0; k < 4; k++) {
          const sx = clamp(ix - 1 + k, 0, RW - 1);
          const w = wj * cubicW(fx - (ix - 1 + k));
          const si = (sy * RW + sx) * 4;
          const sa = unmatte.data[si + 3] / 255;
          pa += sa * w;
          pr += unmatte.data[si] * sa * w;
          pg += unmatte.data[si + 1] * sa * w;
          pb += unmatte.data[si + 2] * sa * w;
        }
      }
      const a = clamp(pa, 0, 1);
      if (a > 0.008) {
        const oi = (dy * W + dx) * 4;
        let rr = clamp(Math.round(pr / a), 0, 255);
        let rg = clamp(Math.round(pg / a), 0, 255);
        let rb = clamp(Math.round(pb / a), 0, 255);
        // Subtle 3-unit stocking tone match so ref (69,56,74) matches sheet_body_nohair (66,53,69) seamlessly!
        const lum = 0.299 * rr + 0.587 * rg + 0.114 * rb;
        if (lum > 35 && lum < 95 && rb - rr < 25) {
          rr = clamp(rr - 3, 0, 255);
          rg = clamp(rg - 3, 0, 255);
          rb = clamp(rb - 5, 0, 255);
        }
        aligned.data[oi] = rr;
        aligned.data[oi + 1] = rg;
        aligned.data[oi + 2] = rb;
        aligned.data[oi + 3] = clamp(Math.round(a * 255), 0, 255);
      }
    }
  }
  return aligned;
}

const masterRaw = loadRequiredPng(SRC_DIR, 'master_front.png');
const faceRaw = loadRequiredPng(SRC_DIR, 'sheet_face_clean.png');
const bhairRaw = loadRequiredPng(SRC_DIR, 'sheet_back_hair.png');
const fhairRaw = loadRequiredPng(SRC_DIR, 'sheet_front_hair.png');
const bodyRaw = loadRequiredPng(SRC_DIR, 'sheet_body_nohair.png');
const happyRaw = loadRequiredPng(SRC_DIR, 'sheet_expr_happy_open.png');
const poutRaw = loadRequiredPng(SRC_DIR, 'sheet_expr_pout_starry.png');

const master = normalizeSheetTo2x(masterRaw, 'master_front.png');
const faceClean = normalizeSheetTo2x(faceRaw, 'sheet_face_clean.png');
const backHairSrc = normalizeSheetTo2x(bhairRaw, 'sheet_back_hair.png');
const frontHairAll = normalizeSheetTo2x(fhairRaw, 'sheet_front_hair.png');
const cleanBody = normalizeSheetTo2x(bodyRaw, 'sheet_body_nohair.png');
const happySheet = normalizeSheetTo2x(happyRaw, 'sheet_expr_happy_open.png');
const poutSheet = normalizeSheetTo2x(poutRaw, 'sheet_expr_pout_starry.png');

// Optional 2x RGBA extras (expression FX overlays, swappable arm poses, & dedicated NB3 clothing/hair layers)
const EXTRAS_DIR = path.join(SRC_DIR, 'extras');
function loadOptionalExtra(filename) {
  const full = path.join(EXTRAS_DIR, filename);
  if (!fs.existsSync(full)) return null;
  const raw = PNG.sync.read(fs.readFileSync(full));
  return normalizeSheetTo2x(raw, `extras/${filename}`);
}
function loadAndAlignNativeFullBody(fullPath) {
  const raw = PNG.sync.read(fs.readFileSync(fullPath));
  const rgba = extractLayerAlpha(raw, { mode: 'native', label: 'extras/body_full_nohair.png' });
  const RW = rgba.width;
  const RH = rgba.height;
  // Exact fit to sheet_body_nohair.png thighs (bCuff2x=2099.8, fCuffY=1489, scale=1.542, cx=875.5->864.0)
  const REF_SCALE = 1.542;
  const REF_CX = 875.5;
  const TARGET_CX = 864.0;
  const REF_DY = -196.2;

  const aligned = createEmpty(W, H);
  const yStart = 1960;
  const yEnd = Math.min(H - 1, Math.ceil(REF_DY + RH * REF_SCALE));
  const xStart = 440;
  const xEnd = 1288;

  for (let dy = yStart; dy <= yEnd; dy++) {
    const fy = (dy - REF_DY) / REF_SCALE;
    if (fy < 1 || fy >= RH - 2) continue;
    const iy = Math.floor(fy);
    const wy = [cubicW(fy - (iy - 1)), cubicW(fy - iy), cubicW(fy - (iy + 1)), cubicW(fy - (iy + 2))];
    for (let dx = xStart; dx <= xEnd; dx++) {
      const fx = REF_CX + (dx - TARGET_CX) / REF_SCALE;
      if (fx < 1 || fx >= RW - 2) continue;
      const ix = Math.floor(fx);
      let pr = 0, pg = 0, pb = 0, pa = 0;
      for (let j = 0; j < 4; j++) {
        const sy = clamp(iy - 1 + j, 0, RH - 1);
        const wj = wy[j];
        for (let k = 0; k < 4; k++) {
          const sx = clamp(ix - 1 + k, 0, RW - 1);
          const w = wj * cubicW(fx - (ix - 1 + k));
          const si = (sy * RW + sx) * 4;
          const sa = rgba.data[si + 3] / 255;
          pa += sa * w;
          pr += rgba.data[si] * sa * w;
          pg += rgba.data[si + 1] * sa * w;
          pb += rgba.data[si + 2] * sa * w;
        }
      }
      const a = clamp(pa, 0, 1);
      if (a > 0.008) {
        const oi = (dy * W + dx) * 4;
        aligned.data[oi] = clamp(Math.round(pr / a), 0, 255);
        aligned.data[oi + 1] = clamp(Math.round(pg / a), 0, 255);
        aligned.data[oi + 2] = clamp(Math.round(pb / a), 0, 255);
        aligned.data[oi + 3] = clamp(Math.round(a * 255), 0, 255);
      }
    }
  }
  return aligned;
}

const bodyFullExtraPath = path.join(EXTRAS_DIR, 'body_full_nohair.png');
const alignedFullBodyRef = fs.existsSync(bodyFullExtraPath)
  ? loadAndAlignNativeFullBody(bodyFullExtraPath)
  : loadAndAlignFullBodyRef(REF_PNG_PATH);

const fxBlush = loadOptionalExtra('fx_blush.png');
const fxShock = loadOptionalExtra('fx_shock.png');
const fxSparkle = loadOptionalExtra('fx_sparkle.png');
const fxAnger = loadOptionalExtra('fx_anger.png');
const poseCheer = loadOptionalExtra('pose_cheer.png');
const poseMic = loadOptionalExtra('pose_mic.png');
const poseThink = loadOptionalExtra('pose_think.png');
const collarFrontExtra = loadOptionalExtra('collar_front.png');
const blouseCleanExtra = loadOptionalExtra('blouse_clean.png');
const skirtCleanExtra = loadOptionalExtra('skirt_clean.png');
const neckChestCleanExtra = loadOptionalExtra('neck_chest_clean.png');
const armsCleanExtra = loadOptionalExtra('arms_clean.png');
const hairBangsOnlyExtra = loadOptionalExtra('hair_bangs_only.png');
const hairSidesOnlyExtra = loadOptionalExtra('hair_sides_only.png');

console.log(
  `Validated & normalized 7 native-RGBA 2x NB3 sheets + dedicated extras (collar=${Boolean(collarFrontExtra)}, blouse=${Boolean(blouseCleanExtra)}, skirt=${Boolean(skirtCleanExtra)}, neck=${Boolean(neckChestCleanExtra)}, arms=${Boolean(armsCleanExtra)}, bangs=${Boolean(hairBangsOnlyExtra)}, sides=${Boolean(hairSidesOnlyExtra)}, fullBodyNative=${fs.existsSync(bodyFullExtraPath)}) -> ${W}x${H}.`
);

// ---------- Pixel Helpers (in 2x 1728x3456 space) ----------

function getPx(png, x, y) {
  const cx = clamp(Math.round(x), 0, W - 1);
  const cy = clamp(Math.round(y), 0, H - 1);
  const i = (cy * W + cx) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
}

function setPx(png, x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 4;
  const aa = clamp(Math.round(a), 0, 255);
  if (aa === 0) {
    png.data[i] = 0; png.data[i + 1] = 0; png.data[i + 2] = 0; png.data[i + 3] = 0;
    return;
  }
  png.data[i] = clamp(Math.round(r), 0, 255);
  png.data[i + 1] = clamp(Math.round(g), 0, 255);
  png.data[i + 2] = clamp(Math.round(b), 0, 255);
  png.data[i + 3] = aa;
}

function blendOver(dst, x, y, sr, sg, sb, sa) {
  if (x < 0 || x >= W || y < 0 || y >= H || sa <= 0) return;
  const i = (y * W + x) * 4;
  const aS = sa / 255;
  const aD = dst.data[i + 3] / 255;
  const aO = aS + aD * (1 - aS);
  if (aO <= 0.0001) return;
  dst.data[i] = clamp(Math.round((sr * aS + dst.data[i] * aD * (1 - aS)) / aO), 0, 255);
  dst.data[i + 1] = clamp(Math.round((sg * aS + dst.data[i + 1] * aD * (1 - aS)) / aO), 0, 255);
  dst.data[i + 2] = clamp(Math.round((sb * aS + dst.data[i + 2] * aD * (1 - aS)) / aO), 0, 255);
  dst.data[i + 3] = clamp(Math.round(aO * 255), 0, 255);
}

function clonePng(src) {
  const out = new PNG({ width: src.width, height: src.height });
  src.data.copy(out.data);
  return out;
}

/** Remove tiny enclosed pure-white pockets inside outer wispy hair loops */
function cleanHairWhitePockets(png) {
  for (let y = 130 * SCALE; y <= 390 * SCALE; y++) {
    for (let x = 285 * SCALE; x <= 582 * SCALE; x++) {
      if (x >= 346 * SCALE && x <= 518 * SCALE) continue;
      const i = (y * W + x) * 4;
      const r = png.data[i], g = png.data[i + 1], b = png.data[i + 2], a = png.data[i + 3];
      if (a > 0 && r > 240 && g > 240 && b > 240 && Math.max(r, g, b) - Math.min(r, g, b) <= 10) {
        png.data[i] = 0; png.data[i + 1] = 0; png.data[i + 2] = 0; png.data[i + 3] = 0;
      }
    }
  }
}

cleanHairWhitePockets(master);
cleanHairWhitePockets(frontHairAll);

// ---------- Key Anatomical Landmarks (Logical 864x1728 units — top 864x1152 100% preserved!) ----------
const HEAD_PIVOT = [432.0, 336.0];
const NECK_PIVOT = [432.0, 376.0];
const HIP_PIVOT = [432.0, 920.0];
const EYE_R_CENTER = [386.1, 250.4];
const EYE_L_CENTER = [475.6, 251.0];
const MOUTH_Y_SHIFT = 8; // Logical px downward offset for balanced nose-to-mouth-to-chin spacing
const MOUTH_CENTER = [432.0, 304.0 + MOUTH_Y_SHIFT];

// Contours in logical coordinates (multiplied by SCALE when querying in 2x space)
const BODICE_LEFT_PTS = [
  [360, 330], [380, 326], [396, 316], [412, 328], [428, 338], [444, 344],
  [460, 332], [476, 324], [492, 318], [508, 314], [524, 312], [540, 312],
  [556, 314], [572, 317], [588, 320], [604, 320], [620, 318], [636, 316],
  [652, 314], [668, 313], [684, 312], [700, 312],
];
const BODICE_RIGHT_PTS = BODICE_LEFT_PTS.map(([y, lx]) => [y, LOGICAL_W - lx]);

const SKIRT_LEFT_GAP_PTS = [
  [676, 304], [700, 310], [720, 298], [740, 287], [760, 277], [780, 267],
  [800, 257], [820, 248], [840, 240], [860, 232], [880, 224], [900, 216],
  [920, 209], [940, 202], [960, 214], [980, 238], [1005, 272],
];
const SKIRT_RIGHT_GAP_PTS = SKIRT_LEFT_GAP_PTS.map(([y, lx]) => [y, LOGICAL_W - lx]);

function waistYLogical(lx) {
  const dx = clamp((lx - 432) / 118, -1, 1);
  return 685 - dx * dx * 13;
}

/** Keep only the largest connected component in bbox */
function keepLargestComponent(png, x0, y0, x1, y1, minAlpha = 20) {
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const visited = new Uint8Array(bw * bh);
  const queue = new Int32Array(bw * bh);
  let bestPixels = null;
  let bestCount = 0;

  for (let ly = 0; ly < bh; ly++) {
    for (let lx = 0; lx < bw; lx++) {
      const idx = ly * bw + lx;
      if (visited[idx]) continue;
      if (png.data[((y0 + ly) * W + (x0 + lx)) * 4 + 3] < minAlpha) continue;
      let qh = 0, qt = 0;
      visited[idx] = 1;
      queue[qt++] = idx;
      while (qh < qt) {
        const cur = queue[qh++];
        const cx = cur % bw, cy = (cur - cx) / bw;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= bh) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            if (nx < 0 || nx >= bw) continue;
            const nidx = ny * bw + nx;
            if (visited[nidx]) continue;
            if (png.data[((y0 + ny) * W + (x0 + nx)) * 4 + 3] < minAlpha) continue;
            visited[nidx] = 1;
            queue[qt++] = nidx;
          }
        }
      }
      if (qt > bestCount) {
        bestCount = qt;
        bestPixels = queue.slice(0, qt);
      }
    }
  }

  const keep = new Uint8Array(bw * bh);
  if (bestPixels) {
    for (let i = 0; i < bestPixels.length; i++) keep[bestPixels[i]] = 1;
  }
  for (let ly = 0; ly < bh; ly++) {
    for (let lx = 0; lx < bw; lx++) {
      if (!keep[ly * bw + lx]) {
        setPx(png, x0 + lx, y0 + ly, 0, 0, 0, 0);
      }
    }
  }
}

// ============================================================
// 1. MULTI-STRAND HAIR DECOMPOSITION (Native NB3 back_hair + front_hair)
//    - Independent ahoge (erased cleanly from front & back hair)
//    - Independent twin blue hairclips (hair_bangs_clip_top & hair_bangs_clip_bot)
//    - 3-strand zero-seam feathered bangs (hair_bangs_R, hair_bangs, hair_bangs_L)
//    - Multi-segment side bob hair + tips (hair_side_R/L + hair_side_R_tip/L_tip)
//    - Layered back hair (hair_back_core, hair_back_R, hair_back_L, hair_back_sheen)
// ============================================================

function extractHairLayers() {
  const ahoge = createEmpty(W, H);
  const clipTop = createEmpty(W, H);
  const clipBot = createEmpty(W, H);
  const bangsR = createEmpty(W, H);
  const bangsC = createEmpty(W, H);
  const bangsL = createEmpty(W, H);
  const sideR = createEmpty(W, H);
  const sideRTip = createEmpty(W, H);
  const sideL = createEmpty(W, H);
  const sideLTip = createEmpty(W, H);
  const backCore = createEmpty(W, H);
  const backR = createEmpty(W, H);
  const backL = createEmpty(W, H);
  const backSheen = createEmpty(W, H);

  // A. Peel ahoge (top-left wispy crown curl) and record ahogeMask for clean erasure behind it
  const ahogeMask = new Uint8Array(W * H);
  for (let y = 58 * SCALE; y <= 104 * SCALE; y++) {
    const ly = y / SCALE;
    for (let x = 304 * SCALE; x <= 378 * SCALE; x++) {
      const lx = x / SCALE;
      const i = (y * W + x) * 4;
      const a = frontHairAll.data[i + 3];
      if (a === 0) continue;
      const crownY = 82 + clamp((366 - lx) * 0.42, 0, 22);
      if (ly < crownY + 4 && lx < 368) {
        const rootFade = lx > 355 ? clamp(1 - (lx - 355) / 13, 0, 1) : 1;
        setPx(ahoge, x, y, frontHairAll.data[i], frontHairAll.data[i + 1], frontHairAll.data[i + 2], a * rootFade);
        // Only erase underlying crown strictly OUTSIDE the crown contour (rootFade == 1, lx <= 355)
        // so hair_bangs & back_hair stay 100% solid opaque under the ahoge root (zero grey notch!).
        if (lx <= 355) ahogeMask[y * W + x] = 1;
      }
    }
  }

  // B. Peel the two iconic bright blue rectangular hair clips into 2 independent connected components!
  const cx0 = 336 * SCALE, cx1 = 387 * SCALE, cy0 = 154 * SCALE, cy1 = 202 * SCALE;
  const cw = cx1 - cx0 + 1, ch = cy1 - cy0 + 1;
  const blueCore = new Uint8Array(cw * ch);
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      const i = (y * W + x) * 4;
      const r = frontHairAll.data[i], b = frontHairAll.data[i + 2], a = frontHairAll.data[i + 3];
      if (a > 120 && b - r > 32 && b > 120) {
        blueCore[(y - cy0) * cw + (x - cx0)] = 1;
      }
    }
  }

  // Connected-component labeling on blueCore to cleanly separate top clip vs bottom clip
  const compLabel = new Int32Array(cw * ch);
  const compStats = [];
  const q = new Int32Array(cw * ch);
  let nextLabel = 0;
  for (let ly = 0; ly < ch; ly++) {
    for (let lx = 0; lx < cw; lx++) {
      const idx = ly * cw + lx;
      if (!blueCore[idx] || compLabel[idx]) continue;
      const lbl = ++nextLabel;
      let qh = 0, qt = 0, sumY = 0;
      compLabel[idx] = lbl;
      q[qt++] = idx;
      while (qh < qt) {
        const cur = q[qh++];
        const px = cur % cw, py = (cur - px) / cw;
        sumY += py;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = py + dy;
          if (ny < 0 || ny >= ch) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx;
            if (nx < 0 || nx >= cw) continue;
            const nidx = ny * cw + nx;
            if (blueCore[nidx] && !compLabel[nidx]) {
              compLabel[nidx] = lbl;
              q[qt++] = nidx;
            }
          }
        }
      }
      if (qt >= 20) compStats.push({ lbl, count: qt, meanY: sumY / qt });
    }
  }
  compStats.sort((a, b) => a.meanY - b.meanY);
  const topLbl = compStats[0]?.lbl ?? 1;
  const botLbl = compStats[1]?.lbl ?? topLbl;

  const clipMask = new Uint8Array(W * H);
  const wideR = 4 * SCALE;
  const tightR = 3 * SCALE;
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      let minD2 = 9999;
      let nearestLbl = 0;
      for (let dy = -wideR; dy <= wideR; dy++) {
        const ny = y + dy - cy0;
        if (ny < 0 || ny >= ch) continue;
        for (let dx = -wideR; dx <= wideR; dx++) {
          const nx = x + dx - cx0;
          if (nx < 0 || nx >= cw) continue;
          const lbl = compLabel[ny * cw + nx];
          if (!lbl) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 < minD2 && d2 <= wideR * wideR) {
            minD2 = d2;
            nearestLbl = lbl;
          }
        }
      }
      if (minD2 > wideR * wideR) continue;
      const i = (y * W + x) * 4;
      const [r, g, b, a] = [frontHairAll.data[i], frontHairAll.data[i + 1], frontHairAll.data[i + 2], frontHairAll.data[i + 3]];
      if (a < 20) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isBrownHair = r > b + 14 && lum > 62;
      if (!isBrownHair) {
        clipMask[y * W + x] = 1;
        if (minD2 <= tightR * tightR) {
          const dst = nearestLbl === topLbl ? clipTop : (nearestLbl === botLbl ? clipBot : clipTop);
          setPx(dst, x, y, r, g, b, a);
        }
      }
    }
  }

  // Create frontHairClean = frontHairAll minus ahoge, with chestnut hair smoothly inpainted behind clips
  const frontHairClean = clonePng(frontHairAll);
  for (let y = 58 * SCALE; y <= 104 * SCALE; y++) {
    for (let x = 304 * SCALE; x <= 378 * SCALE; x++) {
      if (ahogeMask[y * W + x]) setPx(frontHairClean, x, y, 0, 0, 0, 0);
    }
  }
  for (let y = cy0; y <= cy1; y++) {
    for (let x = cx0; x <= cx1; x++) {
      if (!clipMask[y * W + x]) continue;
      let sr = 0, sg = 0, sb = 0, sn = 0;
      for (let dy = -16 * SCALE; dy <= 16 * SCALE; dy += 4) {
        for (let dx = -8 * SCALE; dx <= 8 * SCALE; dx += 4) {
          const nx = x + dx, ny = y + dy;
          if (clipMask[ny * W + nx]) continue;
          const ni = (ny * W + nx) * 4;
          if (frontHairAll.data[ni + 3] < 220) continue;
          const r = frontHairAll.data[ni], g = frontHairAll.data[ni + 1], b = frontHairAll.data[ni + 2];
          if (r < b + 10) continue;
          const w = 1 / (1 + (dx * dx * 0.2 + dy * dy * 0.06) / (SCALE * SCALE));
          sr += r * w; sg += g * w; sb += b * w; sn += w;
        }
      }
      if (sn > 0) setPx(frontHairClean, x, y, sr / sn, sg / sn, sb / sn, 255);
      else setPx(frontHairClean, x, y, 102, 73, 62, 255);
    }
  }

  // C. Front Bangs & Side Bob Hair:
  //    Prefer dedicated native NB3 layers (hair_bangs_only.png & hair_sides_only.png) when present for
  //    true zero-seam independent bangs vs side-bob sway!
  if (hairBangsOnlyExtra && hairSidesOnlyExtra) {
    cleanHairWhitePockets(hairBangsOnlyExtra);
    cleanHairWhitePockets(hairSidesOnlyExtra);
    hairBangsOnlyExtra.data.copy(bangsC.data);
    for (let y = 0; y < SRC_H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const a = hairSidesOnlyExtra.data[i + 3];
        if (a === 0) continue;
        const dst = x < 432 * SCALE ? sideR : sideL;
        dst.data[i] = hairSidesOnlyExtra.data[i];
        dst.data[i + 1] = hairSidesOnlyExtra.data[i + 1];
        dst.data[i + 2] = hairSidesOnlyExtra.data[i + 2];
        dst.data[i + 3] = a;
      }
    }
  } else {
    for (let y = 58 * SCALE; y <= 406 * SCALE; y++) {
      const ly = y / SCALE;
      const splitL = interpPiecewise(ly, [
        [152, 344], [176, 360], [205, 368], [236, 376], [252, 420],
      ]);
      const splitR = LOGICAL_W - splitL;

      for (let x = 285 * SCALE; x <= 585 * SCALE; x++) {
        const i = (y * W + x) * 4;
        const a = frontHairClean.data[i + 3];
        if (a === 0) continue;
        const lx = x / SCALE;
        const r = frontHairClean.data[i], g = frontHairClean.data[i + 1], b = frontHairClean.data[i + 2];

        let bw = 0;
        if (ly <= 156) {
          bw = 1;
        } else if (ly <= 248 && lx >= splitL - 8 && lx <= splitR + 8) {
          const feL = smoothstep(splitL - 8, splitL + 4, lx);
          const feR = 1 - smoothstep(splitR - 4, splitR + 8, lx);
          const yMix = smoothstep(156, 178, ly);
          bw = 1 * (1 - yMix) + feL * feR * yMix;
        }

        if (bw > 0.01) {
          setPx(bangsC, x, y, r, g, b, a * bw);
        }

        if (lx < 432 && ly >= 132) {
          const rootFade = smoothstep(132, 162, ly);
          const sideWeight = ly >= 242 ? 1.0 : 1 - smoothstep(splitL - 2, splitL + 10, lx);
          const sw = rootFade * sideWeight;
          if (sw > 0.01) setPx(sideR, x, y, r, g, b, a * sw);
        }

        if (lx >= 432 && ly >= 132) {
          const rootFade = smoothstep(132, 162, ly);
          const sideWeight = ly >= 242 ? 1.0 : smoothstep(splitR - 10, splitR + 2, lx);
          const sw = rootFade * sideWeight;
          if (sw > 0.01) setPx(sideL, x, y, r, g, b, a * sw);
        }
      }
    }
  }

  // D. Unified continuous back hair (zero mid-hair split seams when swaying!)
  for (let y = 58 * SCALE; y <= 410 * SCALE; y++) {
    const ly = y / SCALE;
    for (let x = 285 * SCALE; x <= 585 * SCALE; x++) {
      if (ahogeMask[y * W + x]) continue;
      const i = (y * W + x) * 4;
      const a = backHairSrc.data[i + 3];
      if (a === 0) continue;
      const lx = x / SCALE;
      const dx = (lx - 432) / 110;
      const neckAO = smoothstep(260, 355, ly) * Math.exp(-dx * dx * 2.2) * 0.24;
      const r = backHairSrc.data[i] * (1 - neckAO);
      const g = backHairSrc.data[i + 1] * (1 - neckAO * 1.05);
      const b = backHairSrc.data[i + 2] * (1 - neckAO * 0.92);
      setPx(backCore, x, y, r, g, b, a);
    }
  }

  return {
    ahoge,
    clipTop,
    clipBot,
    bangsR,
    bangsC,
    bangsL,
    sideR,
    sideRTip,
    sideL,
    sideLTip,
    backCore,
    backR,
    backL,
    backSheen,
  };
}

// ============================================================
// 2. FULL-BODY TORSO, SAILOR COLLAR, ARMS, SKIRT, LEGS & SHOES
// ============================================================

function extractBodyLayers() {
  const armR = createEmpty(W, H);
  const armL = createEmpty(W, H);
  const bodyInner = createEmpty(W, H);
  const legR = createEmpty(W, H);
  const legL = createEmpty(W, H);
  const shoeR = createEmpty(W, H);
  const shoeL = createEmpty(W, H);
  const skirtPleated = createEmpty(W, H);
  const jacketTorso = createEmpty(W, H);
  const collarBack = createEmpty(W, H);
  const collarFront = createEmpty(W, H);

  // A. body_inner: Prefer dedicated native NB3 neck_chest_clean.png for seamless neck/collarbones!
  if (neckChestCleanExtra) {
    neckChestCleanExtra.data.copy(bodyInner.data);
  } else {
    for (let y = 310 * SCALE; y <= 710 * SCALE; y++) {
      const ly = y / SCALE;
      const lxMin = ly < 360 ? 365 : interpPiecewise(ly, BODICE_LEFT_PTS) + 4;
      const lxMax = ly < 360 ? 499 : interpPiecewise(ly, BODICE_RIGHT_PTS) - 4;
      for (let x = Math.floor(lxMin * SCALE); x <= Math.ceil(lxMax * SCALE); x++) {
        const [r, g, b, a] = getPx(cleanBody, x, y);
        if (a < 8) continue;
        setPx(bodyInner, x, y, r, g, b, a);
      }
    }
  }

  // 3) Measure EXACT per-column pleated skirt bottom hem directly from cleanBody!
  const skirtHemY = new Int32Array(W).fill(0);
  const bandHalf = 9 * SCALE;
  for (let x = 195 * SCALE; x <= 669 * SCALE; x++) {
    let lastSkirtY = 0;
    for (let y = 890 * SCALE; y <= 1022 * SCALE; y++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isDarkOrBlue = a > 90 && (lum < 120 || (b - r > 35 && b > 120));
      if (!isDarkOrBlue) continue;
      let darkCount = 0, total = 0;
      for (let dx = -bandHalf; dx <= bandHalf; dx += 2) {
        const [nr, ng, nb, na] = getPx(cleanBody, x + dx, y);
        const nlum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        total++;
        if (na > 90 && (nlum < 125 || (nb - nr > 35 && nb > 120))) darkCount++;
      }
      if (darkCount / total >= 0.42) {
        lastSkirtY = y;
      }
    }
    skirtHemY[x] = lastSkirtY;
  }
  const skirtHemClean = new Int32Array(skirtHemY);
  for (let x = 200 * SCALE; x <= 664 * SCALE; x++) {
    let best = skirtHemY[x];
    if (best === 0) continue;
    for (let dx = -3; dx <= 3; dx++) {
      if (skirtHemY[x + dx] > best && skirtHemY[x + dx] - best <= 6) best = skirtHemY[x + dx];
    }
    skirtHemClean[x] = best;
  }

  // 4) Build separated leg_R & leg_L (upper thighs from cleanBody + seamless cross-fade to aligned full-body ref!)
  const legMidX = Math.round(432 * SCALE);
  for (let x = 275 * SCALE; x <= 589 * SCALE; x++) {
    const hemY = skirtHemClean[x];
    const startY = hemY > 0 ? hemY + 2 : 980 * SCALE;
    const dstLeg = x < legMidX ? legR : legL;
    for (let y = startY; y < SRC_H; y++) {
      const lx = x / SCALE;
      if (y < 1020 * SCALE && lx >= 418 && lx <= 446) continue;
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a > 10) setPx(dstLeg, x, y, r, g, b, a);
    }
  }

  // Seamlessly extrude upper thighs UPWARD behind skirt_pleated (y = 910 .. hemY + 6) on leg_R / leg_L!
  function measureLegEdges(yLog) {
    const y = Math.round(yLog * SCALE);
    let l0 = W, l1 = 0, r0 = W, r1 = 0;
    for (let x = 275 * SCALE; x <= 430 * SCALE; x++) {
      if (legR.data[(y * W + x) * 4 + 3] > 180) { if (x < l0) l0 = x; if (x > l1) l1 = x; }
    }
    for (let x = 434 * SCALE; x <= 589 * SCALE; x++) {
      if (legL.data[(y * W + x) * 4 + 3] > 180) { if (x < r0) r0 = x; if (x > r1) r1 = x; }
    }
    return { l0, l1, r0, r1 };
  }
  const yOutTop = 1004, yOutBot = 1024;
  const yInTop = 1018, yInBot = 1038;
  const eOutTop = measureLegEdges(yOutTop);
  const eOutBot = measureLegEdges(yOutBot);
  const eInTop = measureLegEdges(yInTop);
  const eInBot = measureLegEdges(yInBot);
  const dyOut = (yOutBot - yOutTop) * SCALE;
  const dyIn = (yInBot - yInTop) * SCALE;
  const slopeL0 = clamp((eOutTop.l0 - eOutBot.l0) / dyOut, -0.22, -0.05);
  const slopeL1 = clamp((eInTop.l1 - eInBot.l1) / dyIn, 0.04, 0.16);
  const slopeR0 = clamp((eInTop.r0 - eInBot.r0) / dyIn, -0.16, -0.04);
  const slopeR1 = clamp((eOutTop.r1 - eOutBot.r1) / dyOut, 0.05, 0.22);

  const shR = 245, shG = 198, shB = 206;
  const lineR = 14, lineG = 7, lineB = 14;
  const outlineThickLog = 6.4;

  const colSkinR = new Float32Array(W);
  const colSkinG = new Float32Array(W);
  const colSkinB = new Float32Array(W);
  const colHasSkin = new Uint8Array(W);
  for (let x = 275 * SCALE; x <= 589 * SCALE; x++) {
    const hemY = skirtHemClean[x];
    const refY = clamp((hemY > 0 ? hemY + 6 : 1014 * SCALE), 0, SRC_H - 1);
    const srcLeg = x < legMidX ? legR : legL;
    const [rr, rg, rb, ra] = getPx(srcLeg, x, refY);
    if (ra > 200 && rr > 195 && rg > 155) {
      colSkinR[x] = rr; colSkinG[x] = rg; colSkinB[x] = rb; colHasSkin[x] = 1;
    } else {
      colSkinR[x] = shR; colSkinG[x] = shG; colSkinB[x] = shB;
    }
  }
  const smoothSkinR = new Float32Array(W);
  const smoothSkinG = new Float32Array(W);
  const smoothSkinB = new Float32Array(W);
  for (let x = 275 * SCALE; x <= 589 * SCALE; x++) {
    let sr = 0, sg = 0, sb = 0, cnt = 0;
    for (let dx = -6; dx <= 6; dx++) {
      const nx = x + dx;
      if (colHasSkin[nx]) {
        sr += colSkinR[nx]; sg += colSkinG[nx]; sb += colSkinB[nx]; cnt++;
      }
    }
    smoothSkinR[x] = cnt > 0 ? sr / cnt : shR;
    smoothSkinG[x] = cnt > 0 ? sg / cnt : shG;
    smoothSkinB[x] = cnt > 0 ? sb / cnt : shB;
  }

  for (let y = 910 * SCALE; y <= yInTop * SCALE; y++) {
    const upOut = yOutTop * SCALE - y;
    const upIn = yInTop * SCALE - y;
    const l0 = eOutTop.l0 + slopeL0 * upOut;
    const l1 = eInTop.l1 + slopeL1 * upIn;
    const r0 = eInTop.r0 + slopeR0 * upIn;
    const r1 = eOutTop.r1 + slopeR1 * upOut;

    const specs = [
      { xa: l0, xb: l1, dst: legR },
      { xa: r0, xb: r1, dst: legL },
    ];
    for (const { xa, xb, dst } of specs) {
      const xStart = Math.floor(xa) - 1;
      const xEnd = Math.ceil(xb) + 1;
      for (let x = xStart; x <= xEnd; x++) {
        const hemY = skirtHemClean[x];
        if (dst.data[(y * W + x) * 4 + 3] > 210) continue;
        if (hemY > 0 && y > hemY + 6) continue;
        const distFromOuter = Math.min(x - xa, xb - x);
        if (distFromOuter < -1.0) continue;
        const outerAlpha = clamp((distFromOuter + 1.0) / 1.5, 0, 1);
        const edgeLog = distFromOuter / SCALE;
        const skinMix = smoothstep(outlineThickLog - 0.9, outlineThickLog + 0.5, edgeLog);
        const blendUp = hemY > 0 ? smoothstep(hemY + 4, hemY - 28, y) : 1;
        const skinR = smoothSkinR[x] * (1 - blendUp) + shR * blendUp;
        const skinG = smoothSkinG[x] * (1 - blendUp) + shG * blendUp;
        const skinB = smoothSkinB[x] * (1 - blendUp) + shB * blendUp;
        const fr = lineR * (1 - skinMix) + skinR * skinMix;
        const fg = lineG * (1 - skinMix) + skinG * skinMix;
        const fb = lineB * (1 - skinMix) + skinB * skinMix;
        setPx(dst, x, y, fr, fg, fb, Math.round(outerAlpha * 255));
      }
    }
  }

  // 5) Extend leg_R & leg_L seamlessly downward from alignedFullBodyRef (knees, calves, ankles)
  //    Cross-fade y2x = 2160..2260 (100px blend in stocking body), run down to y2x = 3136 (tucked behind shoe_R/L!)
  const LEG_BLEND_Y0 = 2160;
  const LEG_BLEND_Y1 = 2260;
  const SHOE_SPLIT_Y = 3030; // Logical y = 1515 (right above Mary-Jane blue ankle strap!)
  const LEG_FADE_Y0 = 3032;
  const LEG_FADE_Y1 = 3054;

  for (let y = LEG_BLEND_Y0; y <= LEG_FADE_Y1; y++) {
    const tRef = smoothstep(LEG_BLEND_Y0, LEG_BLEND_Y1, y);
    const botFade = 1 - smoothstep(LEG_FADE_Y0, LEG_FADE_Y1, y);
    if (botFade <= 0.005) continue;
    for (let x = 520; x <= 1208; x++) {
      const dstLeg = x < legMidX ? legR : legL;
      const [rr, rg, rb, ra] = getPx(alignedFullBodyRef, x, y);
      // Exclude Mary-Jane blue ankle strap / buckle pixels from leg_R / leg_L (shoe_* owns them 100%)
      if (y >= 3022 && rb - rr > 22 && rb > 85) continue;
      if (y < SRC_H) {
        const [br, bg, bb, ba] = getPx(dstLeg, x, y);
        const ma = ba * (1 - tRef) + ra * tRef;
        if (ma < 6) {
          setPx(dstLeg, x, y, 0, 0, 0, 0);
        } else {
          const wB = ba * (1 - tRef);
          const wR = ra * tRef;
          const denom = Math.max(1, wB + wR);
          setPx(
            dstLeg,
            x,
            y,
            (br * wB + rr * wR) / denom,
            (bg * wB + rg * wR) / denom,
            (bb * wB + rb * wR) / denom,
            ma * botFade
          );
        }
      } else if (ra > 6) {
        setPx(dstLeg, x, y, rr, rg, rb, ra * botFade);
      }
    }
  }

  // 6) Extract separated shoe_R (viewer left) & shoe_L (viewer right) from alignedFullBodyRef
  //    Captures the Mary-Jane blue ankle strap + buckle + dark shoe vamp + blue toe cap + sole!
  for (let y = SHOE_SPLIT_Y - 12; y < H; y++) {
    const topFade = smoothstep(SHOE_SPLIT_Y - 10, SHOE_SPLIT_Y + 6, y);
    if (topFade <= 0.005) continue;
    for (let x = 540; x <= 1188; x++) {
      const [rr, rg, rb, ra] = getPx(alignedFullBodyRef, x, y);
      if (ra <= 6) continue;
      const dstShoe = x < legMidX ? shoeR : shoeL;
      setPx(dstShoe, x, y, rr, rg, rb, ra * topFade);
    }
  }

  // B. Independent arms & cold-shoulder sleeves: prefer dedicated native NB3 arms_clean.png
  //    PLUS +24px inward sleeve/shoulder underlap tucked behind jacket_torso so ParamArmL/R = ±1.0 NEVER shows a gap!
  if (armsCleanExtra) {
    for (let y = 0; y < SRC_H; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const a = armsCleanExtra.data[i + 3];
        if (a === 0) continue;
        const dst = x < 432 * SCALE ? armR : armL;
        dst.data[i] = armsCleanExtra.data[i];
        dst.data[i + 1] = armsCleanExtra.data[i + 1];
        dst.data[i + 2] = armsCleanExtra.data[i + 2];
        dst.data[i + 3] = a;
      }
    }
    // Complete the natural convex inner puff-sleeve silhouette (bridging arms_clean.png's concave chest cutout
    // from y=456 x=338 down to the cuff corner y=616 x=329) with clean white sleeve cloth + crisp dark anime outline!
    // Sits tucked behind jacket_torso at rest (0.00), and reveals a complete rounded puff sleeve at ParamArm = +1.00!
    const INNER_SLEEVE_PTS = [
      [452, 344],
      [485, 342],
      [530, 338],
      [575, 334],
      [602, 331],
      [616, 328.5],
    ];
    for (let y = 452 * SCALE; y <= 617 * SCALE; y++) {
      const ly = y / SCALE;
      const targetRx = interpPiecewise(ly, INNER_SLEEVE_PTS);
      const targetLx = LOGICAL_W - targetRx;
      // Gentle lavender-white sleeve shadow matching arms_clean.png interior
      const shadeT = smoothstep(465, 610, ly);
      const clothR = Math.round(244 - shadeT * 10);
      const clothG = Math.round(245 - shadeT * 9);
      const clothB = Math.round(252 - shadeT * 4);
      const lineR = 24, lineG = 16, lineB = 26;
      const outlineW = 2.6;

      // Viewer-left arm (armR): fill from existing inner opaque edge out to targetRx + crisp dark outline
      let maxRx = -1;
      for (let x = Math.ceil(targetRx * SCALE); x >= 240 * SCALE; x--) {
        if (armR.data[(y * W + x) * 4 + 3] > 210) { maxRx = x; break; }
      }
      if (maxRx > 0) {
        const startX = Math.max(240 * SCALE, maxRx - 2 * SCALE);
        const endX = Math.ceil((targetRx + outlineW + 1.5) * SCALE);
        for (let x = startX; x <= endX; x++) {
          const lx = x / SCALE;
          const distFromEdge = lx - targetRx;
          if (distFromEdge > outlineW + 1.2) continue;
          const existingA = armR.data[(y * W + x) * 4 + 3];
          if (existingA > 235) continue;
          const outerA = 1 - smoothstep(outlineW - 0.5, outlineW + 0.9, distFromEdge);
          const isLine = smoothstep(-0.6, 0.5, distFromEdge);
          const r = Math.round(clothR * (1 - isLine) + lineR * isLine);
          const g = Math.round(clothG * (1 - isLine) + lineG * isLine);
          const b = Math.round(clothB * (1 - isLine) + lineB * isLine);
          const topFade = smoothstep(452, 460, ly);
          const botFade = 1 - smoothstep(612, 617, ly);
          const a = Math.round(255 * outerA * topFade * botFade);
          if (a > existingA) setPx(armR, x, y, r, g, b, a);
        }
      }

      // Viewer-right arm (armL): mirrored symmetrically across x=432
      let minLx = -1;
      for (let x = Math.floor(targetLx * SCALE); x <= 624 * SCALE; x++) {
        if (armL.data[(y * W + x) * 4 + 3] > 210) { minLx = x; break; }
      }
      if (minLx > 0) {
        const startX = Math.floor((targetLx - outlineW - 1.5) * SCALE);
        const endX = Math.min(624 * SCALE, minLx + 2 * SCALE);
        for (let x = startX; x <= endX; x++) {
          const lx = x / SCALE;
          const distFromEdge = targetLx - lx;
          if (distFromEdge > outlineW + 1.2) continue;
          const existingA = armL.data[(y * W + x) * 4 + 3];
          if (existingA > 235) continue;
          const outerA = 1 - smoothstep(outlineW - 0.5, outlineW + 0.9, distFromEdge);
          const isLine = smoothstep(-0.6, 0.5, distFromEdge);
          const r = Math.round(clothR * (1 - isLine) + lineR * isLine);
          const g = Math.round(clothG * (1 - isLine) + lineG * isLine);
          const b = Math.round(clothB * (1 - isLine) + lineB * isLine);
          const topFade = smoothstep(452, 460, ly);
          const botFade = 1 - smoothstep(612, 617, ly);
          const a = Math.round(255 * outerA * topFade * botFade);
          if (a > existingA) setPx(armL, x, y, r, g, b, a);
        }
      }
    }
  } else {
    for (let y = 376 * SCALE; y <= 944 * SCALE; y++) {
      const ly = y / SCALE;
      const bodyL = (ly <= 684 ? interpPiecewise(ly, BODICE_LEFT_PTS) + 4 : interpPiecewise(ly, SKIRT_LEFT_GAP_PTS) - 2) * SCALE;
      const bodyR = (ly <= 684 ? interpPiecewise(ly, BODICE_RIGHT_PTS) - 4 : interpPiecewise(ly, SKIRT_RIGHT_GAP_PTS) + 2) * SCALE;

      for (let x = 70 * SCALE; x <= Math.ceil(bodyL + 2 * SCALE); x++) {
        const [r, g, b, a] = getPx(cleanBody, x, y);
        if (a < 8) continue;
        const w = x <= bodyL - SCALE ? 1 : clamp(1 - (x - (bodyL - SCALE)) / (3 * SCALE), 0, 1);
        if (w > 0.01) setPx(armR, x, y, r, g, b, a * w);
      }

      for (let x = Math.floor(bodyR - 2 * SCALE); x <= 794 * SCALE; x++) {
        const [r, g, b, a] = getPx(cleanBody, x, y);
        if (a < 8) continue;
        const w = x >= bodyR + SCALE ? 1 : clamp(1 - (bodyR + SCALE - x) / (3 * SCALE), 0, 1);
        if (w > 0.01) setPx(armL, x, y, r, g, b, a * w);
      }
    }
    for (let y = 398 * SCALE; y <= 665 * SCALE; y++) {
      const ly = y / SCALE;
      const bodyL = Math.floor(interpPiecewise(ly, BODICE_LEFT_PTS) * SCALE);
      const bodyR = Math.ceil(interpPiecewise(ly, BODICE_RIGHT_PTS) * SCALE);
      const [lr, lg, lb, la] = getPx(armR, bodyL - 6 * SCALE, y);
      if (la > 180) {
        for (let dx = 0; dx <= 16 * SCALE; dx++) {
          const x = bodyL - 2 * SCALE + dx;
          const fade = clamp(1 - (dx / SCALE - 10) / 7, 0, 1);
          if (armR.data[(y * W + x) * 4 + 3] < 200) setPx(armR, x, y, lr, lg, lb, 255 * fade);
        }
      }
      const [rr, rg, rb, ra] = getPx(armL, bodyR + 6 * SCALE, y);
      if (ra > 180) {
        for (let dx = 0; dx <= 16 * SCALE; dx++) {
          const x = bodyR + 2 * SCALE - dx;
          const fade = clamp(1 - (dx / SCALE - 10) / 7, 0, 1);
          if (armL.data[(y * W + x) * 4 + 3] < 200) setPx(armL, x, y, rr, rg, rb, 255 * fade);
        }
      }
    }
  }

  // C. Independent pleated skirt: prefer dedicated native NB3 skirt_clean.png!
  if (skirtCleanExtra) {
    skirtCleanExtra.data.copy(skirtPleated.data);
  } else {
    for (let y = 668 * SCALE; y <= 1020 * SCALE; y++) {
      const ly = y / SCALE;
      const limL = (ly <= 684 ? interpPiecewise(ly, BODICE_LEFT_PTS) - 2 : interpPiecewise(ly, SKIRT_LEFT_GAP_PTS)) * SCALE;
      const limR = (ly <= 684 ? interpPiecewise(ly, BODICE_RIGHT_PTS) + 2 : interpPiecewise(ly, SKIRT_RIGHT_GAP_PTS)) * SCALE;
      for (let x = Math.floor(limL); x <= Math.ceil(limR); x++) {
        const lx = x / SCALE;
        const wy = waistYLogical(lx);
        if (ly < wy - 12) continue;
        if (y > 900 * SCALE && (skirtHemClean[x] === 0 || y > skirtHemClean[x] + 1)) continue;
        const [r, g, b, a] = getPx(cleanBody, x, y);
        if (a < 8) continue;
        if (ly > 960) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum > 140 && r > 165) continue;
        }
        if (ly >= wy + 4) {
          setPx(skirtPleated, x, y, r, g, b, a);
        } else {
          const [sr, sg, sb, sa] = getPx(cleanBody, x, Math.round((wy + 14) * SCALE));
          if (sa > 150) {
            const fade = smoothstep(wy - 12, wy - 5, ly);
            setPx(skirtPleated, x, y, sr, sg, sb, 255 * fade);
          }
        }
      }
    }
  }

  // D. Sailor cold-shoulder blouse (jacket_torso) + dedicated sailor collar V-flap (collar_front):
  //    Prefer native NB3 blouse_clean.png & collar_front.png when present!
  const bodiceFull = createEmpty(W, H);
  if (blouseCleanExtra && collarFrontExtra) {
    blouseCleanExtra.data.copy(jacketTorso.data);
    // Fully open the sailor collar V-notch (y=360..460) wide enough that the blouse neckline sits
    // cleanly behind the dark-navy sailor collar flaps — leaving ONLY bare neck/collarbone skin visible inside the V!
    for (let y = 360 * SCALE; y <= 464 * SCALE; y++) {
      const ly = y / SCALE;
      const vHalfW = ly < 372 ? 58 : Math.max(0, (460 - ly) * 0.88);
      if (vHalfW <= 0.5) continue;
      for (let x = Math.floor((432 - vHalfW - 4) * SCALE); x <= Math.ceil((432 + vHalfW + 4) * SCALE); x++) {
        const lx = x / SCALE;
        const dist = Math.abs(lx - 432);
        const keep = smoothstep(vHalfW - 2, vHalfW + 3, dist);
        if (keep < 0.999) {
          const i = (y * W + x) * 4;
          const na = Math.round(jacketTorso.data[i + 3] * keep);
          jacketTorso.data[i + 3] = na;
          if (na === 0) {
            jacketTorso.data[i] = 0; jacketTorso.data[i + 1] = 0; jacketTorso.data[i + 2] = 0;
          }
        }
      }
    }
    collarFrontExtra.data.copy(collarFront.data);
    // Split the two inner back-of-collar flaps (ly=358..386, lx=386..478) onto collar_back BEHIND body_inner
    // so turning the head left/right (ParamAngleX=±30°) never lets the back collar tab slice over the neck!
    for (let y = 358 * SCALE; y <= 388 * SCALE; y++) {
      const ly = y / SCALE;
      const leftCrease = 385.5 + Math.max(0, (ly - 360) / 28) * 1.5;
      const rightCrease = 478.5 - Math.max(0, (ly - 360) / 28) * 1.5;
      for (let x = 381 * SCALE; x <= 483 * SCALE; x++) {
        const lx = x / SCALE;
        const idx = (y * W + x) * 4;
        const a = collarFront.data[idx + 3];
        if (a === 0) continue;
        // Copy to collar_back with 2px tuck behind the front fold crease for zero hairline seam
        if (ly <= 387) {
          collarBack.data[idx] = collarFront.data[idx];
          collarBack.data[idx + 1] = collarFront.data[idx + 1];
          collarBack.data[idx + 2] = collarFront.data[idx + 2];
          collarBack.data[idx + 3] = a;
        }
        // Erase the inner back-flap pixels from collar_front so the neck stays 100% in front of them
        if (ly <= 385.5 && lx > leftCrease && lx < rightCrease) {
          const distFromCrease = Math.min(lx - leftCrease, rightCrease - lx, 385.5 - ly);
          const keepW = distFromCrease < 1.5 ? 1 - distFromCrease / 1.5 : 0;
          collarFront.data[idx + 3] = Math.round(a * keepW);
        }
      }
    }
    jacketTorso.data.copy(bodiceFull.data);
  } else {
    for (let y = 358 * SCALE; y <= 699 * SCALE; y++) {
      const ly = y / SCALE;
      const lxMin = interpPiecewise(ly, BODICE_LEFT_PTS);
      const lxMax = interpPiecewise(ly, BODICE_RIGHT_PTS);
      for (let x = Math.floor((lxMin - 4) * SCALE); x <= Math.ceil((lxMax + 4) * SCALE); x++) {
        const lx = x / SCALE;
        const wy = waistYLogical(lx) + 12;
        if (ly > wy + 2) continue;
        const [r, g, b, a] = getPx(cleanBody, x, y);
        if (a < 8) continue;
        if (ly < 448) {
          const vHalfW = ly < 372 ? 32 : Math.max(0, (446 - ly) * 0.66);
          if (Math.abs(lx - 432) < vHalfW) {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (lum > 115 && r > b) continue;
          }
          if (ly < 366 && Math.abs(lx - 432) < 34) continue;
        }
        const edgeL = smoothstep(lxMin - 4, lxMin + 1, lx);
        const edgeR = 1 - smoothstep(lxMax - 1, lxMax + 4, lx);
        const edgeB = 1 - smoothstep(wy - 1, wy + 2, ly);
        const w = edgeL * edgeR * edgeB;
        if (w > 0.01) setPx(bodiceFull, x, y, r, g, b, a * w);
      }
    }
    const collarMask = new Uint8Array(W * H);
    const colX0 = 310 * SCALE, colX1 = 554 * SCALE, colY0 = 358 * SCALE, colY1 = 486 * SCALE;
    for (let y = colY0; y <= colY1; y++) {
      const ly = y / SCALE;
      for (let x = colX0; x <= colX1; x++) {
        const lx = x / SCALE;
        if (Math.abs(lx - 432) <= 15 && ly > 463) continue;
        const absDx = Math.abs(lx - 432);
        const outerCutY = 448 + clamp((absDx - 82) * 0.45, 0, 26);
        if (absDx > 98 && ly > outerCutY + 4) continue;
        const wingFeather =
          absDx > 88 && ly > outerCutY - 6
            ? 1 - smoothstep(88, 98, absDx) * smoothstep(outerCutY - 6, outerCutY + 4, ly)
            : 1;
        const i = (y * W + x) * 4;
        const r = bodiceFull.data[i], g = bodiceFull.data[i + 1], b = bodiceFull.data[i + 2], a = bodiceFull.data[i + 3];
        if (a < 25) continue;
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const isBlue = b - r > 24 && b > 95;
        const isDarkCollar = lum < 135 && !(r > b + 28 && lum > 95);
        if ((isBlue || isDarkCollar) && wingFeather > 0.02) {
          collarMask[y * W + x] = 1;
          setPx(collarFront, x, y, r, g, b, a * wingFeather);
        }
      }
    }
    keepLargestComponent(collarFront, colX0, colY0, colX1, colY1, 30);
    for (let y = 358 * SCALE; y <= 699 * SCALE; y++) {
      for (let x = 290 * SCALE; x <= 574 * SCALE; x++) {
        const i = (y * W + x) * 4;
        const a = bodiceFull.data[i + 3];
        if (a === 0) continue;
        setPx(jacketTorso, x, y, bodiceFull.data[i], bodiceFull.data[i + 1], bodiceFull.data[i + 2], a);
      }
    }
  }

  return { armR, armL, bodyInner, legR, legL, shoeR, shoeL, skirtPleated, jacketTorso, collarBack, collarFront, bodiceFull };
}

// ============================================================
// 3. NECK SHADOW & INDEPENDENT EARS
// ============================================================

function buildNeckShadow(bodyInner) {
  const ns = createEmpty(W, H);
  const cx = 432 * SCALE, cy = 354 * SCALE, rx = 28 * SCALE, ry = 18 * SCALE;
  for (let y = cy - 22 * SCALE; y <= cy + 26 * SCALE; y++) {
    for (let x = cx - 34 * SCALE; x <= cx + 34 * SCALE; x++) {
      const [, , , ba] = getPx(bodyInner, x, y);
      if (ba < 100) continue;
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d > 1.15) continue;
      const falloff = (1 - smoothstep(0.3, 1.15, d)) * smoothstep(cy - 18 * SCALE, cy - 4 * SCALE, y);
      if (falloff > 0.01) setPx(ns, x, y, 198, 128, 146, falloff * 145);
    }
  }
  return ns;
}

function buildEar(isLeft) {
  const png = createEmpty(W, H);
  const cx = (isLeft ? 520 : 344) * SCALE;
  const cy = 266 * SCALE;
  const rx = 14 * SCALE, ry = 23 * SCALE;
  const dir = isLeft ? 1 : -1;
  const SS = 2;
  for (let y = cy - 28 * SCALE; y <= cy + 28 * SCALE; y++) {
    for (let x = cx - 22 * SCALE; x <= cx + 22 * SCALE; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS - 0.5;
          const py = y + (sy + 0.5) / SS - 0.5;
          const nx = ((px - cx) * dir) / rx;
          const ny = (py - cy) / ry;
          const lobeScale = 1 - Math.max(0, ny) * 0.28;
          const d = Math.hypot(nx / lobeScale, ny);
          if (d <= 1.0) {
            sa += 1;
            if (d > 0.80) { sr += 50; sg += 36; sb += 44; }
            else {
              const innerD = Math.hypot((nx - 0.05) / 0.52, (ny + 0.05) / 0.56);
              if (innerD < 0.7) { sr += 242; sg += 206; sb += 212; }
              else { sr += 254; sg += 242; sb += 244; }
            }
          }
        }
      }
      if (sa > 0) setPx(png, x, y, sr / sa, sg / sa, sb / sa, (sa / (SS * SS)) * 255);
    }
  }
  return png;
}

// ============================================================
// 4. COMMERCIAL 8-LAYER JELLY EYES (with Independent Pupil/Iris Parallax!)
// ============================================================

function extractCommercialEye(cxL, cyL, isLeft) {
  const cx = cxL * SCALE;
  const cy = cyL * SCALE;
  const xMin = Math.round(cx - 32 * SCALE);
  const xMax = Math.round(cx + 32 * SCALE);
  const yMin = Math.round(cy - 26 * SCALE);
  const yMax = Math.round(cy + 24 * SCALE);

  const sclera = createEmpty(W, H);
  const iris = createEmpty(W, H);
  const pupil = createEmpty(W, H);
  const hlMain = createEmpty(W, H);
  const hlSub = createEmpty(W, H);
  const starry = createEmpty(W, H);
  const lashesUpper = createEmpty(W, H);
  const lashesLower = createEmpty(W, H);
  const crease = createEmpty(W, H);
  const closed = createEmpty(W, H);

  // Measure iris bounds from master cyan/navy iris pixels
  let iMinX = W, iMaxX = 0, iMinY = H, iMaxY = 0;
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const [r, , b, a] = getPx(master, x, y);
      if (a > 120 && b - r > 35 && b > 125) {
        if (x < iMinX) iMinX = x;
        if (x > iMaxX) iMaxX = x;
        if (y < iMinY) iMinY = y;
        if (y > iMaxY) iMaxY = y;
      }
    }
  }
  const rx = Math.max(11.5 * SCALE, (iMaxX - iMinX) * 0.54);
  const ry = Math.max(13.5 * SCALE, (iMaxY - iMinY) * 0.54);

  function nearFrontHair(x, y, rad = 3) {
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        if (frontHairAll.data[((y + dy) * W + (x + dx)) * 4 + 3] > 28) return true;
      }
    }
    return false;
  }

  const sideDir = isLeft ? 1 : -1;

  const upperLidY = (s) => {
    if (s < 0) {
      const u = Math.min(1.25, -s / 1.18);
      return cy - ry * 0.98 + ry * 0.34 * u * u;
    }
    const u = Math.min(1.25, s / 1.48);
    return cy - ry * 0.98 + ry * 0.72 * Math.pow(u, 2.15);
  };
  const lowerLidY = (s) => {
    const u = s / 1.32;
    return cy + ry * 1.06 - ry * 0.24 * u * u;
  };

  // 1) Crisp 3x3 supersampled symmetric upper lash arch + sleek outer wing
  const SS_EYE = 3;
  const lashInk = [40, 27, 32];
  for (let y = Math.round(cy - ry * 1.32); y <= Math.round(cy + ry * 0.65); y++) {
    for (let x = Math.round(cx - rx * 1.72); x <= Math.round(cx + rx * 1.72); x++) {
      let cov = 0;
      for (let sy = 0; sy < SS_EYE; sy++) {
        for (let sx = 0; sx < SS_EYE; sx++) {
          const px = x + (sx + 0.5) / SS_EYE - 0.5;
          const py = y + (sy + 0.5) / SS_EYE - 0.5;
          const s = ((px - cx) * sideDir) / rx;
          if (s >= -1.20 && s <= 1.44) {
            const ly = upperLidY(s);
            let halfThick;
            if (s < 0) {
              const t = -s / 1.20;
              halfThick = (2.35 - 1.65 * Math.pow(t, 1.8)) * SCALE;
            } else {
              const t = s / 1.44;
              const outerSwelling = Math.sin(Math.min(1, t) * Math.PI) * 0.65;
              halfThick = (2.35 + outerSwelling - 1.95 * Math.pow(t, 2.4)) * SCALE;
            }
            if (Math.abs(py - ly) <= Math.max(0.45, halfThick)) {
              cov += 1;
              continue;
            }
          }
          if (s >= 1.14 && s <= 1.40) {
            const wt = (s - 1.14) / 0.26;
            const wingY = upperLidY(s) + ry * 0.34 * wt * wt;
            const wingHalfThick = (1.55 * (1 - wt * 0.78)) * SCALE;
            if (Math.abs(py - wingY) <= Math.max(0.4, wingHalfThick)) {
              cov += 1;
            }
          }
        }
      }
      if (cov > 0) {
        setPx(lashesUpper, x, y, lashInk[0], lashInk[1], lashInk[2], Math.round((cov / (SS_EYE * SS_EYE)) * 255));
      }
    }
  }

  // 2) Clean lower lash framing curve + signature round outer-corner beauty dot
  const dotCx = cx + sideDir * rx * 1.40;
  const dotCy = cy + ry * 0.68;
  const dotRad = 1.30 * SCALE;
  for (let y = Math.round(cy + ry * 0.30); y <= Math.round(cy + ry * 1.25); y++) {
    for (let x = Math.round(cx - rx * 1.68); x <= Math.round(cx + rx * 1.68); x++) {
      let lineCov = 0;
      let dotCov = 0;
      for (let sy = 0; sy < SS_EYE; sy++) {
        for (let sx = 0; sx < SS_EYE; sx++) {
          const px = x + (sx + 0.5) / SS_EYE - 0.5;
          const py = y + (sy + 0.5) / SS_EYE - 0.5;
          const s = ((px - cx) * sideDir) / rx;
          if (s >= -0.92 && s <= 1.12) {
            const ly = lowerLidY(s);
            const t = (s - 0.10) / 1.02;
            const taper = Math.max(0, 1 - t * t);
            const halfThick = (0.85 * taper + 0.25) * SCALE;
            if (Math.abs(py - ly) <= halfThick) {
              lineCov += taper;
            }
          }
          if (Math.hypot(px - dotCx, py - dotCy) <= dotRad) {
            dotCov += 1;
          }
        }
      }
      const lineAlpha = Math.round((lineCov / (SS_EYE * SS_EYE)) * 168);
      const dotAlpha = Math.round((dotCov / (SS_EYE * SS_EYE)) * 245);
      const finalA = Math.max(lineAlpha, dotAlpha);
      if (finalA > 3) {
        setPx(lashesLower, x, y, lashInk[0], lashInk[1], lashInk[2], finalA);
      }
    }
  }

  // 3) Exact almond sclera mask nestled tightly between upperLidY and lowerLidY
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const s = ((x - cx) * sideDir) / rx;
      if (s < -1.16 || s > 1.38) continue;
      const topY = upperLidY(s);
      const botY = lowerLidY(s);
      if (botY <= topY + 2) continue;

      const normX = (s - 0.11) / 1.27;
      const midY = (topY + botY) * 0.5;
      const halfH = (botY - topY) * 0.5;
      const normY = (y - midY) / halfH;

      const rSuper = Math.pow(Math.abs(normX), 2.6) + Math.pow(Math.abs(normY), 2.4);
      if (rSuper <= 1.04) {
        const edgeA = clamp((1.04 - rSuper) * 8.5, 0, 1);
        const cornerFade = 1 - smoothstep(0.84, 1.04, Math.abs(normX)) * 0.30;
        const tY = clamp((y - topY) / (botY - topY), 0, 1);
        const topShadow = Math.max(0, 1 - tY / 0.34);
        setPx(
          sclera,
          x,
          y,
          252 - topShadow * 22,
          253 - topShadow * 16,
          255 - topShadow * 6,
          edgeA * cornerFade * 255
        );
      }
    }
  }

  // 4) Pure Iris + Independent Inner Dark-Navy/Cyan Pupil Core + Glossy V-Highlights
  //    Pupil sits on its own layer (eye_R_pupil / eye_L_pupil) while iris inpaints a smooth
  //    cyan-azure gradient behind the pupil so multi-plane gaze parallax never exposes a hole!
  const pupilCy = cy - ry * 0.06;
  const pupilRx = rx * 0.44;
  const pupilRy = ry * 0.48;

  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const s = ((x - cx) * sideDir) / rx;
      if (y < upperLidY(s) - 1.5 * SCALE) continue;
      if (frontHairAll.data[(y * W + x) * 4 + 3] > 185) continue;

      const d = Math.hypot((x - cx) / (rx * 1.06), (y - cy) / (ry * 1.06));
      if (d > 1.03) continue;

      const [r, g, b, a] = getPx(master, x, y);
      if (a < 15) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (d > 0.86 && lum > 228 && sat < 24) continue;

      const edgeFade = d < 0.92 ? 1 : clamp((1.03 - d) / 0.11, 0, 1);
      const isMainVSparkle = d < 0.82 && lum > 205 && r > 155 && g > 215 && b > 235;
      const isSubCyanGlow = !isMainVSparkle && d < 0.85 && y >= cy + ry * 0.12 && g > 190 && b > 235 && r < 165;
      const tY = clamp((y - (cy - ry)) / (2 * ry), 0, 1);
      const baseIrisR = 26 + tY * 32;
      const baseIrisG = 112 + tY * 110;
      const baseIrisB = 205 + tY * 46;

      // Smooth radial pupil mask in center of iris
      const dp = Math.hypot((x - cx) / pupilRx, (y - pupilCy) / pupilRy);
      const pupilCoreW = 1 - smoothstep(0.55, 1.05, dp);

      if (isMainVSparkle) {
        setPx(hlMain, x, y, r, g, b, a * edgeFade);
        setPx(iris, x, y, baseIrisR, baseIrisG, baseIrisB, a * edgeFade);
      } else if (isSubCyanGlow) {
        setPx(hlSub, x, y, r, g, b, a * 0.88 * edgeFade);
        setPx(iris, x, y, r * 0.55 + baseIrisR * 0.45, g * 0.65 + baseIrisG * 0.35, b * 0.85 + baseIrisB * 0.15, a * edgeFade);
      } else if (b - r > 14 || lum < 175 || (d < 0.84 && sat > 14)) {
        if (pupilCoreW > 0.02) {
          // Extract dark-blue/navy pupil core cleanly onto pupil layer, and smooth cyan gradient on iris behind it
          const pR = Math.min(r, 24 + dp * 18);
          const pG = Math.min(g, 58 + dp * 38);
          const pB = Math.min(b, 142 + dp * 42);
          setPx(pupil, x, y, pR, pG, pB, a * pupilCoreW * 0.92);
          // Smoothly inpaint luminous azure-cyan iris gradient behind pupil
          const ir = r * (1 - pupilCoreW * 0.72) + baseIrisR * (pupilCoreW * 0.72);
          const ig = g * (1 - pupilCoreW * 0.72) + baseIrisG * (pupilCoreW * 0.72);
          const ib = b * (1 - pupilCoreW * 0.72) + baseIrisB * (pupilCoreW * 0.72);
          setPx(iris, x, y, ir, ig, ib, a * edgeFade);
        } else {
          setPx(iris, x, y, r, g, b, a * edgeFade);
        }
      }
    }
  }

  // Ensure smooth crisp central pupil core even where V-sparkle overlapped master
  for (let y = Math.round(pupilCy - pupilRy * 1.1); y <= Math.round(pupilCy + pupilRy * 1.1); y++) {
    for (let x = Math.round(cx - pupilRx * 1.1); x <= Math.round(cx + pupilRx * 1.1); x++) {
      const dp = Math.hypot((x - cx) / pupilRx, (y - pupilCy) / pupilRy);
      if (dp > 1.0) continue;
      const curA = pupil.data[(y * W + x) * 4 + 3];
      const targetA = Math.round((1 - smoothstep(0.45, 1.0, dp)) * 218);
      if (targetA > curA) {
        setPx(pupil, x, y, 18 + dp * 14, 48 + dp * 32, 128 + dp * 38, targetA);
      }
    }
  }

  // Smooth upper iris fill under upper lash overhang so downward gaze never shows a flat top cut
  for (let y = Math.round(cy - ry * 1.04); y <= Math.round(cy - ry * 0.48); y++) {
    for (let x = Math.round(cx - rx * 1.04); x <= Math.round(cx + rx * 1.04); x++) {
      if (iris.data[(y * W + x) * 4 + 3] > 160) continue;
      const d = Math.hypot((x - cx) / (rx * 1.03), (y - cy) / (ry * 1.03));
      if (d <= 0.99) {
        const edgeFade = d < 0.88 ? 1 : clamp((0.99 - d) / 0.11, 0, 1);
        const isRim = d > 0.84;
        setPx(iris, x, y, isRim ? 26 : 32, isRim ? 38 : 82, isRim ? 82 : 168, 255 * edgeFade);
      }
    }
  }

  // 5) Soft, delicate double-eyelid crease
  for (let x = Math.round(cx - rx * 0.95); x <= Math.round(cx + rx * 0.95); x++) {
    const t = (x - cx) / (rx * 0.95);
    const arcY = cy - ry * 1.12 + t * t * 3.0 * SCALE;
    const taper = Math.cos(t * Math.PI * 0.5);
    for (let dy = -2; dy <= 2; dy++) {
      const py = Math.round(arcY) + dy;
      const dist = Math.abs(py - arcY) / SCALE;
      const a = clamp((0.95 - dist) * taper * 78, 0, 78);
      if (a > 4) setPx(crease, x, py, 148, 112, 118, a);
    }
  }

  // 6) Native NB3 starry-eye overlay extracted cleanly from 2x sheet_expr_pout_starry.png
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      if (frontHairAll.data[(y * W + x) * 4 + 3] > 140) continue;
      const d = Math.hypot((x - cx) / (rx * 0.96), (y - cy) / (ry * 0.96));
      if (d > 0.96) continue;
      const [pr, pg, pb, pa] = getPx(poutSheet, x, y);
      if (pa < 30) continue;
      const lum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
      if (lum > 188 && pb > 188 && pg > 175) {
        const strength = smoothstep(185, 232, lum);
        const edgeFade = d < 0.84 ? 1 : clamp((0.96 - d) / 0.12, 0, 1);
        setPx(starry, x, y, pr, pg, pb, strength * edgeFade * 255);
      }
    }
  }

  // 7) Native NB3 joyful closed smile eyes from 2x sheet_expr_happy_open.png
  const cX0 = (isLeft ? 444 : 356) * SCALE;
  const cX1 = (isLeft ? 506 : 420) * SCALE;
  const cY0 = 232 * SCALE;
  const cY1 = 266 * SCALE;
  for (let y = cY0; y <= cY1; y++) {
    for (let x = cX0; x <= cX1; x++) {
      if (nearFrontHair(x, y, 2)) continue;
      const [r, g, b, a] = getPx(happySheet, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 48 && lum < 165) {
        setPx(closed, x, y, r, g, b, clamp((diff - 40) * 4.8, 0, 255));
      }
    }
  }
  keepLargestComponent(closed, cX0, cY0, cX1, cY1, 25);

  return { sclera, iris, pupil, hlMain, hlSub, starry, lashesUpper, lashesLower, crease, closed };
}

// ============================================================
// 5. NOSE, 5-LAYER AIUEO MOUTH (High-Density 16x12 Meshes!) & EYEBROWS
// ============================================================

function extractNose() {
  const nose = createEmpty(W, H);
  for (let y = 259 * SCALE; y <= 273 * SCALE; y++) {
    for (let x = 424 * SCALE; x <= 438 * SCALE; x++) {
      const [r, g, b, a] = getPx(master, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 28) setPx(nose, x, y, r, g, b, clamp((diff - 22) * 5.0, 0, 255));
    }
  }
  return nose;
}

function extractMouthLayers() {
  const closed = createEmpty(W, H);
  const cavity = createEmpty(W, H);
  const teeth = createEmpty(W, H);
  const tongue = createEmpty(W, H);
  const lipOpen = createEmpty(W, H);
  const pout = createEmpty(W, H);

  const clX0 = 406 * SCALE, clX1 = 458 * SCALE, clY0 = 290 * SCALE, clY1 = 312 * SCALE;
  for (let y = clY0; y <= clY1; y++) {
    for (let x = clX0; x <= clX1; x++) {
      const [r, g, b, a] = getPx(master, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 32) setPx(closed, x, y, r, g, b, clamp((diff - 26) * 4.8, 0, 255));
    }
  }

  const mX0 = 404 * SCALE, mX1 = 460 * SCALE, mY0 = 286 * SCALE, mY1 = 324 * SCALE;
  const mouthRaw = createEmpty(W, H);
  for (let y = mY0; y <= mY1; y++) {
    for (let x = mX0; x <= mX1; x++) {
      const [r, g, b, a] = getPx(happySheet, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 34) {
        setPx(mouthRaw, x, y, r, g, b, clamp((diff - 28) * 5.0, 0, 255));
      }
    }
  }
  keepLargestComponent(mouthRaw, mX0, mY0, mX1, mY1, 25);

  const mouthSolid = new Uint8Array(W * H);
  for (let y = mY0; y <= mY1; y++) {
    let lx = W, rx = -1;
    for (let x = mX0; x <= mX1; x++) {
      if (mouthRaw.data[(y * W + x) * 4 + 3] > 60) {
        if (x < lx) lx = x;
        if (x > rx) rx = x;
      }
    }
    if (rx > lx) {
      for (let x = lx; x <= rx; x++) mouthSolid[y * W + x] = 1;
    }
  }

  function isOuterPerimeter(x, y, thick = 5) {
    for (let dy = -thick; dy <= thick; dy++) {
      for (let dx = -thick; dx <= thick; dx++) {
        if (dx * dx + dy * dy <= thick * thick && !mouthSolid[(y + dy) * W + (x + dx)]) return true;
      }
    }
    return false;
  }

  for (let y = mY0; y <= mY1; y++) {
    const ly = y / SCALE;
    for (let x = mX0; x <= mX1; x++) {
      if (!mouthSolid[y * W + x]) continue;
      const [r, g, b] = getPx(happySheet, x, y);
      const rawA = mouthRaw.data[(y * W + x) * 4 + 3];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const nearOuter = isOuterPerimeter(x, y, 5);
      const isOuterLip = nearOuter && lum < 118 && r - b < 56;
      const isTeeth = !isOuterLip && lum > 210 && r - b < 28 && ly <= 303;
      const isTongue = !isOuterLip && !isTeeth && r > 192 && g > 106 && ly >= 301;

      const cavAlpha = nearOuter ? Math.max(rawA, 220) : 255;
      setPx(cavity, x, y, 162, 74, 86, cavAlpha);

      if (isOuterLip) {
        setPx(lipOpen, x, y, r, g, b, Math.max(rawA, 225));
      } else if (isTeeth) {
        setPx(teeth, x, y, Math.min(255, r + 4), Math.min(255, g + 4), Math.min(255, b + 6), 255);
      } else if (isTongue) {
        setPx(tongue, x, y, r, g, b, 255);
      } else if (lum < 175) {
        setPx(cavity, x, y, r, g, b, cavAlpha);
      }
    }
  }
  keepLargestComponent(teeth, mX0, mY0, mX1, mY1, 40);
  keepLargestComponent(tongue, mX0, mY0, mX1, mY1, 40);

  const pX0 = 410 * SCALE, pX1 = 454 * SCALE, pY0 = 288 * SCALE, pY1 = 324 * SCALE;
  for (let y = pY0; y <= pY1; y++) {
    for (let x = pX0; x <= pX1; x++) {
      const [r, g, b, a] = getPx(poutSheet, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 36) setPx(pout, x, y, r, g, b, clamp((diff - 30) * 5.2, 0, 255));
    }
  }
  keepLargestComponent(pout, pX0, pY0, pX1, pY1, 25);

  const shiftY = (src) => {
    const dy = Math.round(MOUTH_Y_SHIFT * SCALE);
    if (!dy) return src;
    const dst = createEmpty(W, H);
    for (let y = 0; y < SRC_H; y++) {
      const ny = y + dy;
      if (ny < 0 || ny >= H) continue;
      const srcRow = y * W * 4;
      const dstRow = ny * W * 4;
      dst.data.set(src.data.subarray(srcRow, srcRow + W * 4), dstRow);
    }
    return dst;
  };

  return {
    closed: shiftY(closed),
    cavity: shiftY(cavity),
    teeth: shiftY(teeth),
    tongue: shiftY(tongue),
    lipOpen: shiftY(lipOpen),
    pout: shiftY(pout),
  };
}

function buildEyebrow(isLeft) {
  const png = createEmpty(W, H);
  const cx = (isLeft ? 475 : 387) * SCALE;
  const cy = 216 * SCALE;
  const halfLen = 22 * SCALE;
  const dir = isLeft ? 1 : -1;
  const SS = 2;
  for (let y = cy - 12 * SCALE; y <= cy + 12 * SCALE; y++) {
    for (let x = cx - 28 * SCALE; x <= cx + 28 * SCALE; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS - 0.5;
          const py = y + (sy + 0.5) / SS - 0.5;
          const t = ((px - cx) * dir) / halfLen;
          if (Math.abs(t) > 1.0) continue;
          const curveY = cy - (1 - t * t) * 3.4 * SCALE + t * 1.4 * SCALE;
          const halfThick = 1.9 * SCALE * Math.pow(Math.max(0, 1 - t * t * 0.78), 0.65);
          const d = Math.abs(py - curveY);
          if (d <= halfThick) {
            const cov = clamp(((halfThick - d) / SCALE) * 1.6, 0, 1);
            sr += 78; sg += 54; sb += 48;
            sa += cov;
          }
        }
      }
      if (sa > 0.04) setPx(png, x, y, sr / sa, sg / sa, sb / sa, clamp((sa / (SS * SS)) * 255, 0, 255));
    }
  }
  return png;
}

function buildPortraitAvatar(src) {
  const S = 256;
  const avatar = createEmpty(S, S);
  const cropX = 262 * SCALE, cropY = 62 * SCALE, cropSize = 340 * SCALE;
  const SS = 3;
  for (let dy = 0; dy < S; dy++) {
    for (let dx = 0; dx < S; dx++) {
      let pr = 0, pg = 0, pb = 0, pa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = cropX + ((dx + (sx + 0.5) / SS) / S) * cropSize;
          const fy = cropY + ((dy + (sy + 0.5) / SS) / S) * cropSize;
          const p = getPx(src, fx, fy);
          const a = p[3] / 255;
          pa += a; pr += p[0] * a; pg += p[1] * a; pb += p[2] * a;
        }
      }
      const n = SS * SS;
      pa /= n;
      if (pa > 0.005) {
        const oi = (dy * S + dx) * 4;
        avatar.data[oi] = clamp(Math.round(pr / n / pa), 0, 255);
        avatar.data[oi + 1] = clamp(Math.round(pg / n / pa), 0, 255);
        avatar.data[oi + 2] = clamp(Math.round(pb / n / pa), 0, 255);
        avatar.data[oi + 3] = clamp(Math.round(pa * 255), 0, 255);
      }
    }
  }
  return avatar;
}

/**
 * Premultiplied-alpha exact 2x2 box downsampler (2x Retina -> 1x Mobile Lite = 50% W/H, ~75% less VRAM)
 * Zeroes RGB on fully transparent pixels for crisp WebGL2 sampling & minimal PNG size.
 */
function downsample2xTo1x(src2x) {
  const dw = Math.max(2, Math.round(src2x.width / 2));
  const dh = Math.max(2, Math.round(src2x.height / 2));
  const dst = new PNG({ width: dw, height: dh });
  const sw = src2x.width;
  const sh = src2x.height;

  for (let y = 0; y < dh; y++) {
    const sy0 = y * 2;
    const sy1 = Math.min(sh - 1, sy0 + 1);
    for (let x = 0; x < dw; x++) {
      const sx0 = x * 2;
      const sx1 = Math.min(sw - 1, sx0 + 1);
      const idxs = [
        (sy0 * sw + sx0) * 4,
        (sy0 * sw + sx1) * 4,
        (sy1 * sw + sx0) * 4,
        (sy1 * sw + sx1) * 4,
      ];
      let pr = 0, pg = 0, pb = 0, pa = 0;
      for (const si of idxs) {
        const sa = src2x.data[si + 3] / 255;
        pa += sa;
        pr += src2x.data[si] * sa;
        pg += src2x.data[si + 1] * sa;
        pb += src2x.data[si + 2] * sa;
      }
      const avgA = pa * 0.25;
      const di = (y * dw + x) * 4;
      if (avgA > 0.004) {
        dst.data[di] = clamp(Math.round(pr / pa), 0, 255);
        dst.data[di + 1] = clamp(Math.round(pg / pa), 0, 255);
        dst.data[di + 2] = clamp(Math.round(pb / pa), 0, 255);
        dst.data[di + 3] = clamp(Math.round(avgA * 255), 0, 255);
      } else {
        dst.data[di] = 0; dst.data[di + 1] = 0; dst.data[di + 2] = 0; dst.data[di + 3] = 0;
      }
    }
  }
  return dst;
}

// ============================================================
// 6. DUAL HD (2x) + MOBILE LITE (1x) ATOMIC PACK WRITER
// ============================================================

function createDualPackWriter(hdStageDir, liteStageDir, hdPackId, litePackId) {
  const hdPartsDir = path.join(hdStageDir, 'parts');
  const litePartsDir = path.join(liteStageDir, 'parts');
  fs.mkdirSync(hdPartsDir, { recursive: true });
  fs.mkdirSync(litePartsDir, { recursive: true });

  const hdPartsMeta = [];
  const litePartsMeta = [];
  const compositePng = createEmpty(W, H);
  let nextZ = 0;
  let hdPngBytes = 0;
  let litePngBytes = 0;

  function cropAndSaveDual(png, id, padLogical = 2) {
    const pad2 = padLogical * SCALE;
    let b = alphaBounds(png, 6);
    if (!b) {
      b = { minX: W / 2 - 2, minY: H / 4 - 2, maxX: W / 2 + 2, maxY: H / 4 + 2 };
    }
    const x0 = Math.max(0, Math.floor((b.minX - pad2) / SCALE) * SCALE);
    const y0 = Math.max(0, Math.floor((b.minY - pad2) / SCALE) * SCALE);
    const x1 = Math.min(W, Math.ceil((b.maxX + 1 + pad2) / SCALE) * SCALE);
    const y1 = Math.min(H, Math.ceil((b.maxY + 1 + pad2) / SCALE) * SCALE);
    const cw = Math.max(2 * SCALE, x1 - x0);
    const ch = Math.max(2 * SCALE, y1 - y0);

    const cropped2x = new PNG({ width: cw, height: ch });
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const si = ((y0 + y) * W + (x0 + x)) * 4;
        const di = (y * cw + x) * 4;
        cropped2x.data[di] = png.data[si];
        cropped2x.data[di + 1] = png.data[si + 1];
        cropped2x.data[di + 2] = png.data[si + 2];
        cropped2x.data[di + 3] = png.data[si + 3];
      }
    }
    const buf2x = PNG.sync.write(cropped2x);
    fs.writeFileSync(path.join(hdPartsDir, `${id}.png`), buf2x);
    hdPngBytes += buf2x.length;

    const cropped1x = downsample2xTo1x(cropped2x);
    const buf1x = PNG.sync.write(cropped1x);
    fs.writeFileSync(path.join(litePartsDir, `${id}.png`), buf1x);
    litePngBytes += buf1x.length;

    return {
      bounds: { x: x0 / SCALE, y: y0 / SCALE, w: cw / SCALE, h: ch / SCALE },
      texSize2x: [cw, ch],
      texSize1x: [cropped1x.width, cropped1x.height],
    };
  }

  function registerPart({
    id, name, nameZh, group, png, pivotPx, meshCols = 8, meshRows = 8,
    clipBy, opacity = 1, visible = true, includeInSanity = true,
    angleOpacity, zShiftByAngleX,
  }) {
    const { bounds } = cropAndSaveDual(png, id, 2);
    const zIndex = nextZ++;
    const pivot = [Number(pivotPx[0].toFixed(2)), Number(pivotPx[1].toFixed(2))];

    const hdMeta = {
      id,
      name,
      nameZh,
      group,
      zIndex,
      pivot,
      meshCols,
      meshRows,
      src: `./characters/${hdPackId}/parts/${id}.png`,
      bounds,
      visible,
      opacity,
    };
    if (clipBy) hdMeta.clipBy = clipBy;
    if (angleOpacity) hdMeta.angleOpacity = angleOpacity;
    if (zShiftByAngleX) hdMeta.zShiftByAngleX = zShiftByAngleX;
    hdPartsMeta.push(hdMeta);

    const liteMeta = {
      ...hdMeta,
      meshCols: Math.max(4, Math.round(meshCols * 0.5)),
      meshRows: Math.max(4, Math.round(meshRows * 0.5)),
      src: `./characters/${litePackId}/parts/${id}.png`,
    };
    litePartsMeta.push(liteMeta);

    if (includeInSanity && visible && opacity > 0) {
      for (let i = 0; i < W * H * 4; i += 4) {
        const sa = (png.data[i + 3] / 255) * opacity;
        if (sa <= 0.001) continue;
        const da = compositePng.data[i + 3] / 255;
        const oa = sa + da * (1 - sa);
        compositePng.data[i] = Math.round((png.data[i] * sa + compositePng.data[i] * da * (1 - sa)) / oa);
        compositePng.data[i + 1] = Math.round((png.data[i + 1] * sa + compositePng.data[i + 1] * da * (1 - sa)) / oa);
        compositePng.data[i + 2] = Math.round((png.data[i + 2] * sa + compositePng.data[i + 2] * da * (1 - sa)) / oa);
        compositePng.data[i + 3] = Math.round(oa * 255);
      }
    }
  }

  function writeAvatar(avatarPng) {
    const hdBuf = PNG.sync.write(avatarPng);
    fs.writeFileSync(path.join(hdStageDir, 'avatar.png'), hdBuf);
    const liteAvatar = downsample2xTo1x(avatarPng);
    const liteBuf = PNG.sync.write(liteAvatar);
    fs.writeFileSync(path.join(liteStageDir, 'avatar.png'), liteBuf);
  }

  function commit(hdHeader, liteHeader, sanityOutPath) {
    const sortedHd = [...hdPartsMeta].sort((a, b) => a.zIndex - b.zIndex);
    const sortedLite = [...litePartsMeta].sort((a, b) => a.zIndex - b.zIndex);

    const hdRig = {
      schema: 2,
      ...hdHeader,
      canvasWidth: LOGICAL_W,
      canvasHeight: LOGICAL_H,
      parts: sortedHd,
    };
    const liteRig = {
      schema: 2,
      ...liteHeader,
      canvasWidth: LOGICAL_W,
      canvasHeight: LOGICAL_H,
      parts: sortedLite,
    };

    fs.writeFileSync(path.join(hdStageDir, 'rig.json'), JSON.stringify(hdRig, null, 2));
    fs.writeFileSync(path.join(liteStageDir, 'rig.json'), JSON.stringify(liteRig, null, 2));

    for (const p of sortedHd) {
      if (!fs.existsSync(path.join(hdPartsDir, `${p.id}.png`))) {
        throw new Error(`HD staging verification failed: missing ${p.id}.png`);
      }
      if (!fs.existsSync(path.join(litePartsDir, `${p.id}.png`))) {
        throw new Error(`Lite staging verification failed: missing ${p.id}.png`);
      }
    }
    if (sanityOutPath) {
      fs.writeFileSync(sanityOutPath, PNG.sync.write(compositePng));
    }
    return { hdRig, liteRig, hdPngBytes, litePngBytes };
  }

  return { registerPart, writeAvatar, commit };
}

// ============================================================
// 7. ASSEMBLE & COMMIT DUAL HD (2x) + MOBILE LITE (1x) PACKS
// ============================================================

const hair = extractHairLayers();
const body = extractBodyLayers();
const neckShadow = buildNeckShadow(body.bodyInner);
const earR = buildEar(false);
const earL = buildEar(true);
const nose = extractNose();
const eyeR = extractCommercialEye(EYE_R_CENTER[0], EYE_R_CENTER[1], false);
const eyeL = extractCommercialEye(EYE_L_CENTER[0], EYE_L_CENTER[1], true);
const mouth = extractMouthLayers();
const browR = buildEyebrow(false);
const browL = buildEyebrow(true);

// Measure exact shoe sole bottom logical Y for floorY
const shoeRBounds = alphaBounds(body.shoeR, 20);
const shoeLBounds = alphaBounds(body.shoeL, 20);
const soleMaxY2x = Math.max(shoeRBounds ? shoeRBounds.maxY : 3366, shoeLBounds ? shoeLBounds.maxY : 3366);
const FLOOR_Y = Number(((soleMaxY2x + 1) / SCALE).toFixed(1));

const hdStageDir = path.join(os.tmpdir(), `axia-aoi-2x-${process.pid}-${Date.now()}`);
const liteStageDir = path.join(os.tmpdir(), `axia-aoi-lite-${process.pid}-${Date.now()}`);
const writer = createDualPackWriter(hdStageDir, liteStageDir, PACK_ID, LITE_PACK_ID);

try {
  // Unified Continuous Back Hair (zero split seams when swaying!)
  writer.registerPart({ id: 'back_hair', name: 'Back Hair (Bob S-Wave)', nameZh: '后发（栗色短发摆锤）', group: 'hair', png: hair.backCore, pivotPx: [432, 160], meshCols: 16, meshRows: 16 });

  // Arms & Back-Layer Swappable Poses (BEHIND torso & sailor collar -> 0% collar cropping!)
  writer.registerPart({ id: 'arm_R', name: 'Right Arm & Cold-Shoulder Sleeve', nameZh: '右臂与露肩泡泡袖', group: 'body', png: body.armR, pivotPx: [316, 444], meshCols: 10, meshRows: 14 });
  writer.registerPart({ id: 'arm_L', name: 'Left Arm & Cold-Shoulder Sleeve', nameZh: '左臂与露肩泡泡袖', group: 'body', png: body.armL, pivotPx: [548, 444], meshCols: 10, meshRows: 14 });
  if (poseCheer) {
    writer.registerPart({ id: 'pose_cheer', name: 'Cheer Arm Pose', nameZh: '元气应援手势', group: 'body', png: poseCheer, pivotPx: [432, 460], meshCols: 14, meshRows: 12, visible: false, includeInSanity: false });
  }
  if (poseMic) {
    writer.registerPart({ id: 'pose_mic_back', name: 'Welcome Pose Shoulders (Back)', nameZh: '舞台麦克风肩袖底模', group: 'body', png: poseMic, pivotPx: [432, 460], meshCols: 12, meshRows: 12, visible: false, includeInSanity: false });
  }
  if (poseThink) {
    writer.registerPart({ id: 'pose_think_back', name: 'Thinking Pose Shoulders (Back)', nameZh: '托腮思考肩袖底模', group: 'body', png: poseThink, pivotPx: [432, 460], meshCols: 12, meshRows: 12, visible: false, includeInSanity: false });
  }

  // Full-Body Lower Limbs (separated thighs/stockings + Mary-Jane shoes!)
  writer.registerPart({ id: 'leg_R', name: 'Right Thigh & Stocking', nameZh: '右腿与过膝袜', group: 'body', png: body.legR, pivotPx: [364, 920], meshCols: 10, meshRows: 24 });
  writer.registerPart({ id: 'leg_L', name: 'Left Thigh & Stocking', nameZh: '左腿与过膝袜', group: 'body', png: body.legL, pivotPx: [500, 920], meshCols: 10, meshRows: 24 });
  writer.registerPart({ id: 'shoe_R', name: 'Right Mary-Jane Shoe', nameZh: '右脚玛丽珍蓝带鞋', group: 'body', png: body.shoeR, pivotPx: [374, 1528], meshCols: 8, meshRows: 8 });
  writer.registerPart({ id: 'shoe_L', name: 'Left Mary-Jane Shoe', nameZh: '左脚玛丽珍蓝带鞋', group: 'body', png: body.shoeL, pivotPx: [490, 1528], meshCols: 8, meshRows: 8 });

  // Torso, Back-of-Collar Flaps (behind neck!), Neck Shadow, Pleated Skirt, Sailor Blouse & Front Sailor Collar
  if (alphaBounds(body.collarBack, 16)) {
    writer.registerPart({ id: 'collar_back', name: 'Sailor Collar Inner Back', nameZh: '深蓝水手领内衬（颈后）', group: 'body', png: body.collarBack, pivotPx: [432, 372], meshCols: 8, meshRows: 4 });
  }
  writer.registerPart({ id: 'body_inner', name: 'Extended Neck & Torso Backing', nameZh: '延伸颈与躯干内衬', group: 'body', png: body.bodyInner, pivotPx: [432, 540], meshCols: 12, meshRows: 18 });
  writer.registerPart({ id: 'neck_shadow', name: 'Dynamic Chin Shadow', nameZh: '动态下颌颈影', group: 'body', png: neckShadow, pivotPx: [432, 354], meshCols: 6, meshRows: 4, clipBy: 'body_inner' });
  writer.registerPart({ id: 'skirt_pleated', name: 'Pleated Skirt (Cloth Physics)', nameZh: '深蓝条纹百褶裙（布料物理）', group: 'body', png: body.skirtPleated, pivotPx: [432, 682], meshCols: 16, meshRows: 14 });
  writer.registerPart({ id: 'jacket_torso', name: 'Sailor Cold-Shoulder Blouse', nameZh: '白色水手露肩上衣', group: 'body', png: body.jacketTorso, pivotPx: [432, 540], meshCols: 14, meshRows: 12 });
  writer.registerPart({ id: 'collar_front', name: 'Sailor Collar V-Flap', nameZh: '深蓝水手领片（蓝条纹）', group: 'body', png: body.collarFront, pivotPx: [432, 412], meshCols: 12, meshRows: 8 });

  // Head Base & Ears (angle-driven far-ear fade for clean 9-axis turns)
  writer.registerPart({
    id: 'ear_R',
    name: 'Right Ear (Rear Parallax)',
    nameZh: '右耳（反视差景深）',
    group: 'head',
    png: earR,
    pivotPx: [344, 266],
    meshCols: 4,
    meshRows: 4,
    angleOpacity: { x: { minOpacity: 0.15, maxOpacity: 1, fadeInStart: -29, fadeInEnd: -16 } },
  });
  writer.registerPart({
    id: 'ear_L',
    name: 'Left Ear (Rear Parallax)',
    nameZh: '左耳（反视差景深）',
    group: 'head',
    png: earL,
    pivotPx: [520, 266],
    meshCols: 4,
    meshRows: 4,
    angleOpacity: { x: { minOpacity: 0.15, maxOpacity: 1, fadeOutStart: 16, fadeOutEnd: 29 } },
  });
  writer.registerPart({ id: 'face_base', name: 'Earless Face (4x4 Bezier)', nameZh: '无耳脸部底模（四阶贝塞尔）', group: 'head', png: faceClean, pivotPx: HEAD_PIVOT, meshCols: 14, meshRows: 14 });
  writer.registerPart({ id: 'nose', name: 'Nose (+2.5D Parallax)', nameZh: '鼻尖（高景深视差）', group: 'face', png: nose, pivotPx: [431, 266], meshCols: 4, meshRows: 4 });
  if (fxBlush) {
    writer.registerPart({ id: 'fx_blush', name: 'Flustered Blush Overlay', nameZh: '害羞红晕特效', group: 'face', png: fxBlush, pivotPx: [432, 276], meshCols: 8, meshRows: 4, visible: false, includeInSanity: false });
  }

  // 8-Layer Jelly Eyes (with separated Pupil/Iris multi-plane parallax!)
  writer.registerPart({ id: 'eye_R_sclera', name: 'Right Sclera (Mask)', nameZh: '右眼眼白（蒙版）', group: 'face', png: eyeR.sclera, pivotPx: EYE_R_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_L_sclera', name: 'Left Sclera (Mask)', nameZh: '左眼眼白（蒙版）', group: 'face', png: eyeL.sclera, pivotPx: EYE_L_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_R_iris', name: 'Right Cyan Iris (Jelly)', nameZh: '右眼蔚蓝虹膜（果冻物理）', group: 'face', png: eyeR.iris, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 6, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_iris', name: 'Left Cyan Iris (Jelly)', nameZh: '左眼蔚蓝虹膜（果冻物理）', group: 'face', png: eyeL.iris, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 6, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_pupil', name: 'Right Deep-Azure Pupil', nameZh: '右眼深蓝瞳核（多层视差）', group: 'face', png: eyeR.pupil, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 6, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_pupil', name: 'Left Deep-Azure Pupil', nameZh: '左眼深蓝瞳核（多层视差）', group: 'face', png: eyeL.pupil, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 6, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_highlight_sub', name: 'Right Cyan Sub-Glow', nameZh: '右眼青光次高光', group: 'face', png: eyeR.hlSub, pivotPx: EYE_R_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_highlight_sub', name: 'Left Cyan Sub-Glow', nameZh: '左眼青光次高光', group: 'face', png: eyeL.hlSub, pivotPx: EYE_L_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_highlight_main', name: 'Right V-Sparkle Highlight', nameZh: '右眼果冻主高光', group: 'face', png: eyeR.hlMain, pivotPx: EYE_R_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_highlight_main', name: 'Left V-Sparkle Highlight', nameZh: '左眼果冻主高光', group: 'face', png: eyeL.hlMain, pivotPx: EYE_L_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_starry', name: 'Right Azure Starry Overlay', nameZh: '右眼星芒（星星眼）', group: 'face', png: eyeR.starry, pivotPx: EYE_R_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_R_sclera', includeInSanity: false });
  writer.registerPart({ id: 'eye_L_starry', name: 'Left Azure Starry Overlay', nameZh: '左眼星芒（星星眼）', group: 'face', png: eyeL.starry, pivotPx: EYE_L_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_L_sclera', includeInSanity: false });
  writer.registerPart({ id: 'eye_R_lashes_lower', name: 'Right Lower Lash', nameZh: '右眼下睫毛', group: 'face', png: eyeR.lashesLower, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 4 });
  writer.registerPart({ id: 'eye_L_lashes_lower', name: 'Left Lower Lash', nameZh: '左眼下睫毛', group: 'face', png: eyeL.lashesLower, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 4 });
  writer.registerPart({ id: 'eye_R_lashes_upper', name: 'Right Upper Lash', nameZh: '右眼上睫毛（路径变形）', group: 'face', png: eyeR.lashesUpper, pivotPx: EYE_R_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_L_lashes_upper', name: 'Left Upper Lash', nameZh: '左眼上睫毛（路径变形）', group: 'face', png: eyeL.lashesUpper, pivotPx: EYE_L_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_R_crease', name: 'Right Double Eyelid', nameZh: '右眼双眼皮褶皱', group: 'face', png: eyeR.crease, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 4 });
  writer.registerPart({ id: 'eye_L_crease', name: 'Left Double Eyelid', nameZh: '左眼双眼皮褶皱', group: 'face', png: eyeL.crease, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 4 });
  writer.registerPart({ id: 'eye_R_closed', name: 'Right Closed Smile', nameZh: '右眼微笑闭眼', group: 'face', png: eyeR.closed, pivotPx: EYE_R_CENTER, meshCols: 8, meshRows: 4, includeInSanity: false });
  writer.registerPart({ id: 'eye_L_closed', name: 'Left Closed Smile', nameZh: '左眼微笑闭眼', group: 'face', png: eyeL.closed, pivotPx: EYE_L_CENTER, meshCols: 8, meshRows: 4, includeInSanity: false });

  // 5-Layer AIUEO / VBridger Mouth (High-Density 16x12 meshes for crisp vowel deformation!)
  writer.registerPart({ id: 'mouth_cavity', name: 'Mouth Cavity (Mask)', nameZh: '口腔内腔（蒙版）', group: 'face', png: mouth.cavity, pivotPx: MOUTH_CENTER, meshCols: 16, meshRows: 12, includeInSanity: false });
  writer.registerPart({ id: 'mouth_tongue', name: 'Mouth Tongue', nameZh: '口腔舌头', group: 'face', png: mouth.tongue, pivotPx: MOUTH_CENTER, meshCols: 16, meshRows: 12, clipBy: 'mouth_cavity', includeInSanity: false });
  writer.registerPart({ id: 'mouth_teeth', name: 'Upper Teeth', nameZh: '上排牙齿', group: 'face', png: mouth.teeth, pivotPx: MOUTH_CENTER, meshCols: 16, meshRows: 12, clipBy: 'mouth_cavity', includeInSanity: false });
  writer.registerPart({ id: 'mouth_lip_open', name: 'Open Mouth Lips', nameZh: '张嘴唇线（AIUEO）', group: 'face', png: mouth.lipOpen, pivotPx: MOUTH_CENTER, meshCols: 16, meshRows: 12, includeInSanity: false });
  writer.registerPart({ id: 'mouth_pout', name: 'O/U Pout Mouth', nameZh: '嘟嘴口型（O/U）', group: 'face', png: mouth.pout, pivotPx: MOUTH_CENTER, meshCols: 16, meshRows: 12, includeInSanity: false });
  writer.registerPart({ id: 'mouth_closed', name: 'Closed Smile Mouth', nameZh: '闭口微笑唇线', group: 'face', png: mouth.closed, pivotPx: MOUTH_CENTER, meshCols: 16, meshRows: 12 });

  // Brows & Face-level Shock Overlay
  writer.registerPart({ id: 'brow_R', name: 'Right Eyebrow', nameZh: '右眉（三段贝塞尔）', group: 'face', png: browR, pivotPx: [387, 216], meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'brow_L', name: 'Left Eyebrow', nameZh: '左眉（三段贝塞尔）', group: 'face', png: browL, pivotPx: [475, 216], meshCols: 8, meshRows: 4 });
  if (fxShock) {
    writer.registerPart({ id: 'fx_shock', name: 'Shocked Gloom & Sweat Overlay', nameZh: '惊吓阴影与冷汗特效', group: 'face', png: fxShock, pivotPx: [432, 232], meshCols: 8, meshRows: 6, visible: false, includeInSanity: false });
  }

  // Extract ONLY foreground hands/mic for front-layer pose_* (since pose_*_back renders 100% of shoulders & straps behind collar_front!)
  function extractPoseForeground(srcPng, kind) {
    const out = createEmpty(W, H);
    for (let y = 330 * SCALE; y <= 760 * SCALE; y++) {
      const ly = y / SCALE;
      for (let x = 260 * SCALE; x <= 600 * SCALE; x++) {
        const lx = x / SCALE;
        const idx = (y * W + x) * 4;
        const pa = srcPng.data[idx + 3];
        if (pa === 0) continue;

        let keep = false;
        if (kind === 'mic') {
          // Keep ONLY foreground mic head, mic shaft, left hand, and raised right hand/forearm!
          // Strictly exclude dark shoulder straps & bare upper shoulders (pose_mic_back renders them behind collar_front!).
          const leftBound = interpPiecewise(ly, [
            [340, 362], [405, 358], [420, 348], [442, 336], [468, 306], [520, 275],
          ]);
          const rightBound = interpPiecewise(ly, [
            [340, 498], [405, 502], [420, 508], [442, 518], [468, 546], [520, 575],
          ]);
          const pr = srcPng.data[idx], pg = srcPng.data[idx + 1], pb = srcPng.data[idx + 2];
          const pLum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
          // In the outer collar-wing overlap band (y=375..452), exclude dark shoulder-strap pixels completely
          const inOuterWing = ly >= 375 && ly <= 452 && (lx < 362 || lx > 500);
          const isDarkStrap = inOuterWing && pLum < 125 && pb - pr < 24;
          keep = !isDarkStrap && lx >= leftBound && lx <= rightBound;
        } else if (kind === 'think') {
          // Keep ONLY foreground raised thinking hand & forearm (lx=342..446)!
          const leftBound = interpPiecewise(ly, [
            [340, 366], [410, 360], [435, 348], [465, 336], [540, 310],
          ]);
          keep = lx >= leftBound && lx <= 452;
        }
        if (keep) {
          out.data[idx] = srcPng.data[idx];
          out.data[idx + 1] = srcPng.data[idx + 1];
          out.data[idx + 2] = srcPng.data[idx + 2];
          out.data[idx + 3] = pa;
        }
      }
    }
    return out;
  }

  // Foreground Swappable Arm Poses (hands & mic IN FRONT of sailor collar; shoulders/straps are on pose_*_back BEHIND collar!)
  if (poseMic) {
    writer.registerPart({ id: 'pose_mic', name: 'Welcome Mic Hands (Front)', nameZh: '舞台麦克风双手（前景）', group: 'body', png: extractPoseForeground(poseMic, 'mic'), pivotPx: [432, 460], meshCols: 12, meshRows: 12, visible: false, includeInSanity: false });
  }
  if (poseThink) {
    writer.registerPart({ id: 'pose_think', name: 'Thinking Hand (Front)', nameZh: '托腮思考手势（前景）', group: 'body', png: extractPoseForeground(poseThink, 'think'), pivotPx: [432, 460], meshCols: 12, meshRows: 12, visible: false, includeInSanity: false });
  }

  // Unified Continuous High-Density Side Bob Hair & Bangs (zero split seams when swaying!) + Independent Clips & Ahoge
  writer.registerPart({ id: 'hair_side_R', name: 'Right Side Bob Hair', nameZh: '右侧鬓发（连体网格）', group: 'hair', png: hair.sideR, pivotPx: [340, 172], meshCols: 12, meshRows: 18 });
  writer.registerPart({ id: 'hair_side_L', name: 'Left Side Bob Hair', nameZh: '左侧鬓发（连体网格）', group: 'hair', png: hair.sideL, pivotPx: [524, 172], meshCols: 12, meshRows: 18 });
  writer.registerPart({ id: 'hair_bangs', name: 'Front Bangs & Crown', nameZh: '前刘海与顶发（连体网格）', group: 'hair', png: hair.bangsC, pivotPx: [432, 128], meshCols: 18, meshRows: 14 });
  writer.registerPart({ id: 'hairclip_top', name: 'Upper Blue Hair Clip', nameZh: '上枚蔚蓝发卡', group: 'accessory', png: hair.clipTop, pivotPx: [362, 170], meshCols: 4, meshRows: 4 });
  writer.registerPart({ id: 'hairclip_bot', name: 'Lower Blue Hair Clip', nameZh: '下枚蔚蓝发卡', group: 'accessory', png: hair.clipBot, pivotPx: [360, 185], meshCols: 4, meshRows: 4 });
  writer.registerPart({ id: 'ahoge', name: 'Top-Left Stray Ahoge', nameZh: '呆毛（高弹物理）', group: 'hair', png: hair.ahoge, pivotPx: [360, 88], meshCols: 6, meshRows: 6 });

  // Foreground Expression FX Overlays
  if (fxSparkle) {
    writer.registerPart({ id: 'fx_sparkle', name: 'Hype Cyan Sparkles Overlay', nameZh: '高能星光闪耀特效', group: 'face', png: fxSparkle, pivotPx: [432, 240], meshCols: 8, meshRows: 6, visible: false, includeInSanity: false });
  }
  if (fxAnger) {
    writer.registerPart({ id: 'fx_anger', name: 'Teasing Anger Vein Overlay', nameZh: '挑逗青筋特效', group: 'face', png: fxAnger, pivotPx: [512, 150], meshCols: 4, meshRows: 4, visible: false, includeInSanity: false });
  }

  writer.writeAvatar(buildPortraitAvatar(master));

  // Measured 9-axis bob-hair volume grids countering faceTurn's long-hair keyform pull (-26px on side bob,
  // +39px inward pinch on far back_hair, +30px crown/back_hair separation) so Axia's rounded bob stays unified on ±30° yaw.
  const makeBobGrid = (colDx, rowWeights) => {
    const dx = [];
    const dy = new Array(16).fill(0);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        dx.push(Number((colDx[c] * rowWeights[r]).toFixed(2)));
      }
    }
    return { dx, dy };
  };
  const bobRowW = [0.45, 0.85, 1.0, 1.0];
  const crownRowW = [0.85, 1.0, 0.85, 0.7];
  const backRowW = [0.7, 0.9, 1.0, 1.0];

  const sharedAnchors = {
    headPivot: HEAD_PIVOT,
    neckPivot: NECK_PIVOT,
    hipPivot: HIP_PIVOT,
    floorY: FLOOR_Y,
    eyeLCenter: EYE_L_CENTER,
    eyeRCenter: EYE_R_CENTER,
    mouthCenter: MOUTH_CENTER,
    bust: {
      left: [480, 520],
      right: [384, 520],
      radius: [48, 52],
      amount: 0.65,
    },
    faceTurn: { chinHeight: 1.132 },
    head9Axis: {
      version: 1,
      parallaxScale: 1,
      groups: {},
      parts: {
        back_hair: {
          left: makeBobGrid([-20, -14, -12, -14], backRowW),
          right: makeBobGrid([14, 12, 14, 20], backRowW),
        },
        hair_side_R: {
          // Uniform outward counter-shift across ALL columns (including inner cheek edge c=2,3)
          // so side bob frames the face cleanly instead of pulling inward into the cheek/eye!
          left: makeBobGrid([-18, -16, -14, -12], bobRowW),
          right: makeBobGrid([-24, -22, -20, -18], bobRowW),
        },
        hair_side_L: {
          left: makeBobGrid([18, 20, 22, 24], bobRowW),
          right: makeBobGrid([12, 14, 16, 18], bobRowW),
        },
        hair_bangs: {
          left: makeBobGrid([-4, 2, 10, 16], crownRowW),
          right: makeBobGrid([-16, -10, -2, 4], crownRowW),
        },
      },
    },
  };

  const { hdRig, liteRig, hdPngBytes, litePngBytes } = writer.commit(
    {
      modelName: 'Axia Aoi · Full-Body Commercial NB3 Live2D v3 (2x Retina)',
      version: '3.0.0-fullbody-2x-hd',
      ...sharedAnchors,
    },
    {
      modelName: 'Axia Aoi (Lite) · Full-Body Mobile Live2D v3 (1x)',
      version: '3.0.0-fullbody-1x-lite',
      ...sharedAnchors,
    },
    SANITY_PATH
  );

  fs.rmSync(TARGET_DIR, { recursive: true, force: true });
  fs.cpSync(hdStageDir, TARGET_DIR, { recursive: true });
  fs.rmSync(hdStageDir, { recursive: true, force: true });

  fs.rmSync(LITE_TARGET_DIR, { recursive: true, force: true });
  fs.cpSync(liteStageDir, LITE_TARGET_DIR, { recursive: true });
  fs.rmSync(liteStageDir, { recursive: true, force: true });

  console.log(
    `SUCCESS [HD 2x]: Committed ${hdRig.parts.length} parts (${(hdPngBytes / 1024).toFixed(1)} KB PNGs, ${LOGICAL_W}x${LOGICAL_H} logical, hipPivot=${JSON.stringify(HIP_PIVOT)}, floorY=${FLOOR_Y}) -> ${TARGET_DIR}`
  );
  console.log(
    `SUCCESS [Lite 1x]: Committed ${liteRig.parts.length} parts (${(litePngBytes / 1024).toFixed(1)} KB PNGs, ${((1 - litePngBytes / hdPngBytes) * 100).toFixed(1)}% smaller) -> ${LITE_TARGET_DIR}`
  );
  console.log(`2x Full-body sanity composite written to ${SANITY_PATH}`);
} catch (err) {
  if (fs.existsSync(hdStageDir)) fs.rmSync(hdStageDir, { recursive: true, force: true });
  if (fs.existsSync(liteStageDir)) fs.rmSync(liteStageDir, { recursive: true, force: true });
  throw err;
}
