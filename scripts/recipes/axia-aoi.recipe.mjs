import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { PNG } from 'pngjs';
import {
  assertSourcesExist,
  clamp,
  createAtomicPackWriter,
  createEmpty,
  extractLayerAlpha,
  hasNativeAlpha,
  interpPiecewise,
  loadRequiredPng,
  smoothstep,
} from '../rigkit/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const W = 864;
const H = 1152;
const PACK_ID = 'axia-aoi';
const SRC_DIR = process.env.AXIA_AOI_SRC_DIR || path.join(REPO_ROOT, 'assets-src', PACK_ID);
const TARGET_DIR = path.join(REPO_ROOT, 'public', 'characters', PACK_ID);
const SANITY_PATH = path.join(SRC_DIR, 'sanity_composite.png');

const REQUIRED_SHEETS = [
  'master_front.png',
  'sheet_face_clean.png',
  'sheet_front_hair.png',
  'sheet_expr_happy_open.png',
];

assertSourcesExist(SRC_DIR, REQUIRED_SHEETS);

const masterRaw = loadRequiredPng(SRC_DIR, 'master_front.png', W, H);
const faceRaw = loadRequiredPng(SRC_DIR, 'sheet_face_clean.png', W, H);
const fhairRaw = loadRequiredPng(SRC_DIR, 'sheet_front_hair.png', W, H);
const happyRaw = loadRequiredPng(SRC_DIR, 'sheet_expr_happy_open.png', W, H);

const master = extractLayerAlpha(masterRaw, { mode: 'native', label: 'master_front.png' });
const faceClean = extractLayerAlpha(faceRaw, { mode: 'native', label: 'sheet_face_clean.png' });
const frontHairAll = extractLayerAlpha(fhairRaw, { mode: 'native', label: 'sheet_front_hair.png' });
const happySheet = extractLayerAlpha(happyRaw, { mode: 'native', label: 'sheet_expr_happy_open.png' });

console.log(
  `Validated 4 native-RGBA source sheets in ${SRC_DIR} (nativeAlpha=${hasNativeAlpha(masterRaw)}).`
);

// ---------- Pixel Helpers ----------

function getPx(png, x, y) {
  const cx = clamp(Math.round(x), 0, W - 1);
  const cy = clamp(Math.round(y), 0, H - 1);
  const i = (cy * W + cx) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
}

