import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAM_DEFINITIONS } from '../src/types/live2d.ts';
import {
  DEFAULT_NEURO_LIVE_CONFIG,
  NeuroLiveEngine,
  resetAmbientOverlayState,
  sampleAmbientOverlay,
} from '../src/engine/neuroLiveEngine.ts';
import { sampleSemanticStateMotion } from '../src/engine/agentTimeline.ts';

const PARAM_BOUNDS = new Map(PARAM_DEFINITIONS.map((d) => [d.id, { min: d.min, max: d.max }]));

function assertFrameWithinBounds(frame) {
  assert.ok(frame && typeof frame === 'object');
  assert.ok(frame.params && typeof frame.params === 'object');
  for (const [paramId, value] of Object.entries(frame.params)) {
    assert.equal(typeof value, 'number', `${paramId} must be a number`);
    assert.ok(Number.isFinite(value), `${paramId} must be finite (got ${value})`);
    const bounds = PARAM_BOUNDS.get(paramId);
    assert.ok(bounds, `Unknown ParamId emitted: ${paramId}`);
    assert.ok(
      value >= bounds.min - 1e-9 && value <= bounds.max + 1e-9,
      `${paramId}=${value} out of bounds [${bounds.min}, ${bounds.max}]`
    );
  }

  const ef = frame.externalForce;
  assert.ok(ef && typeof ef === 'object');
  assert.ok(Number.isFinite(ef.gravityX) && Math.abs(ef.gravityX) <= 1.2 + 1e-9);
  assert.ok(Number.isFinite(ef.gravityY) && Math.abs(ef.gravityY) <= 1.2 + 1e-9);
  assert.ok(
    Number.isFinite(ef.impulseX) && ef.impulseX >= -1.25 - 1e-9 && ef.impulseX <= 1.25 + 1e-9,
    `impulseX=${ef.impulseX} out of [-1.25, 1.25]`
  );
  assert.ok(
    Number.isFinite(ef.impulseY) && ef.impulseY >= -1.25 - 1e-9 && ef.impulseY <= 1.25 + 1e-9,
    `impulseY=${ef.impulseY} out of [-1.25, 1.25]`
  );
  assert.equal(typeof frame.blinkTrigger, 'boolean');
  assert.ok(['chatty', 'curious', 'smug', 'hype', 'shy'].includes(frame.activeMood));
}

test('NeuroLiveEngine stays deterministic and strictly bounded across 60fps & 120fps and all liveliness/moods', () => {
  assert.deepEqual(DEFAULT_NEURO_LIVE_CONFIG, { mood: 'auto', liveliness: 1.0 });

  const moods = ['auto', 'chatty', 'curious', 'smug', 'hype', 'shy'];
  for (const mood of moods) {
    for (const liveliness of [0.2, 1.0, 1.8]) {
      const a = new NeuroLiveEngine({ mood, liveliness }, 0x12345678);
      const b = new NeuroLiveEngine({ mood, liveliness }, 0x12345678);
      const dt = mood === 'hype' ? 1 / 120 : 1 / 60;

      for (let i = 0; i < 180; i++) {
        const input = { dt, isSpeaking: false, speechEnergy: 0 };
        const fa = a.update(input);
        const fb = b.update(input);
        assertFrameWithinBounds(fa);
        assert.deepEqual(fa, fb, `Engine must be deterministic for seed (${mood}, ${liveliness}, frame ${i})`);
      }
    }
  }

  // Config clamping
  const clamped = new NeuroLiveEngine({ mood: 'auto', liveliness: 99 });
  assert.equal(clamped.getConfig().liveliness, 1.8);
  clamped.setConfig({ liveliness: -5 });
  assert.equal(clamped.getConfig().liveliness, 0.2);
});

test('NeuroLiveEngine NEVER flaps ParamMouthOpenY open when isSpeaking is false', () => {
  const moods = ['auto', 'chatty', 'curious', 'smug', 'hype', 'shy'];
  const tags = ['curious', 'smug', 'hype', 'flustered', 'shocked', 'happy', 'neutral'];

  for (const mood of moods) {
    const engine = new NeuroLiveEngine({ mood, liveliness: 1.5 }, 0x2468ace0);
    for (let i = 0; i < 600; i++) {
      const emotionEvents = i % 90 === 15 ? [tags[Math.floor(i / 90) % tags.length]] : undefined;
      const frame = engine.update({
        dt: 1 / 60,
        isSpeaking: false,
        speechEnergy: 0.9, // even if stale energy is passed while silent
        emotionEvents,
      });
      assert.equal(
        frame.params.ParamMouthOpenY,
        undefined,
        `ParamMouthOpenY must remain untouched when isSpeaking=false (mood=${mood}, frame=${i})`
      );
      assertFrameWithinBounds(frame);
    }
  }
});

