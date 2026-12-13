import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OVERHAULED_VISEME_SHAPES,
  VowelCoarticulator,
  sampleCoarticulatedViseme,
} from '../src/engine/vowelCoarticulation.ts';
import { parseSpeechEmotionTags } from '../src/engine/viseme.ts';
import { SpeechEngine } from '../src/engine/speech.ts';

test('OVERHAULED_VISEME_SHAPES matches calibrated AIUEO & REST targets', () => {
  assert.deepEqual(OVERHAULED_VISEME_SHAPES.REST, { open: 0, form: 0.25, funnel: 0, pucker: 0 });
  assert.deepEqual(OVERHAULED_VISEME_SHAPES.A, { open: 0.94, form: 0.28, funnel: 0.14, pucker: 0.0 });
  assert.deepEqual(OVERHAULED_VISEME_SHAPES.I, { open: 0.28, form: 1.0, funnel: 0.0, pucker: 0.0 });
  assert.deepEqual(OVERHAULED_VISEME_SHAPES.U, { open: 0.34, form: -0.68, funnel: 0.42, pucker: 0.96 });
  assert.deepEqual(OVERHAULED_VISEME_SHAPES.E, { open: 0.58, form: 0.72, funnel: 0.06, pucker: 0.0 });
  assert.deepEqual(OVERHAULED_VISEME_SHAPES.O, { open: 0.78, form: -0.48, funnel: 0.96, pucker: 0.42 });
});

test('VowelCoarticulator maintains C1 smoothness across A->I->U->E->O->REST transitions', () => {
  const coart = new VowelCoarticulator();
  const sequence = ['A', 'I', 'U', 'E', 'O', 'REST'];
  const dt = 1 / 120;
  const framesPerVowel = 24; // 200ms per vowel

  let prevPos = coart.getCurrent();
  let prevVel = coart.getVelocity();
  let maxStepJump = 0;
  let maxVelJumpOnSwitch = 0;

  for (const viseme of sequence) {
    const target = OVERHAULED_VISEME_SHAPES[viseme];
    for (let f = 0; f < framesPerVowel; f++) {
      const next = coart.step(target, dt, { isSilenceRelease: viseme === 'REST' });
      const vel = coart.getVelocity();

      const stepJump = Math.max(
        Math.abs(next.open - prevPos.open),
        Math.abs(next.form - prevPos.form),
        Math.abs(next.funnel - prevPos.funnel),
        Math.abs(next.pucker - prevPos.pucker)
      );
      maxStepJump = Math.max(maxStepJump, stepJump);

      if (f === 0) {
        // Right at a target switch, velocity must evolve smoothly from prior velocity (no instantaneous snap)
        const velJump = Math.max(
          Math.abs(vel.open - prevVel.open),
          Math.abs(vel.form - prevVel.form),
          Math.abs(vel.funnel - prevVel.funnel),
          Math.abs(vel.pucker - prevVel.pucker)
        );
        maxVelJumpOnSwitch = Math.max(maxVelJumpOnSwitch, velJump);
      }

      // All channels remain finite and within anatomical bounds
      assert.ok(Number.isFinite(next.open) && next.open >= 0 && next.open <= 1);
      assert.ok(Number.isFinite(next.form) && next.form >= -1 && next.form <= 1);
      assert.ok(Number.isFinite(next.funnel) && next.funnel >= 0 && next.funnel <= 1);
      assert.ok(Number.isFinite(next.pucker) && next.pucker >= 0 && next.pucker <= 1);

      prevPos = next;
      prevVel = vel;
    }
  }

  // At 120fps, C1 spring displacement per frame stays well below a sudden 1st-order jump
  assert.ok(maxStepJump < 0.14, `expected smooth per-frame step, got ${maxStepJump}`);
  assert.ok(maxVelJumpOnSwitch < 12, `expected bounded acceleration at switch, got ${maxVelJumpOnSwitch}`);
});

test('VowelCoarticulator settles to exact target values and supports setTarget/reset/isSettled', () => {
  const coart = new VowelCoarticulator();
  assert.equal(coart.isSettled(), true);

  for (const viseme of ['A', 'I', 'U', 'E', 'O', 'REST']) {
    const target = OVERHAULED_VISEME_SHAPES[viseme];
    coart.setTarget(target);

    for (let i = 0; i < 120; i++) {
      coart.step(null, 1 / 60, { isSilenceRelease: viseme === 'REST' });
    }

    const cur = coart.getCurrent();
    assert.equal(coart.isSettled(), true, `should settle on ${viseme}`);
    assert.ok(Math.abs(cur.open - target.open) < 0.002, `${viseme} open settled`);
    assert.ok(Math.abs(cur.form - target.form) < 0.002, `${viseme} form settled`);
    assert.ok(Math.abs(cur.funnel - target.funnel) < 0.002, `${viseme} funnel settled`);
    assert.ok(Math.abs(cur.pucker - target.pucker) < 0.002, `${viseme} pucker settled`);
  }

  coart.reset(OVERHAULED_VISEME_SHAPES.O);
  assert.equal(coart.isSettled(), true);
  assert.equal(coart.getCurrent().funnel, OVERHAULED_VISEME_SHAPES.O.funnel);
  assert.equal(coart.getVelocity().open, 0);
});

