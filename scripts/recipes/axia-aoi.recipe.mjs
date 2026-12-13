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

// Logical canvas stays 864x1152 so all WebGL2 physics/parallax/gaze amplitudes remain 100% native,
// while every cropped part PNG is emitted at exact 2x Retina resolution (1728x2304)!
const LOGICAL_W = 864;
const LOGICAL_H = 1152;
const SCALE = 2;
const W = LOGICAL_W * SCALE; // 1728
const H = LOGICAL_H * SCALE; // 2304

const PACK_ID = 'axia-aoi';
const SRC_DIR = process.env.AXIA_AOI_SRC_DIR || path.join(REPO_ROOT, 'assets-src', 'axia-aoi-2x');
const TARGET_DIR = path.join(REPO_ROOT, 'public', 'characters', PACK_ID);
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

// ---------- Resampling & Alpha Hygiene Helpers ----------

function cubicW(t) {
  const a = -0.5;
  const x = Math.abs(t);
  if (x <= 1) return (a + 2) * x * x * x - (a + 3) * x * x + 1;
  if (x < 2) return a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a;
  return 0;
}

/**
 * Resamples any 3:4 NB3 sheet (e.g. 1752x2336) cleanly to exact 1728x2304 using premultiplied-alpha
 * Catmull-Rom bicubic filtering, and zeroes RGB on fully transparent pixels for crisp edges & tiny PNGs.
 */