test('NeuroLiveEngine generates saccadic gaze shifts, blink triggers, auto-mood cycling, and curious head-cocks', () => {
  const engine = new NeuroLiveEngine({ mood: 'auto', liveliness: 1.15 }, 0x7777beef);

  let maxAbsHeadZ = 0;
  let blinkCount = 0;
  let maxAbsGazeX = 0;
  let maxAbsGazeY = 0;
  let maxAbsImpX = 0;
  const seenMoods = new Set();

  // Simulate 25 seconds at 60fps
  for (let i = 0; i < 60 * 25; i++) {
    const frame = engine.update({ dt: 1 / 60, isSpeaking: false, speechEnergy: 0 });
    assertFrameWithinBounds(frame);
    seenMoods.add(frame.activeMood);
    if (frame.blinkTrigger) blinkCount++;
    maxAbsHeadZ = Math.max(maxAbsHeadZ, Math.abs(frame.params.ParamAngleZ ?? 0));
    maxAbsGazeX = Math.max(maxAbsGazeX, Math.abs(frame.params.ParamEyeBallX ?? 0));
    maxAbsGazeY = Math.max(maxAbsGazeY, Math.abs(frame.params.ParamEyeBallY ?? 0));
    maxAbsImpX = Math.max(maxAbsImpX, Math.abs(frame.externalForce.impulseX));
  }

  assert.ok(seenMoods.size >= 2, `Expected auto mood cycling over 25s, saw: ${[...seenMoods].join(', ')}`);
  assert.ok(maxAbsHeadZ >= 7.5, `Expected curious head-cock excursions >= 7.5 deg, got ${maxAbsHeadZ}`);
  assert.ok(blinkCount >= 1, `Expected blinkTrigger on large gaze/head shifts, got ${blinkCount}`);
  assert.ok(maxAbsGazeX >= 0.3, `Expected sideways saccadic gaze shifts, max |gazeX|=${maxAbsGazeX}`);
  assert.ok(maxAbsGazeY >= 0.15, `Expected vertical gaze variation, max |gazeY|=${maxAbsGazeY}`);
  assert.ok(maxAbsImpX >= 0.12, `Expected lively Physics3 lateral impulse on head turns, got ${maxAbsImpX}`);
});

test('NeuroLiveEngine drives speech prosody nods, brow/arm lifts, and crisp Physics3 impulses when speaking', () => {
  const silentEngine = new NeuroLiveEngine({ mood: 'chatty', liveliness: 1.0 }, 0x55aa55aa);
  const speakEngine = new NeuroLiveEngine({ mood: 'chatty', liveliness: 1.0 }, 0x55aa55aa);

  let silentPeakImpY = 0;
  let speakPeakImpY = 0;
  let silentHeadYRange = [Infinity, -Infinity];
  let speakHeadYRange = [Infinity, -Infinity];
  let silentBrowSum = 0;
  let speakBrowSum = 0;
  let silentArmSum = 0;
  let speakArmSum = 0;

  // 4 seconds of rhythmic syllable bursts
  for (let i = 0; i < 240; i++) {
    const t = i / 60;
    const pulse = Math.max(0, Math.sin(t * Math.PI * 5.0));
    const energy = pulse * pulse * 0.92;

    const fs = silentEngine.update({ dt: 1 / 60, isSpeaking: false, speechEnergy: 0 });
    const ft = speakEngine.update({ dt: 1 / 60, isSpeaking: true, speechEnergy: energy });

    assertFrameWithinBounds(fs);
    assertFrameWithinBounds(ft);

    silentPeakImpY = Math.max(silentPeakImpY, Math.abs(fs.externalForce.impulseY));
    speakPeakImpY = Math.max(speakPeakImpY, Math.abs(ft.externalForce.impulseY));

    const sy = fs.params.ParamAngleY ?? 0;
    const ty = ft.params.ParamAngleY ?? 0;
    silentHeadYRange = [Math.min(silentHeadYRange[0], sy), Math.max(silentHeadYRange[1], sy)];
    speakHeadYRange = [Math.min(speakHeadYRange[0], ty), Math.max(speakHeadYRange[1], ty)];

    silentBrowSum += fs.params.ParamBrowLY ?? 0;
    speakBrowSum += ft.params.ParamBrowLY ?? 0;
    silentArmSum += Math.abs(fs.params.ParamArmL ?? 0) + Math.abs(fs.params.ParamArmR ?? 0);
    speakArmSum += Math.abs(ft.params.ParamArmL ?? 0) + Math.abs(ft.params.ParamArmR ?? 0);
  }

  const silentSpanY = silentHeadYRange[1] - silentHeadYRange[0];
  const speakSpanY = speakHeadYRange[1] - speakHeadYRange[0];

  assert.ok(
    speakPeakImpY > silentPeakImpY + 0.15,
    `Expected stronger Physics3 impulseY during speech (${speakPeakImpY} vs ${silentPeakImpY})`
  );
  assert.ok(
    speakSpanY > silentSpanY + 1.5,
    `Expected larger rhythmic head-nod span during speech (${speakSpanY} vs ${silentSpanY})`
  );
  assert.ok(speakBrowSum > silentBrowSum + 5, 'Expected elevated brow lift during speech');
  assert.ok(speakArmSum > silentArmSum + 5, 'Expected expressive arm lifts during speech');
});