test('VowelCoarticulator has faster jaw opening attack than closing and faster silence release', () => {
  const opener = new VowelCoarticulator(OVERHAULED_VISEME_SHAPES.REST);
  const closerNormal = new VowelCoarticulator(OVERHAULED_VISEME_SHAPES.A);
  const closerSilence = new VowelCoarticulator(OVERHAULED_VISEME_SHAPES.A);

  for (let i = 0; i < 4; i++) {
    opener.step(OVERHAULED_VISEME_SHAPES.A, 1 / 60);
    closerNormal.step(OVERHAULED_VISEME_SHAPES.REST, 1 / 60, { isSilenceRelease: false });
    closerSilence.step(OVERHAULED_VISEME_SHAPES.REST, 1 / 60, { isSilenceRelease: true });
  }

  const openProgress = opener.getCurrent().open / OVERHAULED_VISEME_SHAPES.A.open;
  const closeNormalProgress = 1 - closerNormal.getCurrent().open / OVERHAULED_VISEME_SHAPES.A.open;
  const closeSilenceProgress = 1 - closerSilence.getCurrent().open / OVERHAULED_VISEME_SHAPES.A.open;

  assert.ok(openProgress > closeNormalProgress, `opening (${openProgress}) should be crisper than normal close (${closeNormalProgress})`);
  assert.ok(closeSilenceProgress > closeNormalProgress, `silence release (${closeSilenceProgress}) should be faster than normal close (${closeNormalProgress})`);
});

test('VowelCoarticulator is NaN-safe and dt-clamped', () => {
  const coart = new VowelCoarticulator(OVERHAULED_VISEME_SHAPES.A);
  const bad = coart.step(
    { open: Number.NaN, form: Number.POSITIVE_INFINITY, funnel: -5, pucker: 99, mouthX: Number.NaN },
    Number.NaN
  );
  assert.ok(Number.isFinite(bad.open) && Number.isFinite(bad.form) && Number.isFinite(bad.funnel));

  const hugeDt = coart.step(OVERHAULED_VISEME_SHAPES.U, 50);
  assert.ok(Number.isFinite(hugeDt.open) && hugeDt.open >= 0 && hugeDt.open <= 1);
  assert.ok(Number.isFinite(hugeDt.form) && hugeDt.form >= -1 && hugeDt.form <= 1);
});

test('sampleCoarticulatedViseme anticipates lip rounding before O/U and preserves bilabial REST dips', () => {
  const timeline = {
    segments: [
      { viseme: 'A', startMs: 0, durMs: 160, charIndex: 0 },
      { viseme: 'O', startMs: 160, durMs: 160, charIndex: 1 },
      { viseme: 'REST', startMs: 320, durMs: 40, charIndex: 2 }, // bilabial b/p/m dip
      { viseme: 'U', startMs: 360, durMs: 160, charIndex: 2 },
    ],
    totalMs: 520,
  };

  // Mid-A (no lookahead yet) vs 15ms before O boundary (pre-rounding active)
  const midA = sampleCoarticulatedViseme(timeline, 60, 45);
  const preO = sampleCoarticulatedViseme(timeline, 145, 45);
  assert.ok(
    preO.funnel > midA.funnel + 0.15,
    `expected funnel pre-rounding before O: midA=${midA.funnel}, preO=${preO.funnel}`
  );
  assert.ok(
    preO.form < midA.form - 0.15,
    `expected form narrowing before O: midA=${midA.form}, preO=${preO.form}`
  );

  // Inside bilabial dip (320..360ms): jaw stays closed (open === 0), while lips pre-round toward U
  const dipMid = sampleCoarticulatedViseme(timeline, 345, 45);
  assert.equal(dipMid.open, 0, 'bilabial dip must preserve open === 0');
  assert.equal(dipMid.isSilence, true);
  assert.ok(dipMid.pucker > 0.1, `lips should pre-pucker for upcoming U during bilabial dip, got ${dipMid.pucker}`);

  // Continuity across A -> O boundary (159.5ms vs 160.5ms)
  const justBefore = sampleCoarticulatedViseme(timeline, 159.5, 45);
  const justAfter = sampleCoarticulatedViseme(timeline, 160.5, 45);
  assert.ok(Math.abs(justAfter.open - justBefore.open) < 0.08, 'smooth jaw across A->O boundary');
  assert.ok(Math.abs(justAfter.funnel - justBefore.funnel) < 0.08, 'smooth funnel across A->O boundary');
  assert.ok(Math.abs(justAfter.form - justBefore.form) < 0.08, 'smooth form across A->O boundary');
});

