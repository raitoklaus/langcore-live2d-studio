import test from 'node:test';
import assert from 'node:assert/strict';

test('holo card parameter clamps, view vector, and backside visibility obey holo-card contract', async () => {
  const {
    clampHoloDepth,
    clampContourGlow,
    clampFoilPower,
    computeHoloViewVector,
    isHoloCardFrontVisible,
    snapCardFlipBase,
  } = await import('../src/engine/holoCardMath.ts');

  assert.equal(clampHoloDepth(-10), -3);
  assert.equal(clampHoloDepth(10), 3);
  assert.equal(clampHoloDepth(1.25), 1.25);
  assert.equal(clampHoloDepth(Number.NaN), 0);

  assert.equal(clampContourGlow(-1), 0);
  assert.equal(clampContourGlow(5), 3);
  assert.equal(clampFoilPower(-0.5), 0);
  assert.equal(clampFoilPower(3), 1.5);

  const view = computeHoloViewVector(30, -30);
  assert.ok(Math.abs(view.viewX - -0.325) < 1e-6);
  assert.ok(Math.abs(view.viewY - 0.325) < 1e-6);

  // Front visible around 0 deg and 360 deg; back isolated around 180 deg
  assert.equal(isHoloCardFrontVisible(0, 0), true);
  assert.equal(isHoloCardFrontVisible(20, 40), true);
  assert.equal(isHoloCardFrontVisible(0, 180), false);
  assert.equal(isHoloCardFrontVisible(10, 195), false);
  assert.equal(isHoloCardFrontVisible(0, 360), true);

  assert.equal(snapCardFlipBase(40), 0);
  assert.equal(snapCardFlipBase(130), 180);
  assert.equal(snapCardFlipBase(-120), -180);
  assert.equal(snapCardFlipBase(350), 360);
});

test('computeArtAspectScale preserves exact character proportions across desktop, mobile, and 5:7 sources', async () => {
  const { computeArtAspectScale } = await import('../src/engine/holoCardMath.ts');

  // Wide desktop canvas (1440x900) mapped onto 5:7 portrait card (aspect 1.4) -> crops X only
  const desktop = computeArtAspectScale(1440, 900, 1.4);
  assert.equal(desktop.scaleY, 1);
  assert.ok(Math.abs(desktop.scaleX - (900 / 1440) / 1.4) < 1e-6);

  // Tall mobile canvas (390x844) mapped onto 5:7 portrait card -> crops Y only
  const mobile = computeArtAspectScale(390, 844, 1.4);
  assert.equal(mobile.scaleX, 1);
  assert.ok(Math.abs(mobile.scaleY - 1.4 / (844 / 390)) < 1e-6);

  // Matching 5:7 imported image -> exact 1:1 UV
  const exact = computeArtAspectScale(1000, 1400, 1.4);
  assert.deepEqual(exact, { scaleX: 1, scaleY: 1 });
});

test('computeCardTiltFromTracking and stepCardOrientation couple cleanly to gyro, webcam, demo, and cursor', async () => {
  const { computeCardTiltFromTracking, stepCardOrientation } = await import(
    '../src/engine/holoCardMath.ts'
  );

  const gyroTilt = computeCardTiltFromTracking({
    mode: 'gyro',
    timeSec: 0,
    pointerNormX: 0,
    pointerNormY: 0,
    headYawDeg: 20,
    headPitchDeg: -12,
  });
  assert.ok(gyroTilt.tiltY > 15 && gyroTilt.tiltY <= 34);
  assert.ok(gyroTilt.tiltX > 10 && gyroTilt.tiltX <= 30);

  const demo0 = computeCardTiltFromTracking({
    mode: 'demo',
    timeSec: 0,
    pointerNormX: 0,
    pointerNormY: 0,
    headYawDeg: 0,
    headPitchDeg: 0,
  });
  assert.ok(Math.abs(demo0.tiltY - 30) < 1e-6);

  let pose = { x: 0, y: 0, tx: 12, ty: 180, base: 180 };
  for (let i = 0; i < 40; i++) {
    pose = stepCardOrientation(pose, 0.03);
  }
  assert.ok(Math.abs(pose.x - 12) < 0.1);
  assert.ok(Math.abs(pose.y - 180) < 0.2);
});

