import {
  buildStarHistoryCacheUrl,
  buildStarHistoryHeaders,
  buildStarHistoryUpstreamUrl,
  STAR_HISTORY_CSP,
  STAR_HISTORY_FETCH_TIMEOUT_MS,
  STAR_HISTORY_MAX_SVG_BYTES,
  touchPresence,
} from './presenceCore.ts';

interface PresenceStorage {
  get<T>(key: string): Promise<T | undefined>;
  put<T>(key: string, value: T): Promise<void>;
}

interface PresenceState {
  storage: PresenceStorage;
}

interface PresenceNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

interface PresenceEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
  PRESENCE: PresenceNamespace;
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

const MAX_BODY_BYTES = 1024;

export class PresenceRoom {
  private readonly sessions = new Map<string, number>();

  constructor(_state: PresenceState) {}

  async fetch(request: Request): Promise<Response> {
    const contentLength = Number(request.headers.get('content-length') || '0');
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return Response.json({ error: 'Payload too large' }, { status: 413, headers: JSON_HEADERS });
    }
    let id = '';
    if (request.method === 'POST') {
      const raw = await request.text().catch(() => '');
      if (raw.length <= MAX_BODY_BYTES) {
        try {
          const body = JSON.parse(raw) as { id?: unknown } | null;
          if (body && typeof body.id === 'string') id = body.id;
        } catch {
          // Ignore malformed JSON body
        }
      }
    }
    const count = touchPresence(this.sessions, id, Date.now());
    return Response.json({ count }, { headers: JSON_HEADERS });
  }
}

export interface StarHistoryCache {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
}

export interface StarHistoryHandlerOptions {
  fetchImpl?: typeof fetch;
  cacheStorage?: StarHistoryCache | null;
  now?: () => number;
  timeoutMs?: number;
  maxBytes?: number;
}

const TEXT_ERROR_HEADERS = {
  'content-type': 'text/plain; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

function cancelBodySafely(response: Response): void {
  try {
    void response.body?.cancel().catch(() => {});
  } catch {
    // Ignore body cancellation failures on already-closed streams
  }
}

async function readBoundedUtf8Body(response: Response, maxBytes: number): Promise<string | null> {
  const rawLength = response.headers.get('content-length');
  if (rawLength !== null && rawLength.trim() !== '') {
    const contentLength = Number(rawLength);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      cancelBodySafely(response);
      return null;
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return null;
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder('utf-8').decode(merged);
  }

  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > maxBytes) return null;
  return new TextDecoder('utf-8').decode(buffer);
}

function hasHardenedStarHistoryHeaders(response: Response): boolean {
  return (
    response.headers.get('content-security-policy') === STAR_HISTORY_CSP &&
    response.headers.get('x-content-type-options') === 'nosniff' &&
    response.headers.get('x-frame-options') === 'DENY' &&
    response.headers.get('referrer-policy') === 'no-referrer'
  );
}

export async function handleStarHistory(
  request: Request,
  url: URL,
  options: StarHistoryHandlerOptions = {}
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, {
      status: 405,
      headers: {
        allow: 'GET, HEAD',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  }
  const cacheStorage =
    options.cacheStorage !== undefined
      ? options.cacheStorage
      : (globalThis as unknown as { caches?: { default?: StarHistoryCache } }).caches?.default;
  const cacheKey = new Request(buildStarHistoryCacheUrl(url), { method: 'GET' });
  if (cacheStorage) {
    const cached = await cacheStorage.match(cacheKey).catch(() => undefined);
    if (cached) {
      if (cached.status === 200 && hasHardenedStarHistoryHeaders(cached)) {
        if (request.method === 'HEAD') {
          cancelBodySafely(cached);
          return new Response(null, { status: cached.status, headers: cached.headers });
        }
        return cached;
      }
      cancelBodySafely(cached);
    }
  }
  const nowMs = options.now ? options.now() : Date.now();
  const timeoutMs = options.timeoutMs ?? STAR_HISTORY_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? STAR_HISTORY_MAX_SVG_BYTES;
  const fetchImpl = options.fetchImpl ?? fetch;
  const upstreamUrl = buildStarHistoryUpstreamUrl(url.searchParams.get('theme'), nowMs);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetchImpl(upstreamUrl, {
      headers: { accept: 'image/svg+xml,*/*' },
      signal: controller.signal,
    });
    const mediaType = (upstream.headers.get('content-type') || '').split(';', 1)[0].trim().toLowerCase();
    if (!upstream.ok || mediaType !== 'image/svg+xml') {
      cancelBodySafely(upstream);
      return new Response('Star history upstream unavailable', {
        status: 502,
        headers: TEXT_ERROR_HEADERS,
      });
    }
    const body = await readBoundedUtf8Body(upstream, maxBytes);
    if (body === null || !/<(?:[a-z0-9_-]+:)?svg[\s>/]/i.test(body)) {
      return new Response('Star history upstream invalid', {
        status: 502,
        headers: TEXT_ERROR_HEADERS,
      });
    }
    const headers = new Headers(buildStarHistoryHeaders());
    if (request.method === 'HEAD') {
      if (cacheStorage) {
        await cacheStorage.put(cacheKey, new Response(body, { status: 200, headers })).catch(() => {});
      }
      return new Response(null, { status: 200, headers });
    }
    const response = new Response(body, { status: 200, headers });
    if (cacheStorage) {
      await cacheStorage.put(cacheKey, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return new Response('Star history fetch failed', {
      status: 502,
      headers: TEXT_ERROR_HEADERS,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export default {
  async fetch(request: Request, env: PresenceEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/presence') {
      if (request.method !== 'GET' && request.method !== 'POST') {
        return new Response(null, { status: 405, headers: JSON_HEADERS });
      }
      const room = env.PRESENCE.get(env.PRESENCE.idFromName('studio'));
      return room.fetch(request);
    }
    if (url.pathname === '/api/star-history') {
      return handleStarHistory(request, url);
    }
    return env.ASSETS.fetch(request);
  },
};