function setPx(png, x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 4;
  png.data[i] = clamp(Math.round(r), 0, 255);
  png.data[i + 1] = clamp(Math.round(g), 0, 255);
  png.data[i + 2] = clamp(Math.round(b), 0, 255);
  png.data[i + 3] = clamp(Math.round(a), 0, 255);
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

/** Remove enclosed pure-white background pockets inside outer wispy hair loops */
function cleanHairWhitePockets(png) {
  for (let y = 130; y <= 390; y++) {
    for (let x = 285; x <= 582; x++) {
      // Only check outside the face interior (x < 345 or x > 520)
      if (x >= 346 && x <= 518) continue;
      const i = (y * W + x) * 4;
      const r = png.data[i], g = png.data[i + 1], b = png.data[i + 2], a = png.data[i + 3];
      if (a > 0 && r > 240 && g > 240 && b > 240 && Math.max(r, g, b) - Math.min(r, g, b) <= 10) {
        png.data[i] = 0;
        png.data[i + 1] = 0;
        png.data[i + 2] = 0;
        png.data[i + 3] = 0;
      }
    }
  }
}

cleanHairWhitePockets(master);
cleanHairWhitePockets(frontHairAll);

// ---------- Key Anatomical Landmarks (864x1152) ----------
const HEAD_PIVOT = [432.0, 336.0];
const NECK_PIVOT = [432.0, 376.0];
const EYE_R_CENTER = [386.1, 250.4]; // viewer-left (character right)
const EYE_L_CENTER = [475.6, 251.0]; // viewer-right (character left)
const MOUTH_CENTER = [432.0, 304.0];

// Piecewise contours separating torso/bodice/collar from arms & sleeves
const BODICE_LEFT_PTS = [
  [360, 330],
  [380, 326],
  [396, 316],
  [412, 328],
  [428, 338],
  [444, 344],
  [460, 332],
  [476, 324],
  [492, 318],
  [508, 314],
  [524, 312],
  [540, 312],
  [556, 314],
  [572, 317],
  [588, 320],
  [604, 320],
  [620, 318],
  [636, 316],
  [652, 314],
  [668, 313],
  [684, 312],
  [700, 312],
];

const BODICE_RIGHT_PTS = BODICE_LEFT_PTS.map(([y, lx]) => [y, 864 - lx]);

// Outer armpit/skirt boundary separating arms/hands from pleated skirt (y >= 675)
const SKIRT_LEFT_GAP_PTS = [
  [676, 304],
  [700, 310],
  [720, 298],
  [740, 287],
  [760, 277],
  [780, 267],
  [800, 257],
  [820, 248],
  [840, 240],
  [860, 232],
  [880, 224],
  [900, 216],
  [920, 209],
  [940, 202],
  [960, 214],
  [980, 238],
  [1005, 272],
];
const SKIRT_RIGHT_GAP_PTS = SKIRT_LEFT_GAP_PTS.map(([y, lx]) => [y, 864 - lx]);

// Waistline hem curve separating sailor blouse bottom from pleated skirt top
function waistY(x) {
  const dx = clamp((x - 432) / 118, -1, 1);
  return 685 - dx * dx * 13; // ~685 at center, ~672 at outer waist edges
}

// ============================================================
// 1. HAIR DECOMPOSITION: ahoge, hair_bangs_clips, hair_bangs, hair_side_R/L, back_hair
// ============================================================

function extractHairLayers() {
  const ahoge = createEmpty(W, H);
  const clips = createEmpty(W, H);
  const bangs = createEmpty(W, H);
  const sideR = createEmpty(W, H);
  const sideL = createEmpty(W, H);
  const backHair = createEmpty(W, H);

  // A. Peel ahoge (tiny top-left stray curved hair strand x=306..370, y=58..96)
  // Compute main hair crown outline on left so we only peel pixels outside the main skull curve
  const ahogeMask = new Uint8Array(W * H);
  for (let y = 58; y <= 104; y++) {
    for (let x = 304; x <= 378; x++) {
      const i = (y * W + x) * 4;
      const a = frontHairAll.data[i + 3];
      if (a === 0) continue;
      // Ahoge sits strictly left/above the diagonal crown line from (364, 83) to (326, 98)
      const crownY = 82 + clamp((366 - x) * 0.42, 0, 22);
      if (y < crownY + 4 && x < 368) {
        const rootFade = x > 355 ? clamp(1 - (x - 355) / 13, 0, 1) : 1;
        ahoge.data[i] = frontHairAll.data[i];
        ahoge.data[i + 1] = frontHairAll.data[i + 1];
        ahoge.data[i + 2] = frontHairAll.data[i + 2];
        ahoge.data[i + 3] = Math.round(a * rootFade);
        if (rootFade > 0.5) ahogeMask[y * W + x] = 1;
      }
    }
  }

  // B. Peel the two iconic bright blue rectangular hair clips (x=342..381, y=159..197)
  // Include dark outline pixels immediately bordering the bright blue fill!
  const blueCore = new Uint8Array(W * H);
  for (let y = 158; y <= 198; y++) {
    for (let x = 340; x <= 383; x++) {
      const i = (y * W + x) * 4;
      const [r, g, b, a] = [
        frontHairAll.data[i],
        frontHairAll.data[i + 1],
        frontHairAll.data[i + 2],
        frontHairAll.data[i + 3],
      ];
      if (a > 120 && b - r > 32 && b > 120) {
        blueCore[y * W + x] = 1;
      }
    }
  }
  const clipMask = new Uint8Array(W * H);
  for (let y = 154; y <= 202; y++) {
    for (let x = 336; x <= 387; x++) {
      let nearBlue = false;
      for (let dy = -4; dy <= 4 && !nearBlue; dy++) {
        for (let dx = -4; dx <= 4 && !nearBlue; dx++) {
          if (dx * dx + dy * dy <= 16 && blueCore[(y + dy) * W + (x + dx)]) nearBlue = true;
        }
      }
      if (!nearBlue) continue;
      const i = (y * W + x) * 4;
      const [r, g, b, a] = [
        frontHairAll.data[i],
        frontHairAll.data[i + 1],
        frontHairAll.data[i + 2],
        frontHairAll.data[i + 3],
      ];
      if (a < 20) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isBrownHair = r > b + 14 && lum > 62;
      if (!isBrownHair) {
        clipMask[y * W + x] = 1;
        // Only copy tight clip (within 3px of blue) into clips layer; wider mask is for hair inpainting
        let tightBlue = false;
        for (let dy = -3; dy <= 3 && !tightBlue; dy++) {
          for (let dx = -3; dx <= 3 && !tightBlue; dx++) {
            if (dx * dx + dy * dy <= 10 && blueCore[(y + dy) * W + (x + dx)]) tightBlue = true;
          }
        }
        if (tightBlue) {
          clips.data[i] = r;
          clips.data[i + 1] = g;
          clips.data[i + 2] = b;
          clips.data[i + 3] = a;
        }
      }
    }
  }

  // Create frontHairClean = frontHairAll minus ahoge, with chestnut hair smoothly inpainted under clips
  const frontHairClean = clonePng(frontHairAll);
  for (let y = 58; y <= 104; y++) {
    for (let x = 304; x <= 378; x++) {
      if (ahogeMask[y * W + x]) {
        const i = (y * W + x) * 4;
        frontHairClean.data[i + 3] = 0;
      }
    }
  }
  // Inpaint hair color under clipMask using nearby warm chestnut brown hair pixels
  for (let y = 154; y <= 202; y++) {
    for (let x = 336; x <= 387; x++) {
      if (!clipMask[y * W + x]) continue;
      let sr = 0, sg = 0, sb = 0, sn = 0;
      for (let dy = -16; dy <= 16; dy += 2) {
        for (let dx = -8; dx <= 8; dx += 2) {
          const nx = x + dx, ny = y + dy;
          if (clipMask[ny * W + nx]) continue;
          const ni = (ny * W + nx) * 4;
          const na = frontHairAll.data[ni + 3];
          if (na < 220) continue;
          const r = frontHairAll.data[ni], g = frontHairAll.data[ni + 1], b = frontHairAll.data[ni + 2];
          // Require genuine warm chestnut brown hair pixels (never bluish fringe)
          if (r < b + 10) continue;
          const w = 1 / (1 + dx * dx * 0.2 + dy * dy * 0.06);
          sr += r * w; sg += g * w; sb += b * w; sn += w;
        }
      }
      if (sn > 0) {
        setPx(frontHairClean, x, y, sr / sn, sg / sn, sb / sn, 255);
      } else {
        setPx(frontHairClean, x, y, 102, 73, 62, 255);
      }
    }
  }

  // C. Split frontHairClean into hair_bangs (full crown + central bangs) and hair_side_R / hair_side_L
  // Keep crown 100% opaque across the full head width down to y=156 so ZERO temple notch can ever appear,
  // and give generous overlap between bangs and side locks!
  for (let y = 58; y <= 405; y++) {
    for (let x = 285; x <= 585; x++) {
      const i = (y * W + x) * 4;
      const a = frontHairClean.data[i + 3];
      if (a === 0) continue;
      const r = frontHairClean.data[i], g = frontHairClean.data[i + 1], b = frontHairClean.data[i + 2];

      const splitL = interpPiecewise(y, [
        [152, 344],
        [176, 360],
        [205, 368],
        [236, 376],
        [252, 420],
      ]);
      const splitR = 864 - splitL;

      if (y <= 156) {
        // Full opaque crown on hair_bangs
        bangs.data[i] = r;
        bangs.data[i + 1] = g;
        bangs.data[i + 2] = b;
        bangs.data[i + 3] = a;
      } else if (y <= 248 && x >= splitL - 8 && x <= splitR + 8) {
        const feL = smoothstep(splitL - 8, splitL + 4, x);
        const feR = 1 - smoothstep(splitR - 4, splitR + 8, x);
        const yMix = smoothstep(156, 178, y);
        const bw = 1 * (1 - yMix) + feL * feR * yMix;
        if (bw > 0.01) {
          bangs.data[i] = r;
          bangs.data[i + 1] = g;
          bangs.data[i + 2] = b;
          bangs.data[i + 3] = Math.round(a * bw);
        }
      }

      // Right framing bob lock (viewer left, x < 432), tucked cleanly beneath crown from y=132
      if (x < 432 && y >= 132) {
        const rootFade = smoothstep(132, 162, y);
        const sideWeight =
          y >= 242 ? 1.0 : 1 - smoothstep(splitL - 2, splitL + 10, x);
        const sw = rootFade * sideWeight;
        if (sw > 0.01) {
          sideR.data[i] = r;
          sideR.data[i + 1] = g;
          sideR.data[i + 2] = b;
          sideR.data[i + 3] = Math.round(a * sw);
        }
      }

      // Left framing bob lock (viewer right, x >= 432)
      if (x >= 432 && y >= 132) {
        const rootFade = smoothstep(132, 162, y);
        const sideWeight =
          y >= 242 ? 1.0 : smoothstep(splitR - 10, splitR + 2, x);
        const sw = rootFade * sideWeight;
        if (sw > 0.01) {
          sideL.data[i] = r;
          sideL.data[i + 1] = g;
          sideL.data[i + 2] = b;
          sideL.data[i + 3] = Math.round(a * sw);
        }
      }
    }
  }

  // D. Synthesize continuous solid rear bob back_hair strictly inside the main bob silhouette
  // (inset cleanly past the delicate outer wispy strands so the airy bob silhouette matches master_front.png!)
  for (let y = 72; y <= 390; y++) {
    // Measure solid core hair span (skip thin outer stray wisps by requiring >= 10 consecutive opaque px)
    let minX = W, maxX = -1;
    let run = 0;
    for (let x = 285; x <= 585; x++) {
      if (frontHairClean.data[(y * W + x) * 4 + 3] > 180) {
        run++;
        if (run >= 10 && minX === W) minX = x - 9;
      } else {
        run = 0;
      }
    }
    run = 0;
    for (let x = 585; x >= 285; x--) {
      if (frontHairClean.data[(y * W + x) * 4 + 3] > 180) {
        run++;
        if (run >= 10 && maxX === -1) maxX = x + 9;
      } else {
        run = 0;
      }
    }
    if (maxX <= minX) continue;
    // Tuck back_hair cleanly inside the main bob contour so negative-parallax yaw never pokes flat brown outside side locks!
    const inset = y < 140 ? 14 : y < 310 ? 15 : 13;
    const xStart = minX + inset;
    const xEnd = maxX - inset;

    // Curved bottom silhouette of rear bob behind the neck (tucked cleanly at y=366..376)
    for (let x = xStart; x <= xEnd; x++) {
      const dx = (x - 432) / 120;
      const botY = 368 + Math.min(10, dx * dx * 12) + Math.sin(x * 0.14) * 2.0;
      if (y > botY + 2) continue;

      const edgeDistX = Math.min(x - xStart, xEnd - x);
      const edgeDistY = botY - y;
      const topDistY = y - 70;
      const minEdge = Math.min(edgeDistX, edgeDistY, topDistY);
      const alpha = clamp(smoothstep(-1.5, 1.5, minEdge) * 255, 0, 255);
      if (alpha < 4) continue;

      // Dark charcoal outline on bottom & outer rim, rich shaded chestnut inside
      const isOutline = edgeDistY < 3.2 || edgeDistX < 2.8;
      if (isOutline) {
        setPx(backHair, x, y, 42, 31, 35, alpha);
      } else {
        const depthT = smoothstep(140, 375, y);
        const centerDark = Math.exp(-dx * dx * 3.0) * 0.35;
        const r = 82 - depthT * 24 - centerDark * 22;
        const g = 58 - depthT * 18 - centerDark * 16;
        const b = 52 - depthT * 14 - centerDark * 12;
        setPx(backHair, x, y, r, g, b, alpha);
      }
    }
  }

  return { ahoge, clips, bangs, sideR, sideL, backHair };
}

// ============================================================
// 2. BODY, ARMS, PLEATED SKIRT & SAILOR BLOUSE DECOMPOSITION
// ============================================================

function extractBodyLayers() {
  const armR = createEmpty(W, H);
  const armL = createEmpty(W, H);
  const bodyInner = createEmpty(W, H);
  const skirtPleated = createEmpty(W, H);
  const jacketTorso = createEmpty(W, H);

  // Sample neck skin tone from master (x=420..444, y=358..385)
  let nsr = 0, nsg = 0, nsb = 0, nsc = 0;
  for (let y = 362; y <= 386; y++) {
    for (let x = 420; x <= 444; x++) {
      const [r, g, b, a] = getPx(master, x, y);
      if (a > 200 && r > 210) {
        nsr += r; nsg += g; nsb += b; nsc++;
      }
    }
  }
  const neckSkinR = nsc ? nsr / nsc : 252;
  const neckSkinG = nsc ? nsg / nsc : 216;
  const neckSkinB = nsc ? nsb / nsc : 221;

  // Build clean headless body canvas first (removing head & hair, cleanly inpainting tiny bob-tip overlap on collar)
  const cleanBody = createEmpty(W, H);
  for (let y = 342; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const a = master.data[i + 3];
      if (a === 0) continue;
      // Exclude face pixels (above chin curve)
      if (y < 352 && faceClean.data[i + 3] > 140) continue;
      // Exclude hair pixels in y=342..406 cleanly (including soft outer anti-alias edges)
      if (y <= 406 && frontHairAll.data[i + 3] > 18) continue;
      // Also exclude chestnut brown stray hair pixels at y=355..405 right along the collar top
      if (y <= 405 && x >= 315 && x <= 549) {
        const r = master.data[i], g = master.data[i + 1], b = master.data[i + 2];
        if (r > b + 14 && r < 145 && g < 115) continue;
      }
      cleanBody.data[i] = master.data[i];
      cleanBody.data[i + 1] = master.data[i + 1];
      cleanBody.data[i + 2] = master.data[i + 2];
      cleanBody.data[i + 3] = a;
    }
  }

  // Cleanly complete the upper sailor collar where the bob tips overlapped (~y=368..406, x=322..398 & 466..542)
  const colR = 54, colG = 48, colB = 60;
  const trimR = 42, trimG = 148, trimB = 244;
  const lineR = 40, lineG = 31, lineB = 40;

  for (let y = 368; y <= 406; y++) {
    for (let x = 316; x <= 548; x++) {
      if (cleanBody.data[(y * W + x) * 4 + 3] > 210) continue;
      const ax = Math.abs(x - 432);
      if (ax < 34 || ax > 116) continue;
      // Smooth curved collar top & outer contour
      const topY = 368 + smoothstep(34, 112, ax) * 26;
      const outerX = interpPiecewise(y, [
        [368, 66],
        [380, 96],
        [394, 112],
        [406, 116],
      ]);
      if (y < topY || ax > outerX) continue;
      if (frontHairAll.data[(y * W + x) * 4 + 3] < 10) continue;
      const dTop = y - topY;
      const dOut = outerX - ax;
      const isBorder = dTop < 3.4 || dOut < 3.4;
      const isTrim = Math.abs(dOut - 11) < 2.2 && y > topY + 6;
      if (isBorder) {
        setPx(cleanBody, x, y, lineR, lineG, lineB, 255);
      } else if (isTrim) {
        setPx(cleanBody, x, y, trimR, trimG, trimB, 255);
      } else {
        setPx(cleanBody, x, y, colR, colG, colB, 255);
      }
    }
  }

  // A. Extract extended neck + torso backing + thighs/stockings into body_inner
  // 1) Extended neck cylinder from y=316 down to y=398 (extends +30px above chin so head never detaches!)
  for (let y = 316; y <= 396; y++) {
    // Neck half-width ~24px at top, flares gently into trapezius/collarbones at y=380..396
    const halfW = y < 372 ? 23.5 : 23.5 + smoothstep(372, 396, y) * 24;
    for (let x = Math.floor(432 - halfW - 3); x <= Math.ceil(432 + halfW + 3); x++) {
      const dist = Math.abs(x - 432);
      const topRound = y < 326 ? smoothstep(316, 326, y) : 1;
      const edgeA = clamp((halfW + 1.5 - dist) * 140, 0, 255) * topRound;
      if (edgeA < 4) continue;
      const isLine = dist > halfW - 2.6 && y > 334 && y < 386;
      if (isLine) {
        setPx(bodyInner, x, y, 52, 36, 44, edgeA);
      } else {
        // Subtle rosy top-neck shadow under chin
        const sh = smoothstep(368, 328, y) * 0.08;
        setPx(
          bodyInner,
          x,
          y,
          neckSkinR * (1 - sh * 0.4),
          neckSkinG * (1 - sh * 1.1),
          neckSkinB * (1 - sh * 0.9),
          edgeA
        );
      }
    }
  }
  // Overlay real neck & chest skin from cleanBody (y=346..445, x=375..489)
  for (let y = 346; y <= 450; y++) {
    for (let x = 370; x <= 494; x++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a > 10 && r > 180 && g > 140) {
        blendOver(bodyInner, x, y, r, g, b, a);
      }
    }
  }
  // 2) Copy central torso & thighs/stockings into body_inner
  // - Central torso (y=385..710, strictly inside bodice bounds - 4px) as solid under-layer
  for (let y = 385; y <= 710; y++) {
    const lx = interpPiecewise(y, BODICE_LEFT_PTS) + 4;
    const rx = interpPiecewise(y, BODICE_RIGHT_PTS) - 4;
    for (let x = Math.floor(lx); x <= Math.ceil(rx); x++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a > 10) blendOver(bodyInner, x, y, r, g, b, a);
    }
  }
  // Curved bottom skirt hem curve (shared between body_inner thighs & skirt_pleated so zero seam or notch!)
  function skirtBottomMaxY(x) {
    const dx = Math.abs(x - 432) / 225;
    return 1011 - dx * dx * 32; // ~1011 at center pleats, ~979 at outer flared corners
  }

  // - Thighs & dark over-the-knee socks from cleanBody (strictly below skirtBottomMaxY(x)!)
  for (let y = 982; y < H; y++) {
    for (let x = 280; x <= 584; x++) {
      if (y <= skirtBottomMaxY(x)) continue;
      // Skip tiny center gap between thighs right below the skirt hem (y < 1018, x=418..446)
      if (y < 1018 && x >= 418 && x <= 446) continue;
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a > 10) {
        setPx(bodyInner, x, y, r, g, b, a);
      }
    }
  }
  // - Extend upper thighs smoothly upward behind the skirt (y=900..1012) matching exact thigh edge & skin tone!
  for (let y = 900; y <= 1012; y++) {
    const taper = (1012 - y) / 112;
    const l0 = Math.round(291 + taper * 10);
    const l1 = Math.round(416 + taper * 10);
    const r0 = Math.round(448 - taper * 10);
    const r1 = Math.round(573 - taper * 10);
    for (const [xa, xb] of [
      [l0, l1],
      [r0, r1],
    ]) {
      for (let x = xa; x <= xb; x++) {
        if (bodyInner.data[(y * W + x) * 4 + 3] > 200) continue;
        // Only fill strictly behind the skirt (never extend outside skirtBottomMaxY where real skin already sits)
        if (y > skirtBottomMaxY(x) + 1) continue;
        const edge = Math.min(x - xa, xb - x);
        if (edge < 3) {
          setPx(bodyInner, x, y, 52, 36, 44, 255);
        } else {
          // Soft rosy skirt shadow matching master_front.png upper thigh shadow
          const sh = smoothstep(1012, 955, y);
          setPx(bodyInner, x, y, 253 - sh * 10, 224 - sh * 18, 228 - sh * 14, 255);
        }
      }
    }
  }

  // B. Extract independent arms & cold-shoulder sleeves (arm_R = viewer left, arm_L = viewer right)
  for (let y = 376; y <= 944; y++) {
    // At y=640..684, tighten seam away from blouse dark side hem so zero hem stub bleeds onto arm cuff
    const bodyL =
      y <= 684
        ? interpPiecewise(y, BODICE_LEFT_PTS) - (y >= 638 ? 10 : 0)
        : interpPiecewise(y, SKIRT_LEFT_GAP_PTS) - 2;
    const bodyR =
      y <= 684
        ? interpPiecewise(y, BODICE_RIGHT_PTS) + (y >= 638 ? 10 : 0)
        : interpPiecewise(y, SKIRT_RIGHT_GAP_PTS) + 2;

    for (let x = 70; x <= Math.ceil(bodyL + 2); x++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a < 8) continue;
      const w = x <= bodyL - 1 ? 1 : clamp(1 - (x - (bodyL - 1)) / 3, 0, 1);
      if (w > 0.01) setPx(armR, x, y, r, g, b, a * w);
    }

    for (let x = Math.floor(bodyR - 2); x <= 794; x++) {
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a < 8) continue;
      const w = x >= bodyR + 1 ? 1 : clamp(1 - (bodyR + 1 - x) / 3, 0, 1);
      if (w > 0.01) setPx(armL, x, y, r, g, b, a * w);
    }
  }

  // Add +16px shoulder/sleeve underlap behind jacket_torso so arm swing NEVER reveals a seam gap!
  for (let y = 398; y <= 638; y++) {
    const bodyL = Math.floor(interpPiecewise(y, BODICE_LEFT_PTS));
    const bodyR = Math.ceil(interpPiecewise(y, BODICE_RIGHT_PTS));
    const [lr, lg, lb, la] = getPx(armR, bodyL - 6, y);
    if (la > 180) {
      for (let dx = 0; dx <= 16; dx++) {
        const x = bodyL - 2 + dx;
        const fade = clamp(1 - (dx - 10) / 7, 0, 1);
        if (armR.data[(y * W + x) * 4 + 3] < 200) {
          setPx(armR, x, y, lr, lg, lb, 255 * fade);
        }
      }
    }
    const [rr, rg, rb, ra] = getPx(armL, bodyR + 6, y);
    if (ra > 180) {
      for (let dx = 0; dx <= 16; dx++) {
        const x = bodyR + 2 - dx;
        const fade = clamp(1 - (dx - 10) / 7, 0, 1);
        if (armL.data[(y * W + x) * 4 + 3] < 200) {
          setPx(armL, x, y, rr, rg, rb, 255 * fade);
        }
      }
    }
  }

  // C. Extract independent pleated skirt (skirt_pleated) with +14px waistband underlap behind blouse!
  for (let y = 668; y <= 1012; y++) {
    const limL = y <= 684 ? interpPiecewise(y, BODICE_LEFT_PTS) - 2 : interpPiecewise(y, SKIRT_LEFT_GAP_PTS);
    const limR = y <= 684 ? interpPiecewise(y, BODICE_RIGHT_PTS) + 2 : interpPiecewise(y, SKIRT_RIGHT_GAP_PTS);
    for (let x = Math.floor(limL); x <= Math.ceil(limR); x++) {
      const wy = waistY(x);
      if (y < wy - 12 || y > skirtBottomMaxY(x)) continue;
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a < 8) continue;
      // Below y=986, exclude bare thigh skin AND outer thigh lines
      if (y > 986) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 140 && r > 165) continue;
      }
      if (y >= wy + 4) {
        setPx(skirtPleated, x, y, r, g, b, a);
      } else {
        const [sr, sg, sb, sa] = getPx(cleanBody, x, Math.round(wy + 14));
        if (sa > 150) {
          const fade = smoothstep(wy - 12, wy - 5, y);
          setPx(skirtPleated, x, y, sr, sg, sb, 255 * fade);
        }
      }
    }
  }

  // D. Extract white sailor blouse + dark collar + 3 blue buttons + hem band (jacket_torso)
  for (let y = 368; y <= 698; y++) {
    const lx = interpPiecewise(y, BODICE_LEFT_PTS);
    const rx = interpPiecewise(y, BODICE_RIGHT_PTS);
    for (let x = Math.floor(lx - 4); x <= Math.ceil(rx + 4); x++) {
      const wy = waistY(x) + 12;
      if (y > wy + 2) continue;
      const [r, g, b, a] = getPx(cleanBody, x, y);
      if (a < 8) continue;
      // Inside V-neck opening (y < 448, x inside V-wedge), exclude skin & anti-aliased pink neck pixels!
      if (y < 448) {
        const vHalfW = Math.max(0, (446 - y) * 0.66);
        if (Math.abs(x - 432) < vHalfW) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          if (lum > 115 && r > b) continue;
        }
      }
      const edgeL = smoothstep(lx - 4, lx + 1, x);
      const edgeR = 1 - smoothstep(rx - 1, rx + 4, x);
      const edgeB = 1 - smoothstep(wy - 1, wy + 2, y);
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
  const cx = 432, cy = 354, rx = 28, ry = 18;
  for (let y = cy - 22; y <= cy + 26; y++) {
    for (let x = cx - 34; x <= cx + 34; x++) {
      const [, , , ba] = getPx(bodyInner, x, y);
      if (ba < 100) continue;
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.hypot(dx, dy);
      if (d > 1.15) continue;
      const falloff = (1 - smoothstep(0.3, 1.15, d)) * smoothstep(cy - 18, cy - 4, y);
      if (falloff > 0.01) {
        setPx(ns, x, y, 198, 128, 146, falloff * 145);
      }
    }
  }
  return ns;
}

