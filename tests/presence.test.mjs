import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStarHistoryCacheUrl,
  buildStarHistoryHeaders,
  buildStarHistoryUpstreamUrl,
  MAX_PRESENCE_SESSIONS,
  PRESENCE_TTL_MS,
  STAR_HISTORY_CSP,
  touchPresence,
} from '../server/presenceCore.ts';
import { handleStarHistory } from '../server/presence.ts';
import {
  PRESENCE_ID_KEY,
  PRESENCE_ID_PATTERN,
  createPresenceId,
  getOrCreatePresenceId,
} from '../src/bridge/presenceId.ts';

test('presence counts a live session and drops an expired one', () => {
  const sessions = new Map([
    ['stale-session', 1_000],
    ['kept-session1', 180_000],
  ]);
  const count = touchPresence(sessions, 'fresh-session', 200_000);
  assert.equal(count, 2);
  assert.equal(sessions.has('stale-session'), false);
  assert.equal(PRESENCE_TTL_MS, 180_000);
});

test('presence ignores ids that are not a session token', () => {
  const sessions = new Map();
  assert.equal(touchPresence(sessions, 'no', 1), 0);
  assert.equal(touchPresence(sessions, '', 1), 0);
});

test('presence caps active sessions to prevent unbounded DO storage growth', () => {
  const sessions = new Map();
  for (let i = 0; i < MAX_PRESENCE_SESSIONS + 25; i++) {
    touchPresence(sessions, `session-${String(i).padStart(6, '0')}`, 100_000 + i);
  }
  assert.equal(sessions.size, MAX_PRESENCE_SESSIONS);
  assert.equal(sessions.has('session-000000'), false);
  assert.equal(sessions.has(`session-${String(MAX_PRESENCE_SESSIONS + 24).padStart(6, '0')}`), true);
});

test('createPresenceId falls back cleanly when crypto.randomUUID is unavailable (non-HTTPS LAN)', () => {
  const uuidV4Re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  const fromRandomUuid = createPresenceId({
    randomUUID: () => '11111111-2222-4333-8444-555555555555',
  });
  assert.equal(fromRandomUuid, '11111111-2222-4333-8444-555555555555');

  const fromGetRandomValues = createPresenceId({
    randomUUID: undefined,
    getRandomValues(arr) {
      const view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      for (let i = 0; i < view.length; i++) view[i] = i + 1;
      return arr;
    },
  });
  assert.equal(fromGetRandomValues, '01020304-0506-4708-890a-0b0c0d0e0f10');
  assert.match(fromGetRandomValues, uuidV4Re);
  assert.match(fromGetRandomValues, PRESENCE_ID_PATTERN);

  const fromThrowingRandomUuid = createPresenceId({
    randomUUID() {
      throw new Error('NotAllowedError');
    },
    getRandomValues(arr) {
      const view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      view.fill(0x22);
      return arr;
    },
  });
  assert.equal(fromThrowingRandomUuid, '22222222-2222-4222-a222-222222222222');

  const fromInvalidRandomUuid = createPresenceId({
    randomUUID: () => 'bad!',
    getRandomValues(arr) {
      const view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      view.fill(0x33);
      return arr;
    },
  });
  assert.equal(fromInvalidRandomUuid, '33333333-3333-4333-b333-333333333333');

  const fromMathRandom = createPresenceId(null);
  assert.match(fromMathRandom, uuidV4Re);
  assert.match(fromMathRandom, PRESENCE_ID_PATTERN);

  const fromAllCryptoThrowing = createPresenceId({
    randomUUID() {
      throw new Error('randomUUID unavailable');
    },
    getRandomValues() {
      throw new Error('getRandomValues unavailable');
    },
  });
  assert.match(fromAllCryptoThrowing, uuidV4Re);
  assert.match(fromAllCryptoThrowing, PRESENCE_ID_PATTERN);

  const sessions = new Map();
  assert.equal(touchPresence(sessions, fromGetRandomValues, 10_000), 1);
  assert.equal(touchPresence(sessions, fromMathRandom, 10_000), 2);
  assert.equal(touchPresence(sessions, fromAllCryptoThrowing, 10_000), 3);
});

test('getOrCreatePresenceId persists valid IDs and survives storage + insecure-context errors', () => {
  const map = new Map();
  const storage = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
  const insecureCrypto = {
    randomUUID: undefined,
    getRandomValues(arr) {
      const view = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
      view.fill(0xab);
      return arr;
    },
  };

  const first = getOrCreatePresenceId(storage, insecureCrypto);
  const second = getOrCreatePresenceId(storage, insecureCrypto);
  assert.equal(first, second);
  assert.equal(map.get(PRESENCE_ID_KEY), first);

  map.set(PRESENCE_ID_KEY, 'bad!');
  const replaced = getOrCreatePresenceId(storage, insecureCrypto);
  assert.match(replaced, PRESENCE_ID_PATTERN);
  assert.equal(map.get(PRESENCE_ID_KEY), replaced);

  const throwingStorage = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  const fallbackId = getOrCreatePresenceId(throwingStorage, { randomUUID: undefined });
  assert.match(fallbackId, PRESENCE_ID_PATTERN);
});