test('classifyImportedCardFiles detects holo-card packs, banana3-25d-parallax folders, and single backgrounds', async () => {
  const { classifyImportedCardFiles } = await import('../src/engine/holoCardMath.ts');

  const holo = classifyImportedCardFiles([
    'my-card/manifest.json',
    'my-card/character.png',
    'my-card/background.png',
    'my-card/ui.png',
    'my-card/structure.png',
    'my-card/back.png',
  ]);
  assert.equal(holo.kind, 'holo-pack');
  assert.equal(holo.character, 'my-card/character.png');
  assert.equal(holo.background, 'my-card/background.png');
  assert.equal(holo.ui, 'my-card/ui.png');
  assert.equal(holo.structure, 'my-card/structure.png');
  assert.equal(holo.back, 'my-card/back.png');

  const parallax = classifyImportedCardFiles([
    '20261211_110000/original_raw.jpg',
    '20261211_110000/original_clean.png',
    '20261211_110000/qa/qa_layers_composite.png',
    '20261211_110000/scene_config.json',
    '20261211_110000/layers/L3.png',
    '20261211_110000/layers/L1.png',
    '20261211_110000/layers/L2.png',
  ]);
  assert.equal(parallax.kind, 'parallax-layers');
  assert.equal(parallax.sceneConfig, '20261211_110000/scene_config.json');
  assert.deepEqual(parallax.parallaxLayers, [
    '20261211_110000/layers/L1.png',
    '20261211_110000/layers/L2.png',
    '20261211_110000/layers/L3.png',
  ]);

  const single = classifyImportedCardFiles(['wallpaper.png']);
  assert.equal(single.kind, 'single-background');
  assert.equal(single.background, 'wallpaper.png');
});

test('3D volumetric slab layout, parallax Z planes, and dynamic wall lighting satisfy physical invariants', async () => {
  const {
    DEFAULT_HOLO_CARD_SETTINGS,
    clampHoloThickness,
    computeVolumetricSlabLayout,
    computeParallaxLayerZOffsets,
    computeSlabFaceLighting,
  } = await import('../src/engine/holoCardMath.ts');

  assert.equal(DEFAULT_HOLO_CARD_SETTINGS.displayMode, 'flat');
  assert.equal(DEFAULT_HOLO_CARD_SETTINGS.frameStyle, 'none');
  assert.equal(DEFAULT_HOLO_CARD_SETTINGS.depth, 0);
  assert.equal(DEFAULT_HOLO_CARD_SETTINGS.freezeSubject, true);
  assert.equal(DEFAULT_HOLO_CARD_SETTINGS.thickness, 28);

  assert.equal(clampHoloThickness(-5), 0);
  assert.equal(clampHoloThickness(99), 48);
  assert.equal(clampHoloThickness(Number.NaN), 28);

  // Zero thickness degrades cleanly to flat card
  const flat = computeVolumetricSlabLayout({ thicknessMm: 0, depth: 1.5, cardWidthPx: 340 });
  assert.equal(flat.volumetric, false);
  assert.equal(flat.slabPx, 0);
  assert.equal(flat.extrusionStrength, 0);

  // Volumetric recessed depth places character physically between recessed backdrop and front crystal glass
  const recessed = computeVolumetricSlabLayout({ thicknessMm: 28, depth: -2.0, cardWidthPx: 340 });
  assert.equal(recessed.volumetric, true);
  assert.ok(recessed.slabPx > 25);
  assert.ok(recessed.backPlateZ < recessed.backdropZ);
  assert.ok(recessed.backdropZ < recessed.characterZ);
  assert.ok(recessed.characterZ < recessed.frontGlassZ);
  assert.ok(recessed.extrusionStrength > 0.5);

  // Positive pop-out depth floats character physically in front of the front glass plane, with plaque ahead
  const popOut = computeVolumetricSlabLayout({ thicknessMm: 32, depth: 2.2, cardWidthPx: 340 });
  assert.ok(popOut.characterZ > popOut.frontGlassZ);
  assert.ok(popOut.plaqueZ > popOut.characterZ);

  // Multi-layer banana3-25d-parallax Z slices are strictly ascending inside the shadowbox chamber
  const zs = computeParallaxLayerZOffsets(4, recessed.halfSlabPx);
  assert.equal(zs.length, 4);
  for (let i = 1; i < zs.length; i++) {
    assert.ok(zs[i] > zs[i - 1], 'parallax layers must advance strictly forward along Z');
  }
  assert.ok(zs[0] >= -recessed.halfSlabPx);
  assert.ok(zs[zs.length - 1] < recessed.halfSlabPx);

  // Lighting responds monotonically to card rotation
  const tiltedLeft = computeSlabFaceLighting(-8, -32, 30);
  const tiltedRight = computeSlabFaceLighting(-8, 32, 30);
  assert.ok(tiltedLeft.rightLight > tiltedRight.rightLight);
  assert.ok(tiltedRight.leftLight > tiltedLeft.leftLight);
  assert.ok(tiltedLeft.frontDot > 0);
  assert.ok(computeSlabFaceLighting(0, 180, 30).frontDot < 0);
});

