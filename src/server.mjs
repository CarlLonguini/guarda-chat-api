import http from 'node:http';
import { timingSafeEqual, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { moderate } from './moderation.mjs';
import { IMAGE_LIMIT, photoType, openAIImageClassifier } from './image-moderation.mjs';

const MAX_BODY_BYTES = 16_384;
const MAX_MESSAGE_CHARS = 2_000;
const WINDOW_MS = 60_000;
const digest = value => createHash('sha256').update(value).digest();

function json(res, status, body, headers = {}) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers
  });
  res.end(JSON.stringify(body));
}

export function createModerationServer({ apiKey, maxPerMinute = 120, imageClassifier } = {}) {
  if (typeof apiKey !== 'string' || !/^[A-Za-z0-9_-]{32,256}$/.test(apiKey)) {
    throw new Error('MODERATION_API_KEY deve ter de 32 a 256 caracteres: letras, números, _ ou -.');
  }
  if (!Number.isSafeInteger(maxPerMinute) || maxPerMinute < 1) {
    throw new Error('maxPerMinute deve ser um inteiro positivo.');
  }
  const keyHash = digest(apiKey);
  let windowStart = performance.now();
  let requests = 0;
  let activeImages = 0;
  return http.createServer({
    headersTimeout: 5_000, requestTimeout: 10_000, keepAliveTimeout: 3_000,
    connectionsCheckingInterval: 1_000, maxHeaderSize: 8_192
  }, (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (path === '/healthz') {
      if (req.method !== 'GET') return json(res, 405, { error: 'method_not_allowed' }, { Allow: 'GET' });
      return json(res, 200, { status: 'ok' });
    }
    const photo = path === '/v1/moderate-image';
    if (path !== '/v1/moderate' && !photo) return json(res, 404, { error: 'not_found' });
    if (req.method !== 'POST') return json(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' });

    const auth = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{32,256})$/i);
    if (!auth || !timingSafeEqual(digest(auth[1]), keyHash)) {
      return json(res, 401, { error: 'unauthorized' }, {
        'WWW-Authenticate': 'Bearer', Connection: 'close'
      });
    }

    if (photo && !imageClassifier) {
      return json(res, 503, { error: 'image_moderation_unavailable' }, { Connection: 'close' });
    }
    const now = performance.now();
    if (now - windowStart >= WINDOW_MS) {
      windowStart = now;
      requests = 0;
    }
    if (requests >= maxPerMinute) {
      return json(res, 429, { error: 'rate_limited' }, {
        'Retry-After': String(Math.ceil((WINDOW_MS - (now - windowStart)) / 1000)),
        Connection: 'close'
      });
    }
    requests++;

    const contentType = req.headers['content-type']?.split(';')[0].trim().toLowerCase();
    if (!(photo ? ['image/png', 'image/jpeg'].includes(contentType) : contentType === 'application/json') ||
        (req.headers['content-encoding'] ?? 'identity').toLowerCase() !== 'identity') {
      return json(res, 415, { error: 'unsupported_media_type' }, { Connection: 'close' });
    }
    const tooLarge = () => json(res, 413, { error: 'payload_too_large' }, { Connection: 'close' });
    const limit = photo ? IMAGE_LIMIT : MAX_BODY_BYTES;
    if (Number(req.headers['content-length']) > limit) return tooLarge();
    if (photo) {
      if (activeImages >= 2) {
        return json(res, 429, { error: 'image_moderation_busy' }, { 'Retry-After': '2', Connection: 'close' });
      }
      activeImages++;
      const cancellation = new AbortController();
      let released = false;
      let running = false;
      const release = () => { if (!released) { released = true; activeImages--; } };
      const onClose = () => {
        cancellation.abort();
        if (!running) release();
      };
      res.once('close', onClose);
      readBody(req, limit, tooLarge, async bytes => {
        if (cancellation.signal.aborted) return;
        if (photoType(bytes) !== contentType) return json(res, 422, { error: 'invalid_image' });
        running = true;
        try {
          const result = await imageClassifier(bytes, contentType, cancellation.signal);
          return json(res, 200, result);
        } catch {
          return json(res, 503, { error: 'image_moderation_unavailable' });
        } finally {
          release();
        }
      });
      return;
    }
    readBody(req, limit, tooLarge, bytes => {

      let input;
      try {
        input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      } catch {
        return json(res, 400, { error: 'invalid_json' });
      }
      if (!input || typeof input !== 'object' || Array.isArray(input)
          || !Object.hasOwn(input, 'message') || Object.keys(input).length !== 1
          || typeof input.message !== 'string' || !input.message.trim()
          || Array.from(input.message).length > MAX_MESSAGE_CHARS) {
        return json(res, 422, { error: 'invalid_message' });
      }
      return json(res, 200, moderate(input.message));
    });
  });
}

function readBody(req, limit, tooLarge, onBody) {
  const chunks = [];
  let size = 0;
  let stopped = false;
  req.on('error', () => { stopped = true; chunks.length = 0; });
  req.on('data', chunk => {
    if (stopped) return;
    size += chunk.length;
    if (size > limit) {
      stopped = true;
      chunks.length = 0;
      return tooLarge();
    }
    chunks.push(chunk);
  });
  req.on('end', () => {
    if (!stopped) onBody(Buffer.concat(chunks));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? '127.0.0.1';
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválida.');
    const server = createModerationServer({
      apiKey: process.env.MODERATION_API_KEY,
      imageClassifier: openAIImageClassifier(process.env.OPENAI_API_KEY)
    });
    server.on('error', err => {
      console.error('Não foi possível iniciar a API:', err.code ?? 'unknown');
      process.exitCode = 1;
    });
    server.listen(port, host, () => console.log('GuardaChat ouvindo em %s:%d', host, port));
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => server.close());
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