function buildEar(isLeft) {
  const png = createEmpty(W, H);
  // Subtle cute anime ear tucked right at cheek side (behind hair_side & face_base)
  const cx = isLeft ? 520 : 344;
  const cy = 266;
  const rx = 14, ry = 23;
  const dir = isLeft ? 1 : -1;
  const SS = 4;
  for (let y = cy - 28; y <= cy + 28; y++) {
    for (let x = cx - 22; x <= cx + 22; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS - 0.5;
          const py = y + (sy + 0.5) / SS - 0.5;
          const nx = ((px - cx) * dir) / rx;
          const ny = (py - cy) / ry;
          // Slightly wider at top, tapered at earlobe
          const lobeScale = 1 - Math.max(0, ny) * 0.28;
          const d = Math.hypot(nx / lobeScale, ny);
          if (d <= 1.0) {
            sa += 1;
            if (d > 0.80) {
              sr += 50; sg += 36; sb += 44; // crisp dark outline
            } else {
              const innerD = Math.hypot((nx - 0.05) / 0.52, (ny + 0.05) / 0.56);
              if (innerD < 0.7) {
                sr += 242; sg += 206; sb += 212; // soft inner ear shadow
              } else {
                sr += 254; sg += 242; sb += 244; // matching porcelain skin
              }
            }
          }
        }
      }
      if (sa > 0) {
        const n = SS * SS;
        setPx(png, x, y, sr / sa, sg / sa, sb / sa, (sa / n) * 255);
      }
    }
  }
  return png;
}

