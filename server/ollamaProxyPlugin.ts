import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { isAuthorizedLocalRequest } from './agentDriverCore.ts';

const UPSTREAM_HOST = '127.0.0.1';
const UPSTREAM_PORT = Number(process.env.OLLAMA_PORT ?? 11434);
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 30000;

/** `/api/ollama/generate` -> `/api/generate`, `/api/ollama/tags` -> `/api/tags`. */
const ROUTES: Record<string, string> = {
  '/api/ollama/generate': '/api/generate',
  '/api/ollama/tags': '/api/tags',
};

type Next = (err?: unknown) => void;
type MiddlewareHost = {
  middlewares: {
    use: (
      handler: (req: IncomingMessage, res: ServerResponse, next: Next) => void
    ) => void;
  };
};

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function forward(
  upstreamPath: string,
  req: IncomingMessage,
  res: ServerResponse,
  body: Buffer | null
): void {
  const upstreamReq = http.request(
    {
      host: UPSTREAM_HOST,
      port: UPSTREAM_PORT,
      path: upstreamPath,
      method: req.method ?? 'GET',
      headers: {
        'Content-Type':
          typeof req.headers['content-type'] === 'string'
            ? req.headers['content-type']
            : 'application/json',
        Accept: 'application/json',
      },
    },
    (upstreamRes) => {
      if (res.headersSent) {
        upstreamRes.resume();
        return;
      }
      res.statusCode = upstreamRes.statusCode ?? 502;
      res.setHeader(
        'Content-Type',
        upstreamRes.headers['content-type'] ?? 'application/json; charset=utf-8'
      );
      res.setHeader('Cache-Control', 'no-store');
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.setTimeout(UPSTREAM_TIMEOUT_MS, () => {
    upstreamReq.destroy(new Error('upstream_timeout'));
  });
  upstreamReq.on('error', () => {
    sendJson(res, 502, { error: 'ollama_unreachable' });
  });
  upstreamReq.end(body ?? undefined);
}

function attach(server: MiddlewareHost): void {
  const allowLan =
    process.env.SCREEN_VISION_ALLOW_LAN === '1' || process.env.AGENT_DRIVER_ALLOW_LAN === '1';

  server.middlewares.use((req, res, next) => {
    const url = req.url ?? '';
    const path = url.split('?')[0];
    const upstreamPath = ROUTES[path];
    if (!upstreamPath) {
      next();
      return;
    }
    if (!isAuthorizedLocalRequest(req, allowLan)) {
      sendJson(res, 403, { error: 'forbidden' });
      return;
    }

    if ((req.method ?? 'GET').toUpperCase() === 'GET') {
      forward(upstreamPath, req, res, null);
      return;
    }

    const chunks: Buffer[] = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      if (aborted) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        aborted = true;
        sendJson(res, 413, { error: 'payload_too_large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      forward(upstreamPath, req, res, Buffer.concat(chunks));
    });
    req.on('error', () => {
      if (aborted) return;
      aborted = true;
      sendJson(res, 400, { error: 'bad_request' });
    });
  });
}

/**
 * Local-only proxy to a running Ollama instance so the Studio can request a
 * screen-understanding look without CORS or shipping an API key.
 *
 * Registered for both dev (`configureServer`) and `vite preview`
 * (`configurePreviewServer`). On static hosting the route simply 404s and the
 * AI Live layer falls back to local screen metrics.
 */
export function ollamaProxyPlugin(): Plugin {
  return {
    name: 'langcore-ollama-proxy',
    configureServer(server) {
      attach(server);
    },
    configurePreviewServer(server) {
      attach(server);
    },
  };
}