test('buildStarHistoryUpstreamUrl normalizes theme and rolls cache bucket every 30 minutes', () => {
  const t0 = 1_800_000 * 1000; // exact bucket 1000
  const lightUrl = new URL(buildStarHistoryUpstreamUrl('light', t0));
  assert.equal(lightUrl.origin + lightUrl.pathname, 'https://api.star-history.com/chart');
  assert.equal(lightUrl.searchParams.get('repos'), 'misakago/langcore-live2d-studio');
  assert.equal(lightUrl.searchParams.get('type'), 'date');
  assert.equal(lightUrl.searchParams.get('theme'), null);
  assert.equal(lightUrl.searchParams.get('v'), '1000');

  const darkUrl = new URL(buildStarHistoryUpstreamUrl('dark', t0 + 1_800_000));
  assert.equal(darkUrl.searchParams.get('theme'), 'dark');
  assert.equal(darkUrl.searchParams.get('v'), '1001');

  const sanitized = new URL(buildStarHistoryUpstreamUrl('evil<script>', t0));
  assert.equal(sanitized.searchParams.get('theme'), null);
});

test('buildStarHistoryCacheUrl normalizes query params to prevent cache-busting', () => {
  const base = 'https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history';
  assert.equal(
    buildStarHistoryCacheUrl(new URL(`${base}?theme=light&bust=123&foo=bar`)),
    `${base}?theme=light`
  );
  assert.equal(buildStarHistoryCacheUrl(new URL(base)), `${base}?theme=light`);
  assert.equal(
    buildStarHistoryCacheUrl(new URL(`${base}?theme=dark&r=999`)),
    `${base}?theme=dark`
  );
  assert.equal(
    buildStarHistoryCacheUrl(new URL(`${base}?theme=unknown&x=1`)),
    `${base}?theme=light`
  );
});

test('buildStarHistoryHeaders includes sandbox CSP, framing protection, and nosniff', () => {
  const headers = buildStarHistoryHeaders();
  assert.equal(headers['content-type'], 'image/svg+xml; charset=utf-8');
  assert.equal(headers['content-security-policy'], STAR_HISTORY_CSP);
  assert.match(headers['content-security-policy'], /\bsandbox\b/);
  assert.match(headers['content-security-policy'], /default-src 'none'/);
  assert.match(headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.equal(headers['x-frame-options'], 'DENY');
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.equal(headers['referrer-policy'], 'no-referrer');
});

function createMemoryCache() {
  const store = new Map();
  return {
    store,
    async match(req) {
      const entry = store.get(req.url);
      if (!entry) return undefined;
      return new Response(entry.body.slice(0), {
        status: entry.status,
        headers: new Headers(entry.headers),
      });
    },
    async put(req, res) {
      const body = await res.arrayBuffer();
      store.set(req.url, {
        status: res.status,
        headers: Array.from(res.headers.entries()),
        body,
      });
    },
  };
}

test('handleStarHistory sets sandbox CSP & framing headers and reuses normalized cache key', async () => {
  const cache = createMemoryCache();
  let fetchCalls = 0;
  const svgBody = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';
  const fetchImpl = async () => {
    fetchCalls += 1;
    return new Response(svgBody, {
      status: 200,
      headers: { 'content-type': 'image/svg+xml; charset=utf-8' },
    });
  };

  const url1 = new URL(
    'https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=light&bust=1'
  );
  const res1 = await handleStarHistory(new Request(url1, { method: 'GET' }), url1, {
    fetchImpl,
    cacheStorage: cache,
    now: () => 1_800_000_000,
  });

  assert.equal(res1.status, 200);
  assert.equal(await res1.text(), svgBody);
  assert.equal(res1.headers.get('content-security-policy'), STAR_HISTORY_CSP);
  assert.equal(res1.headers.get('x-frame-options'), 'DENY');
  assert.equal(res1.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res1.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(fetchCalls, 1);

  // Different arbitrary query param must hit the exact same normalized cache key
  const url2 = new URL(
    'https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=light&bust=2&extra=abc'
  );
  const res2 = await handleStarHistory(new Request(url2, { method: 'GET' }), url2, {
    fetchImpl,
    cacheStorage: cache,
    now: () => 1_800_000_000,
  });
  assert.equal(res2.status, 200);
  assert.equal(await res2.text(), svgBody);
  assert.equal(fetchCalls, 1);

  // HEAD request reuses cache and returns empty body with the same security headers
  const headRes = await handleStarHistory(new Request(url2, { method: 'HEAD' }), url2, {
    fetchImpl,
    cacheStorage: cache,
    now: () => 1_800_000_000,
  });
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), '');
  assert.equal(headRes.headers.get('content-security-policy'), STAR_HISTORY_CSP);
  assert.equal(headRes.headers.get('x-frame-options'), 'DENY');
  assert.equal(fetchCalls, 1);

  // Non-GET/HEAD returns 405 with RFC-compliant Allow header
  const postRes = await handleStarHistory(new Request(url1, { method: 'POST' }), url1, {
    fetchImpl,
    cacheStorage: cache,
  });
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get('allow'), 'GET, HEAD');

  // HEAD on cold cache fetches upstream, populates cache, and returns empty body with headers
  const darkUrl = new URL(
    'https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=dark'
  );
  const coldHeadRes = await handleStarHistory(new Request(darkUrl, { method: 'HEAD' }), darkUrl, {
    fetchImpl,
    cacheStorage: cache,
    now: () => 1_800_000_000,
  });
  assert.equal(coldHeadRes.status, 200);
  assert.equal(await coldHeadRes.text(), '');
  assert.equal(coldHeadRes.headers.get('content-security-policy'), STAR_HISTORY_CSP);
  assert.equal(fetchCalls, 2);
  const warmDarkGet = await handleStarHistory(new Request(darkUrl, { method: 'GET' }), darkUrl, {
    fetchImpl,
    cacheStorage: cache,
    now: () => 1_800_000_000,
  });
  assert.equal(warmDarkGet.status, 200);
  assert.equal(await warmDarkGet.text(), svgBody);
  assert.equal(fetchCalls, 2);
});