test('computeSubjectAutoFitRect frames any Live2D silhouette isotropically without cropping hands or ears', async () => {
  const { computeSubjectAutoFitRect } = await import('../src/engine/holoCardMath.ts');

  // 1) Knee-up portrait touching bottom of 1440x900 canvas -> grounded near bottom with 6% side/top margin
  const kneeUp = computeSubjectAutoFitRect(
    { minX: 460, minY: 70, maxX: 980, maxY: 899, srcW: 1440, srcH: 900 },
    1000,
    1400
  );
  assert.equal(kneeUp.bottomGrounded, true);
  assert.ok(kneeUp.dx >= 59 && kneeUp.dx + kneeUp.dw <= 941);
  assert.ok(kneeUp.dy >= 83 && kneeUp.dy + kneeUp.dh <= 1366);
  // Strict isotropic scaling (no horizontal/vertical distortion)
  assert.ok(Math.abs(kneeUp.dw / kneeUp.sw - kneeUp.dh / kneeUp.sh) < 1e-6);

  // 2) Full-body floating chibi well above bottom edge -> vertically centered inside the card/brick
  const chibi = computeSubjectAutoFitRect(
    { minX: 500, minY: 200, maxX: 900, maxY: 620, srcW: 1440, srcH: 900 },
    1000,
    1400
  );
  assert.equal(chibi.bottomGrounded, false);
  assert.ok(Math.abs((chibi.dy + chibi.dh / 2) - 700) < 2);
  assert.ok(Math.abs(chibi.dw / chibi.sw - chibi.dh / chibi.sh) < 1e-6);

  // 3) Wide-winged character -> constrained cleanly by horizontal padding without chopping wings
  const winged = computeSubjectAutoFitRect(
    { minX: 100, minY: 200, maxX: 1300, maxY: 700, srcW: 1440, srcH: 900 },
    1000,
    1400
  );
  assert.ok(winged.dx >= 59 && winged.dx + winged.dw <= 941);
  assert.ok(Math.abs(winged.dw / winged.sw - winged.dh / winged.sh) < 1e-6);
});

test('buildStandaloneHoloCardHtml emits a self-contained offline HTML card with escaped metadata and zero external CDN links', async () => {
  const { buildStandaloneHoloCardHtml } = await import('../src/engine/holoCardExport.ts');

  const html = buildStandaloneHoloCardHtml({
    name: 'Test <Card> & "SSR"',
    aspect: 1.4,
    displayMode: 'slab',
    depth: 0,
    thickness: 32,
    contourGlow: 0.6,
    foilPower: 1.1,
    characterDataUrl: 'data:image/png;base64,AAAA',
    backgroundDataUrl: 'data:image/png;base64,BBBB',
    uiDataUrl: 'data:image/png;base64,CCCC',
    backDataUrl: 'data:image/png;base64,DDDD',
  });

  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('Test &lt;Card&gt; &amp; &quot;SSR&quot;'));
  assert.ok(html.includes('data:image/png;base64,AAAA'));
  assert.ok(html.includes('wall-r') && html.includes('--slab:32px'));
  assert.ok(html.includes('2.5D Flat Card') && html.includes('3D Acrylic Brick'));
  assert.ok(html.includes('DeviceOrientationEvent'));
  assert.ok(html.includes('encodeHDR'));
  assert.ok(!/<script[^>]+src=/i.test(html), 'standalone HTML must have zero external script tags');
  assert.ok(!/<link[^>]+href=/i.test(html), 'standalone HTML must have zero external stylesheet links');
});

test('reusable CLI pipeline builds a standalone offline 2.5D/3D collectible from any transparent character PNG', async () => {
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const { PNG } = await import('pngjs');
  const { runBuildHoloCardCli } = await import('../scripts/build-holo-card.mjs');

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'holo-cli-test-'));
  try {
    // Synthesize a 120x120 transparent PNG containing an off-center opaque character silhouette
    const png = new PNG({ width: 120, height: 120 });
    for (let y = 20; y < 100; y++) {
      for (let x = 40; x < 90; x++) {
        const i = (y * 120 + x) * 4;
        png.data[i] = 95;
        png.data[i + 1] = 211;
        png.data[i + 2] = 243;
        png.data[i + 3] = 255;
      }
    }
    const charPath = path.join(tmpDir, 'custom_oc.png');
    const outPath = path.join(tmpDir, 'custom_oc_brick.html');
    await fs.writeFile(charPath, PNG.sync.write(png));

    const res = await runBuildHoloCardCli([
      '--character',
      charPath,
      '--name',
      'Custom OC',
      '--mode',
      'slab',
      '--thickness',
      '34',
      '--out',
      outPath,
    ]);
    assert.equal(res.outPath, outPath);
    assert.equal(res.mode, 'slab');

    const html = await fs.readFile(outPath, 'utf8');
    assert.ok(html.includes('Custom OC'));
    assert.ok(html.includes('--slab:34px'));
    assert.ok(html.includes('data:image/png;base64,'));
    assert.ok(!/<script[^>]+src=/i.test(html));
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('offline cards inherit the UI language and escape HTML and inline script content', async () => {
  const { buildStandaloneHoloCardHtml } = await import('../src/engine/holoCardExport.ts');
  const payload = {
    locale: 'zh-TW', name: '角色</script><b>標題</b>', aspect: 1.4, depth: 0,
    contourGlow: 0.4, foilPower: 1, characterDataUrl: 'data:image/png;base64,AAAA',
  };
  const html = buildStandaloneHoloCardHtml(payload);
  assert.match(html, /<html lang="zh-TW">/);
  assert.match(html, /角色&lt;\/script&gt;/);
  assert.doesNotMatch(html, /角色<\/script>/);
  const escaped = buildStandaloneHoloCardHtml({ ...payload, locale: 'ja" data-extra="value' });
  assert.doesNotMatch(escaped, /lang="ja" data-extra/);
});