// ============================================================
// 4. COMMERCIAL 7-LAYER JELLY EYES (preserving Axia Aoi's iconic cyan V-eyes!)
// ============================================================

function extractCommercialEye(cx, cy, isLeft) {
  const xMin = Math.round(cx - 32);
  const xMax = Math.round(cx + 32);
  const yMin = Math.round(cy - 26);
  const yMax = Math.round(cy + 24);

  const sclera = createEmpty(W, H);
  const iris = createEmpty(W, H);
  const hlMain = createEmpty(W, H);
  const hlSub = createEmpty(W, H);
  const starry = createEmpty(W, H);
  const lashesUpper = createEmpty(W, H);
  const lashesLower = createEmpty(W, H);
  const crease = createEmpty(W, H);
  const closed = createEmpty(W, H);

  // Measure iris ellipse from master cyan pixels
  let iMinX = W, iMaxX = 0, iMinY = H, iMaxY = 0;
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const [r, , b, a] = getPx(master, x, y);
      if (a > 120 && b - r > 40 && b > 130) {
        if (x < iMinX) iMinX = x;
        if (x > iMaxX) iMaxX = x;
        if (y < iMinY) iMinY = y;
        if (y > iMaxY) iMaxY = y;
      }
    }
  }
  const rx = Math.max(11, (iMaxX - iMinX) * 0.52);
  const ry = Math.max(13, (iMaxY - iMinY) * 0.52);

  // 1) Classify eye pixels from master vs faceClean (ignoring bangs pixels above lashes)
  const isLash = new Uint8Array(W * H);
  const isInterior = new Uint8Array(W * H);

  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      if (frontHairAll.data[(y * W + x) * 4 + 3] > 170) continue;
      const [r, g, b, a] = getPx(master, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const blueChroma = b - r;
      const diffSkin = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      const dx = (x - cx) / (rx * 1.15);
      const dy = (y - cy) / (ry * 1.15);
      const dIris = Math.hypot(dx, dy);

      // Dark lash / eye contour (dark charcoal, low blue chroma)
      const darkLash =
        (lum < 92 && blueChroma < 42 && y <= cy + ry * 0.85) ||
        (y < cy - ry * 0.78 && lum < 155 && blueChroma < 28 && diffSkin > 55) ||
        (y >= cy + ry * 0.82 && y <= cy + ry * 1.15 && Math.abs(x - cx) <= rx * 1.55 && lum < 155 && diffSkin > 45);

      // Pure white sclera or cyan iris inside the eye socket
      const whiteSclera =
        !darkLash &&
        Math.abs(x - cx) <= rx * 1.65 &&
        y >= cy - ry * 0.82 &&
        y <= cy + ry * 0.92 &&
        (blueChroma > 18 || (lum > 246 && b >= r - 2));

      if (darkLash) {
        isLash[y * W + x] = 1;
      } else if (whiteSclera || (dIris <= 1.05 && diffSkin > 25)) {
        isInterior[y * W + x] = 1;
      }
    }
  }

  // 2) Build clean smooth sclera mask covering full eye opening
  const scRx = rx * 1.72;
  const scRy = ry * 1.04;
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const nx = (x - cx) / scRx;
      const ny = (y - (cy + 1)) / scRy;
      // Almond anime eye opening (slightly flatter bottom, gentle arch top)
      const topLim = -0.92 + nx * nx * 0.42;
      const botLim = 0.92 - nx * nx * 0.36;
      if (Math.abs(nx) <= 1.04 && ny >= topLim && ny <= botLim) {
        const edgeX = clamp((1.04 - Math.abs(nx)) * 8, 0, 1);
        const edgeY = clamp(Math.min(ny - topLim, botLim - ny) * 8, 0, 1);
        const a = Math.min(edgeX, edgeY);
        const tY = clamp((ny - topLim) / Math.max(0.1, botLim - topLim), 0, 1);
        const topShadow = Math.max(0, 1 - tY / 0.38);
        setPx(
          sclera,
          x,
          y,
          252 - topShadow * 26,
          253 - topShadow * 20,
          255 - topShadow * 8,
          a * 255
        );
      }
    }
  }

  // 3) Split master pixels into lashesUpper, lashesLower, iris, hlMain, hlSub
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      const [r, g, b, a] = getPx(master, x, y);
      if (a < 15) continue;

      if (isLash[y * W + x]) {
        if (y >= cy + ry * 0.62) {
          setPx(lashesLower, x, y, r, g, b, a);
        } else {
          setPx(lashesUpper, x, y, r, g, b, a);
        }
        continue;
      }

      if (frontHairAll.data[(y * W + x) * 4 + 3] > 180) continue;

      const dx = (x - cx) / (rx * 1.08);
      const dy = (y - cy) / (ry * 1.08);
      const d = Math.hypot(dx, dy);
      if (d > 1.04) continue;

      const edgeFade = d < 0.90 ? 1 : clamp((1.04 - d) / 0.14, 0, 1);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);

      // Axia Aoi's iconic bright white/ice-cyan V-sparkle inside iris -> hlMain + hlSub!
      const isMainVSparkle = d < 0.85 && lum > 205 && r > 155 && g > 215 && b > 235;
      const isSubCyanGlow =
        !isMainVSparkle && d < 0.88 && y >= cy + ry * 0.12 && g > 190 && b > 235 && r < 165;

      const tY = clamp((y - (cy - ry)) / (2 * ry), 0, 1);
      // Clean iris base behind highlights (so jelly bounce leaves no hole!)
      const baseIrisR = 16 + tY * 26;
      const baseIrisG = 96 + tY * 116;
      const baseIrisB = 196 + tY * 56;

      if (isMainVSparkle) {
        setPx(hlMain, x, y, r, g, b, a * edgeFade);
        setPx(iris, x, y, baseIrisR, baseIrisG, baseIrisB, a * edgeFade);
      } else if (isSubCyanGlow) {
        setPx(hlSub, x, y, r, g, b, a * 0.88 * edgeFade);
        setPx(iris, x, y, r * 0.55 + baseIrisR * 0.45, g * 0.65 + baseIrisG * 0.35, b * 0.85 + baseIrisB * 0.15, a * edgeFade);
      } else if (b - r > 18 || lum < 165 || (d < 0.82 && sat > 18)) {
        setPx(iris, x, y, r, g, b, a * edgeFade);
      }
    }
  }

  // Fill upper iris gently under the bangs overhang (top 3px of iris) so looking down never exposes a flat cut
  for (let y = Math.round(cy - ry * 1.02); y <= Math.round(cy - ry * 0.62); y++) {
    for (let x = Math.round(cx - rx * 0.95); x <= Math.round(cx + rx * 0.95); x++) {
      if (iris.data[(y * W + x) * 4 + 3] > 160) continue;
      const d = Math.hypot((x - cx) / (rx * 1.02), (y - cy) / (ry * 1.02));
      if (d <= 0.98) {
        const edgeFade = d < 0.86 ? 1 : clamp((0.98 - d) / 0.12, 0, 1);
        setPx(iris, x, y, 24, 68, 152, 255 * edgeFade);
      }
    }
  }

  // 4) Subtle delicate anime eyelid crease arc above upper lash
  for (let x = Math.round(cx - rx * 1.15); x <= Math.round(cx + rx * 1.15); x++) {
    const t = (x - cx) / (rx * 1.15);
    const arcY = cy - ry * 1.18 + t * t * 3.8;
    const taper = Math.cos(t * Math.PI * 0.5);
    for (let dy = -2; dy <= 2; dy++) {
      const py = Math.round(arcY) + dy;
      const dist = Math.abs(py - arcY);
      const a = clamp((1.1 - dist) * taper * 145, 0, 145);
      if (a > 4) setPx(crease, x, py, 140, 102, 108, a);
    }
  }

  // 5) Crisp cyan-white 4-point starry-eye overlay (4x supersampled)
  const SS = 4;
  for (let y = yMin; y <= yMax; y++) {
    for (let x = xMin; x <= xMax; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS - 0.5 - cx;
          const py = y + (sy + 0.5) / SS - 0.5 - (cy + 1);
          const ax = Math.abs(px) / (rx * 0.92);
          const ay = Math.abs(py) / (ry * 0.92);
          // 4-point astroid star: x^0.55 + y^0.55 <= 1
          const starD = Math.pow(ax, 0.56) + Math.pow(ay, 0.56);
          if (starD < 1.05) {
            const core = 1 - smoothstep(0.35, 0.78, starD);
            const halo = 1 - smoothstep(0.55, 1.05, starD);
            const a = Math.max(core, halo * 0.72);
            sr += 130 + core * 125;
            sg += 232 + core * 23;
            sb += 255;
            sa += a;
          }
        }
      }
      if (sa > 0.05) {
        const n = SS * SS;
        setPx(starry, x, y, sr / sa, sg / sa, sb / sa, clamp((sa / n) * 255, 0, 255));
      }
    }
  }

  // 6) Extract joyful curved closed eye directly from Nano Banana 3's sheet_expr_happy_open.png!
  const cX0 = isLeft ? 444 : 356;
  const cX1 = isLeft ? 506 : 420;
  for (let y = 230; y <= 268; y++) {
    for (let x = cX0; x <= cX1; x++) {
      if (frontHairAll.data[(y * W + x) * 4 + 3] > 160) continue;
      const [r, g, b, a] = getPx(happySheet, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 42 && lum < 175) {
        const alpha = clamp((diff - 35) * 4.5, 0, 255);
        setPx(closed, x, y, r, g, b, alpha);
      }
    }
  }

  return { sclera, iris, hlMain, hlSub, starry, lashesUpper, lashesLower, crease, closed };
}