test('handleStarHistory bypasses legacy or partially hardened cached entries', async () => {
  const cache = createMemoryCache();
  const normalizedUrl =
    'https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=dark';
  cache.store.set(normalizedUrl, {
    status: 200,
    headers: [
      ['content-type', 'image/svg+xml'],
      ['content-security-policy', "default-src 'self'"],
    ],
    body: new TextEncoder().encode('<svg></svg>').buffer,
  });

  let fetchCalls = 0;
  const freshSvg = '<svg data-fresh="1"></svg>';
  const res = await handleStarHistory(new Request(normalizedUrl), new URL(normalizedUrl), {
    cacheStorage: cache,
    fetchImpl: async () => {
      fetchCalls += 1;
      return new Response(freshSvg, {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      });
    },
  });

  assert.equal(fetchCalls, 1);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), freshSvg);
  assert.equal(res.headers.get('content-security-policy'), STAR_HISTORY_CSP);
});

test('handleStarHistory cancels error bodies, enforces size cap and timeout, and rejects non-SVG payloads', async () => {
  const url = new URL(
    'https://langcore-live2d-studio.togetherconsider.workers.dev/api/star-history?theme=light'
  );

  // 1. Non-OK / non-SVG response cancels upstream body and returns 502
  let canceledErrorStream = false;
  const errorStream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new TextEncoder().encode('<html>oops</html>'));
    },
    cancel() {
      canceledErrorStream = true;
    },
  });
  const badCtRes = await handleStarHistory(new Request(url), url, {
    cacheStorage: null,
    fetchImpl: async () =>
      new Response(errorStream, {
        status: 200,
        headers: { 'content-type': 'text/html; note=svg' },
      }),
  });
  assert.equal(badCtRes.status, 502);
  assert.equal(canceledErrorStream, true);

  // 2a. Oversized Content-Length rejects immediately and cancels stream without reading
  let canceledHeaderOversize = false;
  let pulledHeaderOversize = false;
  const headerOversizeStream = new ReadableStream(
    {
      pull(controller) {
        pulledHeaderOversize = true;
        controller.enqueue(new Uint8Array(16).fill(65));
      },
      cancel() {
        canceledHeaderOversize = true;
      },
    },
    { highWaterMark: 0 }
  );
  const headerOversizeRes = await handleStarHistory(new Request(url), url, {
    cacheStorage: null,
    maxBytes: 128,
    fetchImpl: async () =>
      new Response(headerOversizeStream, {
        status: 200,
        headers: { 'content-type': 'image/svg+xml', 'content-length': '999999' },
      }),
  });
  assert.equal(headerOversizeRes.status, 502);
  assert.equal(canceledHeaderOversize, true);
  assert.equal(pulledHeaderOversize, false);

  // 2b. Streaming oversized SVG is aborted and returns 502 without buffering unbounded data
  let canceledOversizeStream = false;
  const oversizeStream = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(64).fill(65));
    },
    cancel() {
      canceledOversizeStream = true;
    },
  });
  const oversizeRes = await handleStarHistory(new Request(url), url, {
    cacheStorage: null,
    maxBytes: 128,
    fetchImpl: async () =>
      new Response(oversizeStream, {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      }),
  });
  assert.equal(oversizeRes.status, 502);
  assert.equal(canceledOversizeStream, true);

  // 3. Content-Type claims svg but body is not an SVG document
  const fakeSvgRes = await handleStarHistory(new Request(url), url, {
    cacheStorage: null,
    fetchImpl: async () =>
      new Response('not an svg payload', {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      }),
  });
  assert.equal(fakeSvgRes.status, 502);

  // 4. Slow upstream aborts via timeout signal and returns 502
  let aborted = false;
  const timeoutRes = await handleStarHistory(new Request(url), url, {
    cacheStorage: null,
    timeoutMs: 25,
    fetchImpl: (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('Aborted'));
        });
      }),
  });
  assert.equal(timeoutRes.status, 502);
  assert.equal(aborted, true);
});
