import http from 'node:http';
import https from 'node:https';
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const DEFAULT_AI_MODEL = 'deepseek-flash';
const AI_MODELS = new Set(['deepseek-flash', 'deepseek-v4-pro']);
const AI_BODY_LIMIT = 64 * 1024;
const AI_UPSTREAM_TIMEOUT_MS = 30000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2'
};

const GALLERY_EXTENSION = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i;

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(body);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function listGalleryImages() {
  const galleryDir = join(root, 'images', 'gallery');
  try {
    return readdirSync(galleryDir)
      .filter((name) => GALLERY_EXTENSION.test(name))
      .sort((a, b) => a.localeCompare(b, 'zh-Hant'));
  } catch (error) {
    return [];
  }
}

function readBody(req, limit) {
  return new Promise((resolveBody, rejectBody) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        const error = new Error('Request body too large');
        error.code = 'BODY_TOO_LARGE';
        rejectBody(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')));
    req.on('error', rejectBody);
  });
}

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validateAiPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!Array.isArray(raw.messages) || raw.messages.length < 1 || raw.messages.length > 6) return null;
  let total = 0;
  const messages = [];
  for (const message of raw.messages) {
    if (!message || typeof message !== 'object') return null;
    const role = cleanText(message.role);
    if (!['system', 'user', 'assistant'].includes(role)) return null;
    const content = typeof message.content === 'string' ? message.content : '';
    if (!content || content.length > 6000) return null;
    total += content.length;
    messages.push({ role, content });
  }
  if (total > 12000) return null;
  const requestedModel = cleanText(raw.model);
  const envModel = cleanText(process.env.DEEPSEEK_MODEL);
  const model = AI_MODELS.has(envModel)
    ? envModel
    : AI_MODELS.has(requestedModel)
      ? requestedModel
      : DEFAULT_AI_MODEL;
  return { messages, model };
}

async function handleAiContinue(req, res) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: '只接受 POST 請求' } });
    return;
  }

  const authorization = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const headerKey = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  const apiKey = headerKey || cleanText(process.env.DEEPSEEK_API_KEY) || cleanText(process.env.DEEPSEEK_KEY);
  if (!apiKey) {
    sendJson(res, 503, {
      error: { code: 'NO_API_KEY', message: '尚未設定 DeepSeek API Key' }
    });
    return;
  }

  let bodyText;
  try {
    bodyText = await readBody(req, AI_BODY_LIMIT);
  } catch (error) {
    sendJson(res, error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
      error: { code: 'BAD_REQUEST', message: '無法讀取請求內容' }
    });
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch (error) {
    sendJson(res, 400, { error: { code: 'BAD_REQUEST', message: '請求內容不是有效 JSON' } });
    return;
  }
  const payloadInput = validateAiPayload(parsed);
  if (!payloadInput) {
    sendJson(res, 400, { error: { code: 'BAD_REQUEST', message: 'AI 請求參數不正確' } });
    return;
  }

  let target;
  try {
    const upstreamUrl =
      cleanText(process.env.DEEPSEEK_API_URL) || 'https://api.deepseek.com/chat/completions';
    target = new URL(upstreamUrl);
  } catch (error) {
    sendJson(res, 500, { error: { code: 'AI_CONFIG', message: 'DEEPSEEK_API_URL 格式不正確' } });
    return;
  }

  const payload = JSON.stringify({
    model: payloadInput.model,
    messages: payloadInput.messages,
    temperature: 0.85,
    max_tokens: 600,
    response_format: { type: 'json_object' },
    thinking: { type: 'disabled' },
    stream: false
  });

  const transport = target.protocol === 'http:' ? http : https;
  const upstream = transport.request(
    {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`
      }
    },
    (upstreamRes) => {
      if (!res.headersSent) {
        res.writeHead(upstreamRes.statusCode || 502, {
          'Content-Type': upstreamRes.headers['content-type'] || 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff'
        });
      }
      upstreamRes.pipe(res);
      upstreamRes.on('error', () => res.destroy());
    }
  );

  upstream.setTimeout(AI_UPSTREAM_TIMEOUT_MS, () => {
    const error = new Error('DeepSeek request timed out');
    error.code = 'UPSTREAM_TIMEOUT';
    upstream.destroy(error);
  });
  upstream.on('error', (error) => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if (error && error.code === 'UPSTREAM_TIMEOUT') {
      sendJson(res, 504, { error: { code: 'AI_TIMEOUT', message: 'DeepSeek 回應超時' } });
    } else {
      sendJson(res, 502, { error: { code: 'AI_NETWORK', message: '連不到 DeepSeek API' } });
    }
  });
  upstream.end(payload);
}

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (error) {
    send(res, 400, 'Bad Request');
    return;
  }

  if (pathname === '/api/ai/continue') {
    handleAiContinue(req, res).catch(() => {
      if (!res.headersSent) sendJson(res, 500, { error: { code: 'AI_SERVER', message: '伺服器內部錯誤' } });
      else res.destroy();
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }

  if (pathname === '/api/gallery') {
    sendJson(res, 200, { images: listGalleryImages() });
    return;
  }

  if (pathname === '/') pathname = '/index.html';
  const relativePath = normalize(pathname).replace(/^([/\\])+/, '');
  let filePath;
  try {
    filePath = resolve(join(root, relativePath));
  } catch (error) {
    send(res, 400, 'Bad Request');
    return;
  }

  if (filePath !== root && !filePath.startsWith(root + sep)) {
    send(res, 403, 'Forbidden');
    return;
  }

  let stat;
  try {
    stat = statSync(filePath);
  } catch (error) {
    send(res, 404, 'Not Found');
    return;
  }
  if (!stat.isFile()) {
    send(res, 404, 'Not Found');
    return;
  }

  const headers = {
    'Content-Type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'Content-Length': stat.size,
    // The service worker script itself must never be served from a browser
    // HTTP cache, otherwise a stale worker can keep the old app alive.
    'Cache-Control': extname(filePath).toLowerCase() === '.js' && relativePath === 'sw.js' ? 'no-store' : 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
});

server.listen(port, host, () => {
  console.log(`任務清單已啟動：http://${host}:${port}`);
  const hasKey = Boolean(cleanText(process.env.DEEPSEEK_API_KEY) || cleanText(process.env.DEEPSEEK_KEY));
  console.log(
    hasKey
      ? 'AI 續寫：已讀取 DEEPSEEK_API_KEY 環境變數（也可在設定頁填入 Key）'
      : 'AI 續寫：未設定環境變數；可在「公會設定 → AI 續寫」填入 DeepSeek API Key'
  );
});