// ============================================================
// 5. NOSE, 5-LAYER AIUEO MOUTH & EYEBROWS
// ============================================================

function extractNose() {
  const nose = createEmpty(W, H);
  for (let y = 259; y <= 273; y++) {
    for (let x = 424; x <= 438; x++) {
      const [r, g, b, a] = getPx(master, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 28) {
        setPx(nose, x, y, r, g, b, clamp((diff - 22) * 5.0, 0, 255));
      }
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

  // A. Closed cute smile directly from master_front.png
  for (let y = 290; y <= 312; y++) {
    for (let x = 404; x <= 460; x++) {
      const [r, g, b, a] = getPx(master, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff > 32) {
        setPx(closed, x, y, r, g, b, clamp((diff - 26) * 4.8, 0, 255));
      }
    }
  }

  // B. 4-layer open "Ah" mouth directly from Nano Banana 3's sheet_expr_happy_open.png!
  for (let y = 284; y <= 336; y++) {
    for (let x = 400; x <= 464; x++) {
      const [r, g, b, a] = getPx(happySheet, x, y);
      const [fr, fg, fb] = getPx(faceClean, x, y);
      if (a < 20) continue;
      const diff = Math.abs(r - fr) + Math.abs(g - fg) + Math.abs(b - fb);
      if (diff < 36) continue;

      const alpha = clamp((diff - 30) * 5.0, 0, 255);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const isOutline = lum < 122 || (y <= 295 && lum < 148 && r - b < 32);
      const isTeeth = !isOutline && lum > 218 && r - b < 24 && y <= 303;
      const isTongue = !isOutline && !isTeeth && r > 195 && g > 102 && y >= 303;

      if (isOutline) {
        setPx(lipOpen, x, y, r, g, b, alpha);
        setPx(cavity, x, y, 160, 74, 86, alpha * 0.88);
      } else {
        setPx(cavity, x, y, 168, 78, 90, alpha);
        if (isTeeth) {
          setPx(teeth, x, y, Math.min(255, r + 4), Math.min(255, g + 4), Math.min(255, b + 6), alpha);
        } else if (isTongue) {
          setPx(tongue, x, y, r, g, b, alpha);
        } else {
          setPx(cavity, x, y, r, g, b, alpha);
        }
      }
    }
  }

  // C. Cute rounded "O/U" pout mouth (4x supersampled, matched to happySheet rose-pink & charcoal palette)
  const pcx = 432, pcy = 304, prx = 11.5, pry = 9.5;
  const SS = 4;
  for (let y = 290; y <= 318; y++) {
    for (let x = 416; x <= 448; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = (x + (sx + 0.5) / SS - 0.5 - pcx) / prx;
          const py = (y + (sy + 0.5) / SS - 0.5 - pcy) / pry;
          const d = Math.hypot(px, py);
          if (d <= 1.0) {
            sa += 1;
            if (d > 0.78) {
              sr += 68; sg += 44; sb += 52; // clean warm charcoal lip outline
            } else if (py > 0.18) {
              sr += 238; sg += 146; sb += 156; // soft pink lower tongue glow
            } else {
              sr += 186; sg += 88; sb += 102; // warm rose interior
            }
          }
        }
      }
      if (sa > 0) {
        const n = SS * SS;
        setPx(pout, x, y, sr / sa, sg / sa, sb / sa, (sa / n) * 255);
      }
    }
  }

  return { closed, cavity, teeth, tongue, lipOpen, pout };
}