test('NeuroLiveEngine immediately reacts to [emotion] tags with mood shift, suggestedExpressionId, and impulse', () => {
  const engine = new NeuroLiveEngine({ mood: 'auto', liveliness: 1.0 }, 0xabcdef01);

  const cases = [
    { tag: 'curious', expectedMood: 'curious', expectedExpr: 'default' },
    { tag: '[smug]', expectedMood: 'smug', expectedExpr: 'smug' },
    { tag: 'hype', expectedMood: 'hype', expectedExpr: 'surprised' },
    { tag: 'flustered', expectedMood: 'shy', expectedExpr: 'shy' },
    { tag: 'shocked', expectedMood: 'hype', expectedExpr: 'surprised' },
    { tag: 'happy', expectedMood: 'chatty', expectedExpr: 'happy' },
    { tag: 'neutral', expectedMood: 'chatty', expectedExpr: 'default' },
  ];

  for (const c of cases) {
    const frame = engine.update({
      dt: 1 / 60,
      isSpeaking: true,
      speechEnergy: 0.4,
      emotionEvents: [c.tag],
    });
    assertFrameWithinBounds(frame);
    assert.equal(frame.activeMood, c.expectedMood, `Tag ${c.tag} should shift activeMood`);
    assert.equal(frame.suggestedExpressionId, c.expectedExpr, `Tag ${c.tag} should emit suggestedExpressionId`);
    assert.equal(
      frame.suggestedExpressionTag,
      c.tag.replaceAll('[', '').replaceAll(']', ''),
      `Tag ${c.tag} should emit its raw normalized tag so packs can override presets`
    );
    assert.ok(
      Math.hypot(frame.externalForce.impulseX, frame.externalForce.impulseY) > 0.1,
      `Tag ${c.tag} should emit a crisp reaction impulse`
    );

    // Subsequent frame without new emotionEvents emits null suggestedExpressionId
    const next = engine.update({ dt: 1 / 60, isSpeaking: true, speechEnergy: 0.4 });
    assert.equal(next.suggestedExpressionId, null);
    assert.equal(next.suggestedExpressionTag, null);
  }
});

