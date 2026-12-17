import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCREEN_VISION_SETTINGS,
  SCREEN_READ_JSON_SCHEMA,
  ScreenVisionClient,
  buildScreenPrompt,
  parseScreenRead,
} from '../src/engine/screenVision.ts';

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

test('buildScreenPrompt carries the strict JSON contract, mood hint, and recent lines', () => {
  const prompt = buildScreenPrompt({
    mood: 'curious',
    recentLines: ['one', 'two', 'three', 'four'],
  });
  assert.match(prompt, /strict JSON only/);
  assert.match(prompt, /"activity"/);
  assert.match(prompt, /"attention"/);
  assert.match(prompt, /"arousal"/);
  assert.match(prompt, /"mood"/);
  assert.match(prompt, /"line"/);
  assert.match(prompt, /Never write a list/);
  assert.match(prompt, /Example reply:/);
  assert.match(prompt, /Current mood hint: curious/);
  assert.match(prompt, /three \| four/);
  assert.doesNotMatch(prompt, /one \| two/, 'only the latest three lines are kept');

  assert.match(buildScreenPrompt(), /Current mood hint: auto/);
  assert.match(buildScreenPrompt(), /Recent comments: none/);
});

test('parseScreenRead accepts fenced JSON, maps fields, and normalizes the emotion tag', () => {
  const raw = [
    '```json',
    JSON.stringify({
      activity: 'coding',
      attention: 'left',
      arousal: 0.72,
      mood: 'hype',
      line: '[shocked] Whoa, that build finished fast!',
    }),
    '```',
  ].join('\n');

  const read = parseScreenRead(raw, { latencyMs: 1234, now: 42 });
  assert.ok(read);
  assert.equal(read.activity, 'coding');
  assert.equal(read.attention, 'left');
  assert.equal(read.arousal, 0.72);
  assert.equal(read.mood, 'hype');
  assert.equal(read.emotionTag, 'shocked');
  assert.equal(read.line, '[shocked] Whoa, that build finished fast!');
  assert.equal(read.latencyMs, 1234);
  assert.equal(read.at, 42);
});

test('parseScreenRead tolerates prose around the object and falls back to mood tags', () => {
  const read = parseScreenRead(
    'Sure! {"activity":"reading","attention":"center","arousal":2,"mood":"shy","line":"That article looks cozy."}'
  );
  assert.ok(read);
  assert.equal(read.arousal, 1, 'arousal is clamped');
  assert.equal(read.activity, 'reading');
  assert.equal(read.emotionTag, 'flustered', 'mood shy maps to the flustered tag');

  const unknown = parseScreenRead({
    activity: 'underwater-basket-weaving',
    attention: 'diagonal',
    arousal: -3,
    mood: 'existential',
    line: 'Hello there.',
  });
  assert.ok(unknown);
  assert.equal(unknown.activity, 'other');
  assert.equal(unknown.attention, 'center');
  assert.equal(unknown.arousal, 0);
  assert.equal(unknown.mood, null);
  assert.equal(unknown.emotionTag, null);
});

test('parseScreenRead repairs small-model quirks: array lines and copied enum placeholders', () => {
  const arrayLine = parseScreenRead({
    activity: 'coding|browsing|reading|watching|gaming|chat|idle|other',
    attention: 'left|center|right|up|down',
    arousal: '0.8',
    mood: 'Chatty',
    line: ['[happy] Short line'],
  });
  assert.ok(arrayLine);
  assert.equal(arrayLine.activity, 'other', 'pipe placeholder falls back to other');
  assert.equal(arrayLine.attention, 'center', 'pipe placeholder falls back to center');
  assert.equal(arrayLine.arousal, 0.8, 'numeric strings are accepted');
  assert.equal(arrayLine.mood, 'chatty', 'mood is case-insensitive');
  assert.equal(arrayLine.line, '[happy] Short line');
  assert.equal(arrayLine.emotionTag, 'happy');
});

test('parseScreenRead rejects unparseable or line-less payloads', () => {
  assert.equal(parseScreenRead('not json at all'), null);
  assert.equal(parseScreenRead('{"activity":"coding"}'), null);
  assert.equal(parseScreenRead('{"line":"   "}'), null);
  assert.equal(parseScreenRead(null), null);
  assert.equal(parseScreenRead([1, 2, 3]), null);
});