function buildEyebrow(isLeft) {
  // Clean thin warm chestnut-brown arched anime eyebrow (matched to Axia Aoi's hair & happySheet brows)
  const png = createEmpty(W, H);
  const cx = isLeft ? 475 : 387;
  const cy = 216;
  const halfLen = 22;
  const dir = isLeft ? 1 : -1;
  const SS = 4;
  for (let y = cy - 12; y <= cy + 12; y++) {
    for (let x = cx - 28; x <= cx + 28; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS - 0.5;
          const py = y + (sy + 0.5) / SS - 0.5;
          const t = ((px - cx) * dir) / halfLen; // -1 = inner, +1 = outer
          if (Math.abs(t) > 1.0) continue;
          // Gentle expressive anime brow arch
          const curveY = cy - (1 - t * t) * 3.4 + t * 1.4;
          const halfThick = 1.9 * Math.pow(Math.max(0, 1 - t * t * 0.78), 0.65);
          const d = Math.abs(py - curveY);
          if (d <= halfThick) {
            const cov = clamp((halfThick - d) * 1.6, 0, 1);
            sr += 78; sg += 54; sb += 48; // warm chestnut brown matching Axia Aoi's hair
            sa += cov;
          }
        }
      }
      if (sa > 0.04) {
        const n = SS * SS;
        setPx(png, x, y, sr / sa, sg / sa, sb / sa, clamp((sa / n) * 255, 0, 255));
      }
    }
  }
  return png;
}

// ============================================================
// 6. PORTRAIT AVATAR (256x256 centered on face & bangs + blue clips)
// ============================================================

function buildPortraitAvatar(src) {
  const S = 256;
  const avatar = createEmpty(S, S);
  // Crop box centered on head/face: x=262..602 (340px), y=62..402 (340px)
  const cropX = 262, cropY = 62, cropSize = 340;
  for (let dy = 0; dy < S; dy++) {
    for (let dx = 0; dx < S; dx++) {
      const fx = cropX + ((dx + 0.5) / S) * cropSize;
      const fy = cropY + ((dy + 0.5) / S) * cropSize;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = fx - ix, ty = fy - iy;
      const p00 = getPx(src, ix, iy);
      const p10 = getPx(src, ix + 1, iy);
      const p01 = getPx(src, ix, iy + 1);
      const p11 = getPx(src, ix + 1, iy + 1);
      const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      const a00 = p00[3] / 255, a10 = p10[3] / 255, a01 = p01[3] / 255, a11 = p11[3] / 255;
      const a = a00 * w00 + a10 * w10 + a01 * w01 + a11 * w11;
      if (a > 0.005) {
        const r = (p00[0] * a00 * w00 + p10[0] * a10 * w10 + p01[0] * a01 * w01 + p11[0] * a11 * w11) / a;
        const g = (p00[1] * a00 * w00 + p10[1] * a10 * w10 + p01[1] * a01 * w01 + p11[1] * a11 * w11) / a;
        const b = (p00[2] * a00 * w00 + p10[2] * a10 * w10 + p01[2] * a01 * w01 + p11[2] * a11 * w11) / a;
        const oi = (dy * S + dx) * 4;
        avatar.data[oi] = clamp(Math.round(r), 0, 255);
        avatar.data[oi + 1] = clamp(Math.round(g), 0, 255);
        avatar.data[oi + 2] = clamp(Math.round(b), 0, 255);
        avatar.data[oi + 3] = clamp(Math.round(a * 255), 0, 255);
      }
    }
  }
  return avatar;
}