test('NeuroScreenSignals bias gaze/impulse, accelerate saccades, and stay deterministic', () => {
  const run = ({ attentionX = 0, spikeFrame = -1, arousal = 0.5 } = {}) => {
    const engine = new NeuroLiveEngine({ mood: 'chatty', liveliness: 1.0 }, 0x5151c0de);
    let sumX = 0;
    let sumY = 0;
    let peakImpulse = 0;
    let blinks = 0;
    const frames = [];

    for (let i = 0; i < 300; i++) {
      const frame = engine.update({
        dt: 1 / 60,
        isSpeaking: false,
        speechEnergy: 0,
        screen: {
          attentionX,
          attentionY: 0,
          arousal,
          moodHint: null,
          spike: i === spikeFrame,
        },
      });
      assertFrameWithinBounds(frame);
      frames.push(frame);
      sumX += frame.params.ParamEyeBallX ?? 0;
      sumY += frame.params.ParamEyeBallY ?? 0;
      peakImpulse = Math.max(peakImpulse, Math.abs(frame.externalForce.impulseX));
      if (frame.blinkTrigger) blinks++;
    }

    return { meanX: sumX / 300, meanY: sumY / 300, peakImpulse, blinks, frames };
  };

  const right = run({ attentionX: 1 });
  const left = run({ attentionX: -1 });
  assert.ok(
    right.meanX > left.meanX + 0.05,
    `Screen attention must bias gaze (right ${right.meanX.toFixed(3)} vs left ${left.meanX.toFixed(3)})`
  );

  const spiked = run({ attentionX: 1, spikeFrame: 150 });
  assert.ok(
    spiked.peakImpulse > 0.2,
    `A screen scene-change spike must emit a crisp impulse, got ${spiked.peakImpulse}`
  );

  // Identical signals + seed must reproduce bit-identical frames.
  const a = run({ attentionX: 0.4, arousal: 0.9 });
  const b = run({ attentionX: 0.4, arousal: 0.9 });
  assert.deepEqual(a.frames, b.frames);

  // Screen arousal must never stop the autonomous blink cadence entirely.
  assert.ok(a.blinks >= 1, `Expected autonomous blinks in a 5s window, got ${a.blinks}`);
});

test('sampleAmbientOverlay stays silent <= 0.6s, fades in smoothly > 0.6s, and fades out to 0 on cursor move', () => {
  resetAmbientOverlayState(0x99887766);

  // Cursor moving / idle <= 0.6s -> empty overlay
  for (let i = 0; i < 20; i++) {
    const out = sampleAmbientOverlay(1 / 60, 0.35);
    assert.deepEqual(out, {});
  }

  // Cursor pauses > 0.6s -> fades in smoothly
  let earlyMag = 0;
  let fullMag = 0;
  for (let i = 0; i < 120; i++) {
    const idleSec = 0.65 + (i / 60);
    const out = sampleAmbientOverlay(1 / 60, idleSec);
    assert.equal(out.ParamMouthOpenY, undefined, 'Ambient overlay must never touch ParamMouthOpenY');
    const mag =
      Math.abs(out.ParamAngleZ ?? 0) +
      Math.abs(out.ParamAngleX ?? 0) +
      Math.abs(out.ParamEyeBallX ?? 0) * 5 +
      Math.abs(out.ParamBrowLY ?? 0) * 5;
    if (i === 5) earlyMag = mag;
    if (i >= 90) fullMag = Math.max(fullMag, mag);
  }
  assert.ok(fullMag > 0.5, `Expected visible ambient overlay once idle, got ${fullMag}`);
  assert.ok(fullMag > earlyMag, `Expected smooth fade-in (${earlyMag} -> ${fullMag})`);

  // Cursor moves again (cursorIdleSec = 0) -> smoothly fades back to 0 / {}
  let finalOut = {};
  for (let i = 0; i < 180; i++) {
    finalOut = sampleAmbientOverlay(1 / 60, 0);
  }
  assert.deepEqual(finalOut, {}, 'Ambient overlay must fade cleanly back to {} after cursor movement');
});

test('sampleSemanticStateMotion keeps idle empty and provides bounded non-repeating motion with gaze/brow life', () => {
  assert.deepEqual(sampleSemanticStateMotion('idle', 0), {});
  assert.deepEqual(sampleSemanticStateMotion('idle', 12.34), {});

  const states = ['listening', 'thinking', 'speaking', 'working', 'error'];
  for (const state of states) {
    const s1 = sampleSemanticStateMotion(state, 1.25);
    const s2 = sampleSemanticStateMotion(state, 1.25 + Math.PI * 2);
    assert.equal(s1.ParamMouthOpenY, undefined, `${state} must not flap ParamMouthOpenY`);
    assert.equal(typeof s1.ParamBrowLY, 'number', `${state} should include brow life`);
    assert.equal(typeof s1.ParamEyeBallX, 'number', `${state} should include gaze life`);

    // Irrational harmonics should not repeat exactly after 2*pi
    assert.notEqual(
      Number((s1.ParamAngleZ ?? 0).toFixed(4)),
      Number((s2.ParamAngleZ ?? 0).toFixed(4)),
      `${state} should be non-repeating across 2*pi`
    );

    for (const [paramId, val] of Object.entries(s1)) {
      const bounds = PARAM_BOUNDS.get(paramId);
      assert.ok(bounds, `Unknown param ${paramId}`);
      assert.ok(val >= bounds.min && val <= bounds.max, `${state}.${paramId}=${val} out of bounds`);
    }
  }
});