function normalizeSheetTo2x(rawPng, label) {
  const rgba = extractLayerAlpha(rawPng, { mode: 'native', label });
  const ratio = rgba.width / rgba.height;
  if (Math.abs(ratio - 0.75) > 0.01) {
    throw new Error(`${label}: expected 3:4 aspect ratio, got ${rgba.width}x${rgba.height}`);
  }
  let out;
  if (rgba.width === W && rgba.height === H) {
    out = rgba;
  } else {
    const SW = rgba.width;
    const SH = rgba.height;
    out = createEmpty(W, H);
    const scaleX = SW / W;
    const scaleY = SH / H;
    for (let dy = 0; dy < H; dy++) {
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
  // Zero hidden RGB garbage on alpha==0 pixels
  for (let i = 0; i < out.data.length; i += 4) {
    if (out.data[i + 3] === 0) {
      out.data[i] = 0;
      out.data[i + 1] = 0;
      out.data[i + 2] = 0;
    }
  }
  return out;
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

// Optional 2x RGBA extras (expression FX overlays & swappable arm poses)
const EXTRAS_DIR = path.join(SRC_DIR, 'extras');
function loadOptionalExtra(filename) {
  const full = path.join(EXTRAS_DIR, filename);
  if (!fs.existsSync(full)) return null;
  const raw = PNG.sync.read(fs.readFileSync(full));
  return normalizeSheetTo2x(raw, `extras/${filename}`);
}
const fxBlush = loadOptionalExtra('fx_blush.png');
const fxShock = loadOptionalExtra('fx_shock.png');
const fxSparkle = loadOptionalExtra('fx_sparkle.png');
const fxAnger = loadOptionalExtra('fx_anger.png');
const poseCheer = loadOptionalExtra('pose_cheer.png');
const poseMic = loadOptionalExtra('pose_mic.png');
const poseThink = loadOptionalExtra('pose_think.png');

console.log(
  `Validated & normalized all 7 native-RGBA 2x NB3 sheets in ${SRC_DIR} -> ${W}x${H} (nativeAlpha=${hasNativeAlpha(bodyRaw)}).`
);

// ---------- Pixel Helpers (in 2x 1728x2304 space) ----------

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

// ---------- Key Anatomical Landmarks (Logical 864x1152 units) ----------
const HEAD_PIVOT = [432.0, 336.0];
const NECK_PIVOT = [432.0, 376.0];
const EYE_R_CENTER = [386.1, 250.4];
const EYE_L_CENTER = [475.6, 251.0];
const MOUTH_Y_SHIFT = 8; // Logical px downward offset for balanced nose-to-mouth-to-chin spacing
const MOUTH_CENTER = [432.0, 304.0 + MOUTH_Y_SHIFT];

// Contours in logical 864x1152 coordinates (multiplied by SCALE when querying in 2x space)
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

/** Keep only connected components touching or near (seedX, seedY), or the largest component in bbox */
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
// 1. HAIR DECOMPOSITION (Native NB3 back_hair + front_hair)
// ============================================================

function extractHairLayers() {
  const ahoge = createEmpty(W, H);
  const clips = createEmpty(W, H);
  const bangs = createEmpty(W, H);
  const sideR = createEmpty(W, H);
  const sideL = createEmpty(W, H);
  const backHair = createEmpty(W, H);

  // A. Peel ahoge (tiny top-left stray hair tuft)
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
        if (rootFade > 0.5) ahogeMask[y * W + x] = 1;
      }
    }
  }

  // B. Peel the two iconic bright blue rectangular hair clips
  const blueCore = new Uint8Array(W * H);
  for (let y = 156 * SCALE; y <= 200 * SCALE; y++) {
    for (let x = 338 * SCALE; x <= 385 * SCALE; x++) {
      const i = (y * W + x) * 4;
      const [r, g, b, a] = [frontHairAll.data[i], frontHairAll.data[i + 1], frontHairAll.data[i + 2], frontHairAll.data[i + 3]];
      if (a > 120 && b - r > 32 && b > 120) blueCore[y * W + x] = 1;
    }
  }
  const clipMask = new Uint8Array(W * H);
  const wideR = 4 * SCALE;
  const tightR = 3 * SCALE;
  for (let y = 154 * SCALE; y <= 202 * SCALE; y++) {
    for (let x = 336 * SCALE; x <= 387 * SCALE; x++) {
      let minD2 = 9999;
      for (let dy = -wideR; dy <= wideR; dy++) {
        for (let dx = -wideR; dx <= wideR; dx++) {
          const d2 = dx * dx + dy * dy;
          if (d2 < minD2 && d2 <= wideR * wideR && blueCore[(y + dy) * W + (x + dx)]) {
            minD2 = d2;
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
          setPx(clips, x, y, r, g, b, a);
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
  for (let y = 154 * SCALE; y <= 202 * SCALE; y++) {
    for (let x = 336 * SCALE; x <= 387 * SCALE; x++) {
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

  // C. Split frontHairClean cleanly into hair_bangs + hair_side_R + hair_side_L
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

      if (ly <= 156) {
        setPx(bangs, x, y, r, g, b, a);
      } else if (ly <= 248 && lx >= splitL - 8 && lx <= splitR + 8) {
        const feL = smoothstep(splitL - 8, splitL + 4, lx);
        const feR = 1 - smoothstep(splitR - 4, splitR + 8, lx);
        const yMix = smoothstep(156, 178, ly);
        const bw = 1 * (1 - yMix) + feL * feR * yMix;
        if (bw > 0.01) setPx(bangs, x, y, r, g, b, a * bw);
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

  // D. Use native NB3 sheet_back_hair.png directly!
  // Gently shade the lower interior behind the neck slightly darker (ambient occlusion) so it gives lush 2.5D depth
  // while preserving 100% of NB3's crisp bob tips and hair strands!
  for (let y = 58 * SCALE; y <= 410 * SCALE; y++) {
    const ly = y / SCALE;
    for (let x = 285 * SCALE; x <= 585 * SCALE; x++) {
      const i = (y * W + x) * 4;
      const a = backHairSrc.data[i + 3];
      if (a === 0) continue;
      const lx = x / SCALE;
      const dx = (lx - 432) / 110;
      const neckAO = smoothstep(260, 355, ly) * Math.exp(-dx * dx * 2.2) * 0.24;
      const r = backHairSrc.data[i] * (1 - neckAO);
      const g = backHairSrc.data[i + 1] * (1 - neckAO * 1.05);
      const b = backHairSrc.data[i + 2] * (1 - neckAO * 0.92);
      setPx(backHair, x, y, r, g, b, a);
    }
  }

  return { ahoge, clips, bangs, sideR, sideL, backHair };
}

// ============================================================
// 2. BODY, ARMS, PLEATED SKIRT & SAILOR BLOUSE (Native NB3 sheet_body_nohair!)
// ============================================================

function extractBodyLayers() {
  const armR = createEmpty(W, H);
  const armL = createEmpty(W, H);
  const bodyInner = createEmpty(W, H);
  const skirtPleated = createEmpty(W, H);
  const jacketTorso = createEmpty(W, H);

  // A. body_inner: Native NB3 extended neck + bare collarbones + torso backing + thighs/stockings!
  // 1) Entire NB3 extended neck & upper chest skin directly from sheet_body_nohair (y=310..450 logical)
  for (let y = 310 * SCALE; y <= 450 * SCALE; y++) {
    const ly = y / SCALE;
    for (let x = 365 * SCALE; x <= 499 * SCALE; x++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a < 8) continue;
      if (ly < 368 || (r > 170 && g > 130)) {
        setPx(bodyInner, x, y, r, g, b, a);
      } else {
        // Keep dark neck outline pixels cleanly connected down into collarbone
        const lx = x / SCALE;
        if (Math.abs(lx - 432) < 34 && ly < 386) setPx(bodyInner, x, y, r, g, b, a);
      }
    }
  }
  // 2) Central torso backing behind blouse & waistband (y=375..710 logical)
  for (let y = 375 * SCALE; y <= 710 * SCALE; y++) {
    const ly = y / SCALE;
    const lxMin = (interpPiecewise(ly, BODICE_LEFT_PTS) + 4) * SCALE;
    const lxMax = (interpPiecewise(ly, BODICE_RIGHT_PTS) - 4) * SCALE;
    for (let x = Math.floor(lxMin); x <= Math.ceil(lxMax); x++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a > 10) blendOver(bodyInner, x, y, r, g, b, a);
    }
  }
  // 3) Measure EXACT per-column pleated skirt bottom hem directly from cleanBody!
  // At each column x, scan down through the skirt (y=900..1024 logical) and find the lowest y
  // where a horizontal band [x-10..x+10] is predominantly dark skirt / blue stripe (ignores narrow 4px thigh outlines!).
  const skirtHemY = new Int32Array(W).fill(0);
  const bandHalf = 9 * SCALE;
  for (let x = 195 * SCALE; x <= 669 * SCALE; x++) {
    let lastSkirtY = 0;
    for (let y = 890 * SCALE; y <= 1022 * SCALE; y++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isDarkOrBlue = a > 90 && (lum < 120 || (b - r > 35 && b > 120));
      if (!isDarkOrBlue) continue;
      // Check horizontal support in [x-bandHalf..x+bandHalf] so narrow vertical thigh outlines never count as skirt!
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
  // Fill any 1-3px corner gaps in skirtHemY by tiny 3px dilation so every pleat tip corner is 100% included
  const skirtHemClean = new Int32Array(skirtHemY);
  for (let x = 200 * SCALE; x <= 664 * SCALE; x++) {
    let best = skirtHemY[x];
    if (best === 0) continue;
    for (let dx = -3; dx <= 3; dx++) {
      if (skirtHemY[x + dx] > best && skirtHemY[x + dx] - best <= 6) best = skirtHemY[x + dx];
    }
    skirtHemClean[x] = best;
  }

  // 4) Real thighs & over-the-knee socks strictly below skirtHemClean[x] (ZERO skirt hem dashes on thighs!)
  for (let x = 275 * SCALE; x <= 589 * SCALE; x++) {
    const hemY = skirtHemClean[x];
    const startY = hemY > 0 ? hemY + 2 : 980 * SCALE;
    for (let y = startY; y < H; y++) {
      // Skip tiny center gap between thighs right below the skirt hem
      const lx = x / SCALE;
      if (y < 1020 * SCALE && lx >= 418 && lx <= 446) continue;
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a > 10) setPx(bodyInner, x, y, r, g, b, a);
    }
  }

  // 5) Seamlessly extrude real thighs UPWARD behind the skirt (y = 910 .. hemY + 6)
  // Measure actual outer/inner edges of each thigh at real upper-thigh rows (y1=1002, y2=1022 logical)
  // and match the EXACT real outline thickness (6.5 logical px) & deep ink color (14, 7, 14) with 0.00px step!
  function measureThighEdges(yLog) {
    const y = Math.round(yLog * SCALE);
    let l0 = W, l1 = 0, r0 = W, r1 = 0;
    for (let x = 275 * SCALE; x <= 430 * SCALE; x++) {
      if (bodyInner.data[(y * W + x) * 4 + 3] > 180) { if (x < l0) l0 = x; if (x > l1) l1 = x; }
    }
    for (let x = 434 * SCALE; x <= 589 * SCALE; x++) {
      if (bodyInner.data[(y * W + x) * 4 + 3] > 180) { if (x < r0) r0 = x; if (x > r1) r1 = x; }
    }
    return { l0, l1, r0, r1 };
  }
  // Measure outer edges at y=1004..1024 (below outer skirt hem) and inner edges at y=1018..1038 (below center pleat)
  const yOutTop = 1004, yOutBot = 1024;
  const yInTop = 1018, yInBot = 1038;
  const eOutTop = measureThighEdges(yOutTop);
  const eOutBot = measureThighEdges(yOutBot);
  const eInTop = measureThighEdges(yInTop);
  const eInBot = measureThighEdges(yInBot);
  const dyOut = (yOutBot - yOutTop) * SCALE;
  const dyIn = (yInBot - yInTop) * SCALE;
  const slopeL0 = clamp((eOutTop.l0 - eOutBot.l0) / dyOut, -0.22, -0.05);
  const slopeL1 = clamp((eInTop.l1 - eInBot.l1) / dyIn, 0.04, 0.16);
  const slopeR0 = clamp((eInTop.r0 - eInBot.r0) / dyIn, -0.16, -0.04);
  const slopeR1 = clamp((eOutTop.r1 - eOutBot.r1) / dyOut, 0.05, 0.22);

  // Match the exact real thigh outline color & warm under-skirt skin shadow from cleanBody
  const shR = 245, shG = 198, shB = 206;
  const lineR = 14, lineG = 7, lineB = 14;
  const outlineThickLog = 6.4;

  // Pre-sample clean skin color per column right below skirtHemClean[x] and smooth horizontally
  const colSkinR = new Float32Array(W);
  const colSkinG = new Float32Array(W);
  const colSkinB = new Float32Array(W);
  const colHasSkin = new Uint8Array(W);
  for (let x = 275 * SCALE; x <= 589 * SCALE; x++) {
    const hemY = skirtHemClean[x];
    const refY = clamp((hemY > 0 ? hemY + 6 : 1014 * SCALE), 0, H - 1);
    const [rr, rg, rb, ra] = getPx(bodyInner, x, refY);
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

  // Extrude seamlessly from y=910*SCALE down to each column's exact real thigh top (hemY + 6)
  for (let y = 910 * SCALE; y <= yInTop * SCALE; y++) {
    const upOut = yOutTop * SCALE - y;
    const upIn = yInTop * SCALE - y;
    const l0 = eOutTop.l0 + slopeL0 * upOut;
    const l1 = eInTop.l1 + slopeL1 * upIn;
    const r0 = eInTop.r0 + slopeR0 * upIn;
    const r1 = eOutTop.r1 + slopeR1 * upOut;

    for (const [xa, xb] of [[l0, l1], [r0, r1]]) {
      const xStart = Math.floor(xa) - 1;
      const xEnd = Math.ceil(xb) + 1;
      for (let x = xStart; x <= xEnd; x++) {
        const hemY = skirtHemClean[x];
        // Only fill pixels that are missing above the real thigh pixels (tucked under skirt)
        if (bodyInner.data[(y * W + x) * 4 + 3] > 210) continue;
        if (hemY > 0 && y > hemY + 6) continue;

        const distFromOuter = Math.min(x - xa, xb - x);
        if (distFromOuter < -1.0) continue;
        const outerAlpha = clamp((distFromOuter + 1.0) / 1.5, 0, 1);
        const edgeLog = distFromOuter / SCALE;

        // Smooth inner transition from 6.4px deep ink outline into warm shaded thigh skin
        const skinMix = smoothstep(outlineThickLog - 0.9, outlineThickLog + 0.5, edgeLog);
        const blendUp = hemY > 0 ? smoothstep(hemY + 4, hemY - 28, y) : 1;
        const skinR = smoothSkinR[x] * (1 - blendUp) + shR * blendUp;
        const skinG = smoothSkinG[x] * (1 - blendUp) + shG * blendUp;
        const skinB = smoothSkinB[x] * (1 - blendUp) + shB * blendUp;

        const fr = lineR * (1 - skinMix) + skinR * skinMix;
        const fg = lineG * (1 - skinMix) + skinG * skinMix;
        const fb = lineB * (1 - skinMix) + skinB * skinMix;
        setPx(bodyInner, x, y, fr, fg, fb, Math.round(outerAlpha * 255));
      }
    }
  }

  // B. Independent arms & cold-shoulder sleeves (arm_R = viewer left, arm_L = viewer right)
  for (let y = 376 * SCALE; y <= 944 * SCALE; y++) {
    const ly = y / SCALE;
    const bodyL = (ly <= 684 ? interpPiecewise(ly, BODICE_LEFT_PTS) - (ly >= 638 ? 10 : 0) : interpPiecewise(ly, SKIRT_LEFT_GAP_PTS) - 2) * SCALE;
    const bodyR = (ly <= 684 ? interpPiecewise(ly, BODICE_RIGHT_PTS) + (ly >= 638 ? 10 : 0) : interpPiecewise(ly, SKIRT_RIGHT_GAP_PTS) + 2) * SCALE;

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

  // +16px (logical) shoulder/sleeve underlap tucked behind jacket_torso so arm swing never shows a gap!
  for (let y = 398 * SCALE; y <= 638 * SCALE; y++) {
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

  // C. Independent pleated skirt (skirt_pleated) clipped EXACTLY to skirtHemClean[x] — ZERO thigh ticks!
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

  // D. Sailor cold-shoulder blouse + spotless NB3 sailor collar & blue trim (jacket_torso)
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
      // Keep neck & bare chest skin strictly on body_inner!
      if (ly < 448) {
        const vHalfW = ly < 372 ? 32 : Math.max(0, (446 - ly) * 0.66);
        if (Math.abs(lx - 432) < vHalfW) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum > 115 && r > b) continue;
        }
        // Also exclude the upper neck stump outline above collar (y < 368, center)
        if (ly < 366 && Math.abs(lx - 432) < 34) continue;
      }
      const edgeL = smoothstep(lxMin - 4, lxMin + 1, lx);
      const edgeR = 1 - smoothstep(lxMax - 1, lxMax + 4, lx);
      const edgeB = 1 - smoothstep(wy - 1, wy + 2, ly);
      const w = edgeL * edgeR * edgeB;
      if (w > 0.01) setPx(jacketTorso, x, y, r, g, b, a * w);
    }
  }

  return { armR, armL, bodyInner, skirtPleated, jacketTorso };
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
// 4. COMMERCIAL 7-LAYER JELLY EYES (2x Retina + Native NB3 Starry & Closed!)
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

  // Build dilated hair-exclusion mask around bangs/side-hair so ZERO bangs edge pixels leak into lashes!
  function nearFrontHair(x, y, rad = 3) {
    for (let dy = -rad; dy <= rad; dy += 1) {
      for (let dx = -rad; dx <= rad; dx += 1) {
        if (frontHairAll.data[((y + dy) * W + (x + dx)) * 4 + 3] > 28) return true;
      }
    }
    return false;
  }

  const sideDir = isLeft ? 1 : -1;

  // Shared parametric upper & lower lid curves (in 2x native pixels, symmetric via sideDir)
  // s < 0 = inner corner (toward nose), s > 0 = outer corner (toward temple)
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

  // 1) Crisp 4x4 supersampled symmetric upper lash arch + sleek outer wing (100% unbroken under bangs!)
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
            // Bold anime arch: ~4.6 logical px thick across center, gently thicker at outer bend, smooth single taper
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
          // Smooth downward outer corner wrap (tucked under the outer bend, zero fork!)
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

  // 2) Clean lower lash framing curve + signature round outer-corner beauty dot (zero jagged blobs!)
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

  // 3) Exact almond sclera mask nestled tightly between upperLidY and lowerLidY (zero white leak, full iris room!)
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const s = ((x - cx) * sideDir) / rx;
      if (s < -1.16 || s > 1.38) continue;
      const topY = upperLidY(s);
      const botY = lowerLidY(s);
      if (botY <= topY + 2) continue;

      // Smooth rounded inner/outer corner envelope
      const normX = (s - 0.11) / 1.27; // -1 at inner corner, +1 at outer corner
      const midY = (topY + botY) * 0.5;
      const halfH = (botY - topY) * 0.5;
      const normY = (y - midY) / halfH;

      // Super-ellipse (n=2.6) gives authentic anime eye fullness with smoothly rounded corners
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

  // 4) Clean pure iris (keeping 100% of Axia Aoi's dark-navy iris rim intact!) + glossy V-highlights
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      // Only skip pixels ABOVE the upper lid center-line (so upper iris rim stays clean and unbroken)
      const s = ((x - cx) * sideDir) / rx;
      if (y < upperLidY(s) - 1.5 * SCALE) continue;
      if (frontHairAll.data[(y * W + x) * 4 + 3] > 185) continue;

      const d = Math.hypot((x - cx) / (rx * 1.06), (y - cy) / (ry * 1.06));
      if (d > 1.03) continue;

      const [r, g, b, a] = getPx(master, x, y);
      if (a < 15) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      // Exclude pure outer sclera white outside the iris rim (d > 0.86 & bright neutral white)
      if (d > 0.86 && lum > 228 && sat < 24) continue;

      const edgeFade = d < 0.92 ? 1 : clamp((1.03 - d) / 0.11, 0, 1);

      const isMainVSparkle = d < 0.82 && lum > 205 && r > 155 && g > 215 && b > 235;
      const isSubCyanGlow = !isMainVSparkle && d < 0.85 && y >= cy + ry * 0.12 && g > 190 && b > 235 && r < 165;
      const tY = clamp((y - (cy - ry)) / (2 * ry), 0, 1);
      const baseIrisR = 18 + tY * 24, baseIrisG = 98 + tY * 114, baseIrisB = 198 + tY * 54;

      if (isMainVSparkle) {
        setPx(hlMain, x, y, r, g, b, a * edgeFade);
        setPx(iris, x, y, baseIrisR, baseIrisG, baseIrisB, a * edgeFade);
      } else if (isSubCyanGlow) {
        setPx(hlSub, x, y, r, g, b, a * 0.88 * edgeFade);
        setPx(iris, x, y, r * 0.55 + baseIrisR * 0.45, g * 0.65 + baseIrisG * 0.35, b * 0.85 + baseIrisB * 0.15, a * edgeFade);
      } else if (b - r > 14 || lum < 175 || (d < 0.84 && sat > 14)) {
        setPx(iris, x, y, r, g, b, a * edgeFade);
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

  // 5) Soft, delicate double-eyelid crease (subtle low-contrast arc, never a harsh floating bar)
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

  // 7) Native NB3 joyful closed smile eyes from 2x sheet_expr_happy_open.png (connected-component cleaned!)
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

  return { sclera, iris, hlMain, hlSub, starry, lashesUpper, lashesLower, crease, closed };
}

// ============================================================
// 5. NOSE, 5-LAYER AIUEO MOUTH (100% Native NB3!) & EYEBROWS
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

  // A. Closed cute smile directly from 2x master_front.png (connected-component cleaned)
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

  // B. 100% CLEAN 4-layer open "Ah" mouth from 2x NB3 sheet_expr_happy_open.png!
  // Strictly bounded above the chin (y=286..324, x=404..460) so ZERO jawline chin dots can ever enter!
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
  // Keep ONLY the single connected central open mouth (0 stray specks!)
  keepLargestComponent(mouthRaw, mX0, mY0, mX1, mY1, 25);

  // Build solid filled interior mask row-by-row between leftmost and rightmost mouthRaw pixels
  // (This cleanly fills the pure-white upper teeth strip that had small RGB diff against porcelain skin!)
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

  // Compute distance to exterior of mouthSolid (so lip_open captures ONLY the true OUTER lip perimeter!)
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
      const [r, g, b, a] = getPx(happySheet, x, y);
      const rawA = mouthRaw.data[(y * W + x) * 4 + 3];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const nearOuter = isOuterPerimeter(x, y, 5);
      // Outer lip rim: ONLY dark charcoal outline pixels on the outer perimeter (NEVER red back-of-throat!)
      const isOuterLip = nearOuter && lum < 118 && r - b < 56;
      const isTeeth = !isOuterLip && lum > 210 && r - b < 28 && ly <= 303;
      const isTongue = !isOuterLip && !isTeeth && r > 192 && g > 106 && ly >= 301;

      // Solid cavity fill everywhere inside mouthSolid (zero hole at teeth!)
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

  // C. Cute round "O/U" pout mouth from 2x NB3 sheet_expr_pout_starry.png (connected-component cleaned!)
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
    for (let y = 0; y < H; y++) {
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

// ============================================================
// 6. 2x RETINA ATOMIC PACK WRITER (2x PNGs + Logical 864x1152 rig.json!)
// ============================================================

function createRetinaPackWriter(stageDir, packId) {
  const partsDir = path.join(stageDir, 'parts');
  fs.mkdirSync(partsDir, { recursive: true });
  const partsMeta = [];
  const compositePng = createEmpty(W, H);
  let nextZ = 0;

  function cropAndSave2x(png, id, padLogical = 2) {
    const pad2 = padLogical * SCALE;
    let b = alphaBounds(png, 6);
    if (!b) {
      b = { minX: W / 2 - 2, minY: H / 4 - 2, maxX: W / 2 + 2, maxY: H / 4 + 2 };
    }
    // Snap crop box to exact even 2x coordinates so bounds in 864x1152 logical space are exact integers!
    const x0 = Math.max(0, Math.floor((b.minX - pad2) / SCALE) * SCALE);
    const y0 = Math.max(0, Math.floor((b.minY - pad2) / SCALE) * SCALE);
    const x1 = Math.min(W, Math.ceil((b.maxX + 1 + pad2) / SCALE) * SCALE);
    const y1 = Math.min(H, Math.ceil((b.maxY + 1 + pad2) / SCALE) * SCALE);
    const cw = Math.max(2 * SCALE, x1 - x0);
    const ch = Math.max(2 * SCALE, y1 - y0);

    const cropped = new PNG({ width: cw, height: ch });
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) {
        const si = ((y0 + y) * W + (x0 + x)) * 4;
        const di = (y * cw + x) * 4;
        cropped.data[di] = png.data[si];
        cropped.data[di + 1] = png.data[si + 1];
        cropped.data[di + 2] = png.data[si + 2];
        cropped.data[di + 3] = png.data[si + 3];
      }
    }
    fs.writeFileSync(path.join(partsDir, `${id}.png`), PNG.sync.write(cropped));
    return {
      bounds: { x: x0 / SCALE, y: y0 / SCALE, w: cw / SCALE, h: ch / SCALE },
      texSize: [cw, ch],
    };
  }

  function registerPart({
    id, name, nameZh, group, png, pivotPx, meshCols = 8, meshRows = 8,
    clipBy, opacity = 1, visible = true, includeInSanity = true,
  }) {
    const { bounds } = cropAndSave2x(png, id, 2);
    const meta = {
      id,
      name,
      nameZh,
      group,
      zIndex: nextZ++,
      pivot: [Number(pivotPx[0].toFixed(2)), Number(pivotPx[1].toFixed(2))],
      meshCols,
      meshRows,
      src: `./characters/${packId}/parts/${id}.png`,
      bounds,
      visible,
      opacity,
    };
    if (clipBy) meta.clipBy = clipBy;
    partsMeta.push(meta);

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
    fs.writeFileSync(path.join(stageDir, 'avatar.png'), PNG.sync.write(avatarPng));
  }

  function commit(manifestHeader, sanityOutPath) {
    const sortedParts = [...partsMeta].sort((a, b) => a.zIndex - b.zIndex);
    const rig = {
      schema: 2,
      ...manifestHeader,
      canvasWidth: LOGICAL_W,
      canvasHeight: LOGICAL_H,
      parts: sortedParts,
    };
    fs.writeFileSync(path.join(stageDir, 'rig.json'), JSON.stringify(rig, null, 2));
    for (const p of sortedParts) {
      const f = path.join(partsDir, `${p.id}.png`);
      if (!fs.existsSync(f)) throw new Error(`Staging verification failed: missing ${f}`);
    }
    if (sanityOutPath) {
      fs.writeFileSync(sanityOutPath, PNG.sync.write(compositePng));
    }
    return rig;
  }

  return { registerPart, writeAvatar, commit };
}

// ============================================================
// 7. ASSEMBLE & COMMIT 2x RETINA CHARACTER PACK (42 PARTS)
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

const stageDir = path.join(os.tmpdir(), `axia-aoi-2x-${process.pid}-${Date.now()}`);
const writer = createRetinaPackWriter(stageDir, PACK_ID);

try {
  writer.registerPart({ id: 'back_hair', name: 'Back Hair (Bob S-Wave)', nameZh: '后发（栗色短发摆锤）', group: 'hair', png: hair.backHair, pivotPx: [432, 180], meshCols: 16, meshRows: 14 });
  writer.registerPart({ id: 'arm_R', name: 'Right Arm & Cold-Shoulder Sleeve', nameZh: '右臂与露肩泡泡袖', group: 'body', png: body.armR, pivotPx: [316, 444], meshCols: 10, meshRows: 14 });
  writer.registerPart({ id: 'arm_L', name: 'Left Arm & Cold-Shoulder Sleeve', nameZh: '左臂与露肩泡泡袖', group: 'body', png: body.armL, pivotPx: [548, 444], meshCols: 10, meshRows: 14 });
  writer.registerPart({ id: 'body_inner', name: 'Body, Extended Neck & Stockings', nameZh: '内搭躯干、延伸颈与过膝袜', group: 'body', png: body.bodyInner, pivotPx: [432, 560], meshCols: 16, meshRows: 36 });
  writer.registerPart({ id: 'neck_shadow', name: 'Dynamic Chin Shadow', nameZh: '动态下颌颈影', group: 'body', png: neckShadow, pivotPx: [432, 354], meshCols: 6, meshRows: 4, clipBy: 'body_inner' });
  writer.registerPart({ id: 'skirt_pleated', name: 'Pleated Skirt (Cloth Physics)', nameZh: '深蓝条纹百褶裙（布料物理）', group: 'body', png: body.skirtPleated, pivotPx: [432, 682], meshCols: 16, meshRows: 14 });
  writer.registerPart({ id: 'jacket_torso', name: 'Sailor Cold-Shoulder Blouse', nameZh: '白色水手领露肩上衣', group: 'body', png: body.jacketTorso, pivotPx: [432, 416], meshCols: 14, meshRows: 12 });
  writer.registerPart({ id: 'ear_R', name: 'Right Ear (Rear Parallax)', nameZh: '右耳（反视差景深）', group: 'head', png: earR, pivotPx: [344, 266], meshCols: 4, meshRows: 4 });
  writer.registerPart({ id: 'ear_L', name: 'Left Ear (Rear Parallax)', nameZh: '左耳（反视差景深）', group: 'head', png: earL, pivotPx: [520, 266], meshCols: 4, meshRows: 4 });
  writer.registerPart({ id: 'face_base', name: 'Earless Face (4x4 Bezier)', nameZh: '无耳脸部底模（四阶贝塞尔）', group: 'head', png: faceClean, pivotPx: HEAD_PIVOT, meshCols: 14, meshRows: 14 });
  writer.registerPart({ id: 'nose', name: 'Nose (+2.5D Parallax)', nameZh: '鼻尖（高景深视差）', group: 'face', png: nose, pivotPx: [431, 266], meshCols: 2, meshRows: 2 });
  if (fxBlush) {
    writer.registerPart({ id: 'fx_blush', name: 'Flustered Blush Overlay', nameZh: '害羞红晕特效', group: 'face', png: fxBlush, pivotPx: [432, 276], meshCols: 8, meshRows: 4, visible: false, includeInSanity: false });
  }

  // 7-Layer Jelly Eyes
  writer.registerPart({ id: 'eye_R_sclera', name: 'Right Sclera (Mask)', nameZh: '右眼眼白（蒙版）', group: 'face', png: eyeR.sclera, pivotPx: EYE_R_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_L_sclera', name: 'Left Sclera (Mask)', nameZh: '左眼眼白（蒙版）', group: 'face', png: eyeL.sclera, pivotPx: EYE_L_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_R_iris', name: 'Right Cyan Iris (Jelly)', nameZh: '右眼蔚蓝虹膜（果冻物理）', group: 'face', png: eyeR.iris, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 6, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_iris', name: 'Left Cyan Iris (Jelly)', nameZh: '左眼蔚蓝虹膜（果冻物理）', group: 'face', png: eyeL.iris, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 6, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_highlight_sub', name: 'Right Cyan Sub-Glow', nameZh: '右眼青光次高光', group: 'face', png: eyeR.hlSub, pivotPx: EYE_R_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_highlight_sub', name: 'Left Cyan Sub-Glow', nameZh: '左眼青光次高光', group: 'face', png: eyeL.hlSub, pivotPx: EYE_L_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_highlight_main', name: 'Right V-Sparkle Highlight', nameZh: '右眼果冻主高光', group: 'face', png: eyeR.hlMain, pivotPx: EYE_R_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_R_sclera' });
  writer.registerPart({ id: 'eye_L_highlight_main', name: 'Left V-Sparkle Highlight', nameZh: '左眼果冻主高光', group: 'face', png: eyeL.hlMain, pivotPx: EYE_L_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_L_sclera' });
  writer.registerPart({ id: 'eye_R_starry', name: 'Right Azure Starry Overlay', nameZh: '右眼星芒（星星眼）', group: 'face', png: eyeR.starry, pivotPx: EYE_R_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_R_sclera', includeInSanity: false });
  writer.registerPart({ id: 'eye_L_starry', name: 'Left Azure Starry Overlay', nameZh: '左眼星芒（星星眼）', group: 'face', png: eyeL.starry, pivotPx: EYE_L_CENTER, meshCols: 4, meshRows: 4, clipBy: 'eye_L_sclera', includeInSanity: false });
  writer.registerPart({ id: 'eye_R_lashes_lower', name: 'Right Lower Lash', nameZh: '右眼下睫毛', group: 'face', png: eyeR.lashesLower, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 2 });
  writer.registerPart({ id: 'eye_L_lashes_lower', name: 'Left Lower Lash', nameZh: '左眼下睫毛', group: 'face', png: eyeL.lashesLower, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 2 });
  writer.registerPart({ id: 'eye_R_lashes_upper', name: 'Right Upper Lash', nameZh: '右眼上睫毛（路径变形）', group: 'face', png: eyeR.lashesUpper, pivotPx: EYE_R_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_L_lashes_upper', name: 'Left Upper Lash', nameZh: '左眼上睫毛（路径变形）', group: 'face', png: eyeL.lashesUpper, pivotPx: EYE_L_CENTER, meshCols: 8, meshRows: 4 });
  writer.registerPart({ id: 'eye_R_crease', name: 'Right Double Eyelid', nameZh: '右眼双眼皮褶皱', group: 'face', png: eyeR.crease, pivotPx: EYE_R_CENTER, meshCols: 6, meshRows: 2 });
  writer.registerPart({ id: 'eye_L_crease', name: 'Left Double Eyelid', nameZh: '左眼双眼皮褶皱', group: 'face', png: eyeL.crease, pivotPx: EYE_L_CENTER, meshCols: 6, meshRows: 2 });
  writer.registerPart({ id: 'eye_R_closed', name: 'Right Closed Smile', nameZh: '右眼微笑闭眼', group: 'face', png: eyeR.closed, pivotPx: EYE_R_CENTER, meshCols: 8, meshRows: 4, includeInSanity: false });
  writer.registerPart({ id: 'eye_L_closed', name: 'Left Closed Smile', nameZh: '左眼微笑闭眼', group: 'face', png: eyeL.closed, pivotPx: EYE_L_CENTER, meshCols: 8, meshRows: 4, includeInSanity: false });

  // 5-Layer AIUEO / VBridger Mouth
  writer.registerPart({ id: 'mouth_cavity', name: 'Mouth Cavity (Mask)', nameZh: '口腔内腔（蒙版）', group: 'face', png: mouth.cavity, pivotPx: MOUTH_CENTER, meshCols: 8, meshRows: 6, includeInSanity: false });
  writer.registerPart({ id: 'mouth_tongue', name: 'Mouth Tongue', nameZh: '口腔舌头', group: 'face', png: mouth.tongue, pivotPx: MOUTH_CENTER, meshCols: 6, meshRows: 4, clipBy: 'mouth_cavity', includeInSanity: false });
  writer.registerPart({ id: 'mouth_teeth', name: 'Upper Teeth', nameZh: '上排牙齿', group: 'face', png: mouth.teeth, pivotPx: MOUTH_CENTER, meshCols: 6, meshRows: 2, clipBy: 'mouth_cavity', includeInSanity: false });
  writer.registerPart({ id: 'mouth_lip_open', name: 'Open Mouth Lips', nameZh: '张嘴唇线（AIUEO）', group: 'face', png: mouth.lipOpen, pivotPx: MOUTH_CENTER, meshCols: 8, meshRows: 6, includeInSanity: false });
  writer.registerPart({ id: 'mouth_pout', name: 'O/U Pout Mouth', nameZh: '嘟嘴口型（O/U）', group: 'face', png: mouth.pout, pivotPx: MOUTH_CENTER, meshCols: 8, meshRows: 4, includeInSanity: false });
  writer.registerPart({ id: 'mouth_closed', name: 'Closed Smile Mouth', nameZh: '闭口微笑唇线', group: 'face', png: mouth.closed, pivotPx: MOUTH_CENTER, meshCols: 8, meshRows: 4 });

  // Brows & Face-level Shock Overlay (behind front hair & side hair so bangs cleanly frame the gloom shadow!)
  writer.registerPart({ id: 'brow_R', name: 'Right Eyebrow', nameZh: '右眉（三段贝塞尔）', group: 'face', png: browR, pivotPx: [387, 216], meshCols: 8, meshRows: 2 });
  writer.registerPart({ id: 'brow_L', name: 'Left Eyebrow', nameZh: '左眉（三段贝塞尔）', group: 'face', png: browL, pivotPx: [475, 216], meshCols: 8, meshRows: 2 });
  if (fxShock) {
    writer.registerPart({ id: 'fx_shock', name: 'Shocked Gloom & Sweat Overlay', nameZh: '惊吓阴影与冷汗特效', group: 'face', png: fxShock, pivotPx: [432, 232], meshCols: 8, meshRows: 6, visible: false, includeInSanity: false });
  }

  // Mask out upper shoulder-strap pixels on pose_* where jacket_torso's sailor collar belongs on top,
  // while preserving 100% of foreground hands, forearms, microphone, and chin-touching hand in front of the collar!
  function maskPoseUnderSailorCollar(srcPng, kind) {
    const out = new PNG({ width: W, height: H });
    out.data.set(srcPng.data);
    for (let y = 350 * SCALE; y <= 550 * SCALE; y++) {
      const ly = y / SCALE;
      for (let x = 290 * SCALE; x <= 575 * SCALE; x++) {
        const lx = x / SCALE;
        const idx = (y * W + x) * 4;
        const pa = out.data[idx + 3];
        if (pa === 0) continue;
        const ja = body.jacketTorso.data[idx + 3];
        if (ja < 20) continue;

        let erase = false;
        if (kind === 'cheer') {
          erase = ly <= 545;
        } else if (kind === 'mic') {
          const leftCollarWing = lx < 362 && ly < 448;
          const rightCollarWing =
            (lx > 468 && ly < 426) ||
            (lx > 522 && ly < 485) ||
            (lx > 504 && ly < 448);
          erase = leftCollarWing || rightCollarWing;
        } else if (kind === 'think') {
          const leftCollarWing =
            (lx < 354 && ly < 445) ||
            (lx < 368 && ly < 425 && out.data[idx] + out.data[idx + 1] + out.data[idx + 2] < 270);
          const rightCollarWing = lx >= 462 && ly <= 545;
          erase = leftCollarWing || rightCollarWing;
        }
        if (erase) {
          const keepFactor = 1 - clamp((ja - 20) / 140, 0, 1);
          out.data[idx + 3] = Math.round(pa * keepFactor);
          if (out.data[idx + 3] === 0) {
            out.data[idx] = 0; out.data[idx + 1] = 0; out.data[idx + 2] = 0;
          }
        }
      }
    }
    return out;
  }

  // Swappable Arm Poses (in front of torso/skirt/chin edge, behind side hair & front bangs)
  if (poseCheer) {
    writer.registerPart({ id: 'pose_cheer', name: 'Cheer Arm Pose', nameZh: '元气应援手势', group: 'body', png: maskPoseUnderSailorCollar(poseCheer, 'cheer'), pivotPx: [432, 460], meshCols: 14, meshRows: 12, visible: false, includeInSanity: false });
  }
  if (poseMic) {
    writer.registerPart({ id: 'pose_mic', name: 'Welcome Mic Arm Pose', nameZh: '舞台麦克风手势', group: 'body', png: maskPoseUnderSailorCollar(poseMic, 'mic'), pivotPx: [432, 460], meshCols: 12, meshRows: 12, visible: false, includeInSanity: false });
  }
  if (poseThink) {
    writer.registerPart({ id: 'pose_think', name: 'Thinking Arm Pose', nameZh: '托腮思考手势', group: 'body', png: maskPoseUnderSailorCollar(poseThink, 'think'), pivotPx: [432, 460], meshCols: 12, meshRows: 12, visible: false, includeInSanity: false });
  }

  writer.registerPart({ id: 'hair_side_R', name: 'Right Side Bob Hair', nameZh: '右侧内扣鬓发', group: 'hair', png: hair.sideR, pivotPx: [340, 172], meshCols: 10, meshRows: 14 });
  writer.registerPart({ id: 'hair_side_L', name: 'Left Side Bob Hair', nameZh: '左侧内扣鬓发', group: 'hair', png: hair.sideL, pivotPx: [524, 172], meshCols: 10, meshRows: 14 });
  writer.registerPart({ id: 'hair_bangs', name: 'Front Bangs & Crown', nameZh: '前刘海与顶发', group: 'hair', png: hair.bangs, pivotPx: [432, 128], meshCols: 14, meshRows: 12 });
  writer.registerPart({ id: 'hair_bangs_clips', name: 'Twin Blue Hair Clips', nameZh: '双枚蔚蓝发卡', group: 'accessory', png: hair.clips, pivotPx: [361, 178], meshCols: 4, meshRows: 4 });
  writer.registerPart({ id: 'ahoge', name: 'Top-Left Stray Ahoge', nameZh: '呆毛（高弹物理）', group: 'hair', png: hair.ahoge, pivotPx: [360, 88], meshCols: 6, meshRows: 6 });

  // Foreground Expression FX Overlays (above hair so sparkles & anger vein read clearly)
  if (fxSparkle) {
    writer.registerPart({ id: 'fx_sparkle', name: 'Hype Cyan Sparkles Overlay', nameZh: '高能星光闪耀特效', group: 'face', png: fxSparkle, pivotPx: [432, 240], meshCols: 8, meshRows: 6, visible: false, includeInSanity: false });
  }
  if (fxAnger) {
    writer.registerPart({ id: 'fx_anger', name: 'Teasing Anger Vein Overlay', nameZh: '挑逗青筋特效', group: 'face', png: fxAnger, pivotPx: [512, 150], meshCols: 4, meshRows: 4, visible: false, includeInSanity: false });
  }

  writer.writeAvatar(buildPortraitAvatar(master));

  const rig = writer.commit(
    {
      modelName: 'Axia Aoi · Commercial NB3 Live2D v2 (2x Retina)',
      version: '2.0.0-nb3-native-rgba-2x',
      headPivot: HEAD_PIVOT,
      neckPivot: NECK_PIVOT,
      eyeLCenter: EYE_L_CENTER,
      eyeRCenter: EYE_R_CENTER,
      mouthCenter: MOUTH_CENTER,
      bust: {
        left: [480, 520],
        right: [384, 520],
        radius: [48, 52],
        amount: 0.65,
      },
    },
    SANITY_PATH
  );

  fs.rmSync(TARGET_DIR, { recursive: true, force: true });
  fs.cpSync(stageDir, TARGET_DIR, { recursive: true });
  fs.rmSync(stageDir, { recursive: true, force: true });

  console.log(
    `SUCCESS: Committed ${rig.parts.length} 2x Retina parts (${W}x${H} textures -> ${LOGICAL_W}x${LOGICAL_H} logical rig.json) to ${TARGET_DIR}`
  );
  console.log(`2x Sanity composite written to ${SANITY_PATH}`);
} catch (err) {
  if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
  throw err;
}