test('ScreenVisionClient.health reports model presence and offline errors', async () => {
  const tags = { models: [{ name: 'qwen3.5:0.8b' }, { name: 'gemma4:12b' }] };
  const client = new ScreenVisionClient({
    fetchImpl: async () => jsonResponse(tags),
  });
  const health = await client.health();
  assert.equal(health.ok, true);
  assert.equal(health.hasModel, true);
  assert.deepEqual(health.models, ['qwen3.5:0.8b', 'gemma4:12b']);

  const missing = new ScreenVisionClient({
    fetchImpl: async () => jsonResponse({ models: [{ name: 'gemma4:12b' }] }),
  });
  const missingHealth = await missing.health();
  assert.equal(missingHealth.ok, true);
  assert.equal(missingHealth.hasModel, false);

  const offline = new ScreenVisionClient({
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
  });
  const offlineHealth = await offline.health();
  assert.equal(offlineHealth.ok, false);
  assert.equal(offlineHealth.error, 'ECONNREFUSED');
});

test('ScreenVisionClient.look sends a tiny non-thinking JSON request and parses the reply', async () => {
  let captured = null;
  const client = new ScreenVisionClient({
    model: 'qwen3.5:0.8b',
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return jsonResponse({
        response: '{"activity":"gaming","attention":"right","arousal":0.8,"mood":"hype","line":"[hype] That boss is huge!"}',
        done: true,
      });
    },
  });

  const read = await client.look('BASE64JPEG', { recentLines: ['earlier line'] });
  assert.ok(read);
  assert.equal(read.activity, 'gaming');
  assert.equal(read.emotionTag, 'hype');

  assert.equal(captured.url, '/api/ollama/generate');
  assert.equal(captured.init.method, 'POST');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.model, 'qwen3.5:0.8b');
  assert.equal(body.stream, false);
  assert.equal(body.think, false);
  assert.deepEqual(body.format, SCREEN_READ_JSON_SCHEMA);
  assert.deepEqual(body.images, ['BASE64JPEG']);
  assert.equal(body.options.num_ctx, 2048);
  assert.equal(body.options.num_predict, 72);
  assert.ok(body.options.num_thread >= 1 && body.options.num_thread <= 16);
});

test('ScreenVisionClient.look degrades to null on HTTP errors, unparseable replies, and concurrency', async () => {
  const httpError = new ScreenVisionClient({
    fetchImpl: async () => jsonResponse({ error: 'nope' }, 500),
  });
  assert.equal(await httpError.look('JPEG'), null);
  assert.equal(httpError.getLastError(), 'HTTP 500');

  const garbage = new ScreenVisionClient({
    fetchImpl: async () => jsonResponse({ response: 'I cannot do that.' }),
  });
  assert.equal(await garbage.look('JPEG'), null);
  assert.equal(garbage.getLastError(), 'unparseable');

  const offline = new ScreenVisionClient({
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(await offline.look('JPEG'), null);
  assert.equal(offline.getLastError(), 'network');

  let resolveFirst;
  const pending = new ScreenVisionClient({
    fetchImpl: () =>
      new Promise((resolve) => {
        resolveFirst = () =>
          resolve(jsonResponse({ response: '{"activity":"idle","line":"[happy] Just watching."}' }));
      }),
  });
  const first = pending.look('JPEG');
  assert.equal(pending.isBusy(), true);
  assert.equal(await pending.look('JPEG'), null, 'a second concurrent look is dropped');
  resolveFirst();
  const firstRead = await first;
  assert.ok(firstRead);
  assert.equal(pending.isBusy(), false);
});

test('screen vision defaults keep the look budget tiny', () => {
  assert.equal(DEFAULT_SCREEN_VISION_SETTINGS.model, 'qwen3.5:0.8b');
  assert.equal(DEFAULT_SCREEN_VISION_SETTINGS.minIntervalMs, 20000);
  assert.equal(DEFAULT_SCREEN_VISION_SETTINGS.resolution, 512);
});