// ============================================================
// 7. ASSEMBLE & COMMIT ATOMIC CHARACTER PACK (42 PARTS, SCHEMA 2)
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

const STAGE_TARGET_DIR = path.join(os.tmpdir(), `axia-aoi-pack-${process.pid}-${Date.now()}`);
const writer = createAtomicPackWriter(STAGE_TARGET_DIR, PACK_ID, W, H);

try {
  // 0. Back hair
  writer.registerPart({
    id: 'back_hair',
    name: 'Back Hair (Bob S-Wave)',
    nameZh: '后发（栗色短发摆锤）',
    group: 'hair',
    png: hair.backHair,
    pivotPx: [432, 180],
    meshCols: 16,
    meshRows: 14,
  });

  // 1-2. Arms & cold-shoulder puffed sleeves
  writer.registerPart({
    id: 'arm_R',
    name: 'Right Arm & Cold-Shoulder Sleeve',
    nameZh: '右臂与露肩泡泡袖',
    group: 'body',
    png: body.armR,
    pivotPx: [316, 444],
    meshCols: 10,
    meshRows: 14,
  });
  writer.registerPart({
    id: 'arm_L',
    name: 'Left Arm & Cold-Shoulder Sleeve',
    nameZh: '左臂与露肩泡泡袖',
    group: 'body',
    png: body.armL,
    pivotPx: [548, 444],
    meshCols: 10,
    meshRows: 14,
  });

  // 3. Inner body, extended neck & thigh-high stockings (36 vertical rows for unified Body->Neck->Head FK!)
  writer.registerPart({
    id: 'body_inner',
    name: 'Body, Extended Neck & Stockings',
    nameZh: '内搭躯干、延伸颈与过膝袜',
    group: 'body',
    png: body.bodyInner,
    pivotPx: [432, 560],
    meshCols: 16,
    meshRows: 36,
  });

  // 4. Dynamic chin shadow clipped to body_inner
  writer.registerPart({
    id: 'neck_shadow',
    name: 'Dynamic Chin Shadow',
    nameZh: '动态下颌颈影',
    group: 'body',
    png: neckShadow,
    pivotPx: [432, 354],
    meshCols: 6,
    meshRows: 4,
    clipBy: 'body_inner',
  });

  // 5. Independent pleated skirt (heavy cloth physics)
  writer.registerPart({
    id: 'skirt_pleated',
    name: 'Pleated Skirt (Cloth Physics)',
    nameZh: '深蓝条纹百褶裙（布料物理）',
    group: 'body',
    png: body.skirtPleated,
    pivotPx: [432, 682],
    meshCols: 16,
    meshRows: 14,
  });

  // 6. White sailor blouse bodice + dark sailor collar & blue buttons
  writer.registerPart({
    id: 'jacket_torso',
    name: 'Sailor Cold-Shoulder Blouse',
    nameZh: '白色水手领露肩上衣',
    group: 'body',
    png: body.jacketTorso,
    pivotPx: [432, 416],
    meshCols: 14,
    meshRows: 12,
  });

  // 7-8. Independent ears (negative X parallax)
  writer.registerPart({
    id: 'ear_R',
    name: 'Right Ear (Rear Parallax)',
    nameZh: '右耳（反视差景深）',
    group: 'head',
    png: earR,
    pivotPx: [344, 266],
    meshCols: 4,
    meshRows: 4,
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
  });

  // 9. Spotless earless featureless face base (4x4 Bezier cheek puff & jaw)
  writer.registerPart({
    id: 'face_base',
    name: 'Earless Face (4x4 Bezier)',
    nameZh: '无耳脸部底模（四阶贝塞尔）',
    group: 'head',
    png: faceClean,
    pivotPx: HEAD_PIVOT,
    meshCols: 14,
    meshRows: 14,
  });

  // 10. Nose (+1.24 positive X parallax)
  writer.registerPart({
    id: 'nose',
    name: 'Nose (+2.5D Parallax)',
    nameZh: '鼻尖（高景深视差）',
    group: 'face',
    png: nose,
    pivotPx: [431, 266],
    meshCols: 2,
    meshRows: 2,
  });

  // 11-28. Commercial 7-Layer Jelly Eyes (R & L)
  writer.registerPart({
    id: 'eye_R_sclera',
    name: 'Right Sclera (Mask)',
    nameZh: '右眼眼白（蒙版）',
    group: 'face',
    png: eyeR.sclera,
    pivotPx: EYE_R_CENTER,
    meshCols: 8,
    meshRows: 4,
  });
  writer.registerPart({
    id: 'eye_L_sclera',
    name: 'Left Sclera (Mask)',
    nameZh: '左眼眼白（蒙版）',
    group: 'face',
    png: eyeL.sclera,
    pivotPx: EYE_L_CENTER,
    meshCols: 8,
    meshRows: 4,
  });
  writer.registerPart({
    id: 'eye_R_iris',
    name: 'Right Cyan Iris (Jelly)',
    nameZh: '右眼蔚蓝虹膜（果冻物理）',
    group: 'face',
    png: eyeR.iris,
    pivotPx: EYE_R_CENTER,
    meshCols: 6,
    meshRows: 6,
    clipBy: 'eye_R_sclera',
  });
  writer.registerPart({
    id: 'eye_L_iris',
    name: 'Left Cyan Iris (Jelly)',
    nameZh: '左眼蔚蓝虹膜（果冻物理）',
    group: 'face',
    png: eyeL.iris,
    pivotPx: EYE_L_CENTER,
    meshCols: 6,
    meshRows: 6,
    clipBy: 'eye_L_sclera',
  });
  writer.registerPart({
    id: 'eye_R_highlight_sub',
    name: 'Right Cyan Sub-Glow',
    nameZh: '右眼青光次高光',
    group: 'face',
    png: eyeR.hlSub,
    pivotPx: EYE_R_CENTER,
    meshCols: 4,
    meshRows: 4,
    clipBy: 'eye_R_sclera',
  });
  writer.registerPart({
    id: 'eye_L_highlight_sub',
    name: 'Left Cyan Sub-Glow',
    nameZh: '左眼青光次高光',
    group: 'face',
    png: eyeL.hlSub,
    pivotPx: EYE_L_CENTER,
    meshCols: 4,
    meshRows: 4,
    clipBy: 'eye_L_sclera',
  });
  writer.registerPart({
    id: 'eye_R_highlight_main',
    name: 'Right V-Sparkle Highlight',
    nameZh: '右眼果冻主高光',
    group: 'face',
    png: eyeR.hlMain,
    pivotPx: EYE_R_CENTER,
    meshCols: 4,
    meshRows: 4,
    clipBy: 'eye_R_sclera',
  });
  writer.registerPart({
    id: 'eye_L_highlight_main',
    name: 'Left V-Sparkle Highlight',
    nameZh: '左眼果冻主高光',
    group: 'face',
    png: eyeL.hlMain,
    pivotPx: EYE_L_CENTER,
    meshCols: 4,
    meshRows: 4,
    clipBy: 'eye_L_sclera',
  });
  writer.registerPart({
    id: 'eye_R_starry',
    name: 'Right Azure Starry Overlay',
    nameZh: '右眼星芒（星星眼）',
    group: 'face',
    png: eyeR.starry,
    pivotPx: EYE_R_CENTER,
    meshCols: 4,
    meshRows: 4,
    clipBy: 'eye_R_sclera',
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'eye_L_starry',
    name: 'Left Azure Starry Overlay',
    nameZh: '左眼星芒（星星眼）',
    group: 'face',
    png: eyeL.starry,
    pivotPx: EYE_L_CENTER,
    meshCols: 4,
    meshRows: 4,
    clipBy: 'eye_L_sclera',
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'eye_R_lashes_lower',
    name: 'Right Lower Lash',
    nameZh: '右眼下睫毛',
    group: 'face',
    png: eyeR.lashesLower,
    pivotPx: EYE_R_CENTER,
    meshCols: 6,
    meshRows: 2,
  });
  writer.registerPart({
    id: 'eye_L_lashes_lower',
    name: 'Left Lower Lash',
    nameZh: '左眼下睫毛',
    group: 'face',
    png: eyeL.lashesLower,
    pivotPx: EYE_L_CENTER,
    meshCols: 6,
    meshRows: 2,
  });
  writer.registerPart({
    id: 'eye_R_lashes_upper',
    name: 'Right Upper Lash',
    nameZh: '右眼上睫毛（路径变形）',
    group: 'face',
    png: eyeR.lashesUpper,
    pivotPx: EYE_R_CENTER,
    meshCols: 8,
    meshRows: 4,
  });
  writer.registerPart({
    id: 'eye_L_lashes_upper',
    name: 'Left Upper Lash',
    nameZh: '左眼上睫毛（路径变形）',
    group: 'face',
    png: eyeL.lashesUpper,
    pivotPx: EYE_L_CENTER,
    meshCols: 8,
    meshRows: 4,
  });
  writer.registerPart({
    id: 'eye_R_crease',
    name: 'Right Double Eyelid',
    nameZh: '右眼双眼皮褶皱',
    group: 'face',
    png: eyeR.crease,
    pivotPx: EYE_R_CENTER,
    meshCols: 6,
    meshRows: 2,
  });
  writer.registerPart({
    id: 'eye_L_crease',
    name: 'Left Double Eyelid',
    nameZh: '左眼双眼皮褶皱',
    group: 'face',
    png: eyeL.crease,
    pivotPx: EYE_L_CENTER,
    meshCols: 6,
    meshRows: 2,
  });
  writer.registerPart({
    id: 'eye_R_closed',
    name: 'Right Closed Smile',
    nameZh: '右眼微笑闭眼',
    group: 'face',
    png: eyeR.closed,
    pivotPx: EYE_R_CENTER,
    meshCols: 8,
    meshRows: 4,
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'eye_L_closed',
    name: 'Left Closed Smile',
    nameZh: '左眼微笑闭眼',
    group: 'face',
    png: eyeL.closed,
    pivotPx: EYE_L_CENTER,
    meshCols: 8,
    meshRows: 4,
    includeInSanity: false,
  });

  // 29-34. 5-Layer AIUEO / VBridger Mouth
  writer.registerPart({
    id: 'mouth_cavity',
    name: 'Mouth Cavity (Mask)',
    nameZh: '口腔内腔（蒙版）',
    group: 'face',
    png: mouth.cavity,
    pivotPx: MOUTH_CENTER,
    meshCols: 8,
    meshRows: 6,
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'mouth_tongue',
    name: 'Mouth Tongue',
    nameZh: '口腔舌头',
    group: 'face',
    png: mouth.tongue,
    pivotPx: MOUTH_CENTER,
    meshCols: 6,
    meshRows: 4,
    clipBy: 'mouth_cavity',
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'mouth_teeth',
    name: 'Upper Teeth',
    nameZh: '上排牙齿',
    group: 'face',
    png: mouth.teeth,
    pivotPx: MOUTH_CENTER,
    meshCols: 6,
    meshRows: 2,
    clipBy: 'mouth_cavity',
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'mouth_lip_open',
    name: 'Open Mouth Lips',
    nameZh: '张嘴唇线（AIUEO）',
    group: 'face',
    png: mouth.lipOpen,
    pivotPx: MOUTH_CENTER,
    meshCols: 8,
    meshRows: 6,
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'mouth_pout',
    name: 'O/U Pout Mouth',
    nameZh: '嘟嘴口型（O/U）',
    group: 'face',
    png: mouth.pout,
    pivotPx: MOUTH_CENTER,
    meshCols: 8,
    meshRows: 4,
    includeInSanity: false,
  });
  writer.registerPart({
    id: 'mouth_closed',
    name: 'Closed Smile Mouth',
    nameZh: '闭口微笑唇线',
    group: 'face',
    png: mouth.closed,
    pivotPx: MOUTH_CENTER,
    meshCols: 8,
    meshRows: 4,
  });

  // 35-36. Independent Eyebrows (with translucent over-bangs pass)
  writer.registerPart({
    id: 'brow_R',
    name: 'Right Eyebrow',
    nameZh: '右眉（三段贝塞尔）',
    group: 'face',
    png: browR,
    pivotPx: [387, 216],
    meshCols: 8,
    meshRows: 2,
  });
  writer.registerPart({
    id: 'brow_L',
    name: 'Left Eyebrow',
    nameZh: '左眉（三段贝塞尔）',
    group: 'face',
    png: browL,
    pivotPx: [475, 216],
    meshCols: 8,
    meshRows: 2,
  });

  // 37-41. Layered Hair, Blue Hair Clips & Ahoge
  writer.registerPart({
    id: 'hair_side_R',
    name: 'Right Side Bob Hair',
    nameZh: '右侧内扣鬓发',
    group: 'hair',
    png: hair.sideR,
    pivotPx: [340, 172],
    meshCols: 10,
    meshRows: 14,
  });
  writer.registerPart({
    id: 'hair_side_L',
    name: 'Left Side Bob Hair',
    nameZh: '左侧内扣鬓发',
    group: 'hair',
    png: hair.sideL,
    pivotPx: [524, 172],
    meshCols: 10,
    meshRows: 14,
  });
  writer.registerPart({
    id: 'hair_bangs',
    name: 'Front Bangs & Crown',
    nameZh: '前刘海与顶发',
    group: 'hair',
    png: hair.bangs,
    pivotPx: [432, 128],
    meshCols: 14,
    meshRows: 12,
  });
  writer.registerPart({
    id: 'hair_bangs_clips',
    name: 'Twin Blue Hair Clips',
    nameZh: '双枚蔚蓝发卡',
    group: 'accessory',
    png: hair.clips,
    pivotPx: [361, 178],
    meshCols: 4,
    meshRows: 4,
  });
  writer.registerPart({
    id: 'ahoge',
    name: 'Top-Left Stray Ahoge',
    nameZh: '呆毛（高弹物理）',
    group: 'hair',
    png: hair.ahoge,
    pivotPx: [360, 88],
    meshCols: 6,
    meshRows: 6,
  });

  // Write portrait avatar for character capsule
  writer.writeAvatar(buildPortraitAvatar(master));

  const rig = writer.commit(
    {
      modelName: 'Axia Aoi · Commercial NB3 Live2D v1',
      version: '1.0.0-nb3-native-rgba',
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

  // Sync verified pack into public/characters/axia-aoi (Windows-safe: avoids EPERM on watched public/ dir renames)
  fs.rmSync(TARGET_DIR, { recursive: true, force: true });
  fs.cpSync(STAGE_TARGET_DIR, TARGET_DIR, { recursive: true });
  fs.rmSync(STAGE_TARGET_DIR, { recursive: true, force: true });

  console.log(
    `SUCCESS: Committed ${rig.parts.length} parts + avatar.png + schema:2 rig.json to ${TARGET_DIR}`
  );
  console.log(`Sanity composite written to ${SANITY_PATH}`);
} catch (err) {
  writer.abort();
  throw err;
}