test('parseSpeechEmotionTags strips supported emotion tags case-insensitively and aligns charIndex', () => {
  const parsed = parseSpeechEmotionTags('[Happy] Hello [SMUG] world! [flustered]');
  assert.equal(parsed.cleanText, 'Hello world!');
  assert.deepEqual(parsed.tags, [
    { emotion: 'happy', charIndex: 0 },
    { emotion: 'smug', charIndex: 6 },
    { emotion: 'flustered', charIndex: 12 },
  ]);
  assert.equal(parsed.cleanText.slice(parsed.tags[1].charIndex), 'world!');

  // Preserves non-emotion bracketed tokens
  const mixed = parseSpeechEmotionTags('Item [1] and [custom] stay, [Curious] this triggers.');
  assert.equal(mixed.cleanText, 'Item [1] and [custom] stay, this triggers.');
  assert.equal(mixed.tags.length, 1);
  assert.equal(mixed.tags[0].emotion, 'curious');
  assert.equal(mixed.cleanText.slice(mixed.tags[0].charIndex), 'this triggers.');

  // CJK text without spaces
  const cjk = parseSpeechEmotionTags('你好[excited]世界[shy]');
  assert.equal(cjk.cleanText, '你好世界');
  assert.deepEqual(cjk.tags, [
    { emotion: 'excited', charIndex: 2 },
    { emotion: 'shy', charIndex: 4 },
  ]);
  assert.equal(cjk.cleanText.slice(cjk.tags[0].charIndex, cjk.tags[0].charIndex + 1), '世');

  // Consecutive leading tags
  const multi = parseSpeechEmotionTags('[hype][teasing] Let us go!');
  assert.equal(multi.cleanText, 'Let us go!');
  assert.deepEqual(multi.tags, [
    { emotion: 'hype', charIndex: 0 },
    { emotion: 'teasing', charIndex: 0 },
  ]);
});

test('SpeechEngine strips [emotion] tags before cloud TTS and emits timed emotions + prosody cues', async () => {
  let sentBody = null;
  let mockCtx = null;

  class MockAudioContext {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.sampleRate = 16000;
      this.destination = {};
      mockCtx = this;
    }
    resume() {
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      this.state = 'closed';
      return Promise.resolve();
    }
    decodeAudioData() {
      const durationSec = 1.0;
      const sampleRate = 16000;
      const data = new Float32Array(sampleRate);
      for (let i = 0; i < data.length; i++) {
        const t = i / sampleRate;
        data[i] = t > 0.1 && t < 0.9 ? Math.sin(2 * Math.PI * 320 * t) * 0.5 : 0;
      }
      return Promise.resolve({
        duration: durationSec,
        length: data.length,
        numberOfChannels: 1,
        sampleRate,
        getChannelData: () => data,
      });
    }
    createBufferSource() {
      return {
        buffer: null,
        onended: null,
        connect() {},
        start() {},
        stop() {},
      };
    }
    createAnalyser() {
      return {
        fftSize: 2048,
        smoothingTimeConstant: 0.45,
        frequencyBinCount: 1024,
        connect() {},
        getFloatFrequencyData(arr) {
          arr.fill(-100);
        },
      };
    }
  }

  const engine = new SpeechEngine({
    audioContextCtor: MockAudioContext,
    fetchImpl: async (_url, init) => {
      sentBody = JSON.parse(String(init.body));
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
    },
  });

  engine.updateSettings({
    engine: 'cloud',
    cloudBaseUrl: 'https://mock-tts.example/v1',
    cloudApiKey: 'test-key',
  });

  await engine.speak('[happy] Hello everyone [smug] today!');

  // Cloud TTS payload must NEVER contain bracketed emotion tags
  assert.ok(sentBody, 'fetchImpl should have been called');
  assert.equal(sentBody.input, 'Hello everyone today!');

  // Leading [happy] triggers at playback start
  assert.deepEqual(engine.consumeTriggeredEmotions(), ['happy']);
  assert.deepEqual(engine.consumeTriggeredEmotions(), []);

  // Mid-playback mouth sampling produces coarticulated mouth shape + energy + pitchAccent
  const out = { open: 0, form: 0, funnel: 0, pucker: 0 };
  mockCtx.currentTime = 0.25;
  const active = engine.sampleMouth(out, 1 / 60);
  assert.equal(active, true);
  assert.ok(out.open > 0, `expected open > 0 during voiced audio, got ${out.open}`);
  assert.ok((out.energy ?? 0) > 0, 'expected positive speech energy');
  assert.ok((out.pitchAccent ?? 0) >= 0, 'expected finite pitchAccent');

  // Advance near end of utterance so [smug] fires
  mockCtx.currentTime = 0.9;
  engine.sampleMouth(out, 1 / 60);
  assert.deepEqual(engine.consumeTriggeredEmotions(), ['smug']);

  engine.stop();
});
