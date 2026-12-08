import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createModerationServer } from '../src/server.mjs';

const KEY = 'fake_test_key_only_0123456789ABCDE';
async function setup(t, extra = {}) {
  const server = createModerationServer({ apiKey: KEY, ...extra });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = (body, headers = {}) => fetch(base + '/v1/moderate', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json', ...headers },
    body
  });
  return { base, post };
}

test('não inicia sem chave válida', () => {
  assert.throws(() => createModerationServer(), /MODERATION_API_KEY/);
});
test('health e rotas', async t => {
  const { base } = await setup(t);
  assert.deepEqual(await (await fetch(base + '/healthz')).json(), { status: 'ok' });
  assert.equal((await fetch(base + '/inexistente')).status, 404);
  assert.equal((await fetch(base + '/v1/moderate')).status, 405);
});
test('retorna decisão sem devolver texto', async t => {
  const { post } = await setup(t);
  const response = await post(JSON.stringify({ message: 'Manda nudes.' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    action: 'block', categories: ['sexual_content'], rules_version: 'pt-BR-1'
  });
});
test('rejeita chave incorreta e tipo de conteúdo errado', async t => {
  const { post, base } = await setup(t);
  assert.equal((await post('{}', { authorization: 'Bearer errado' })).status, 401);
  assert.equal((await fetch(base + '/v1/moderate', { method: 'POST' })).status, 401);
  assert.equal((await post('{}', { 'content-type': 'text/plain' })).status, 415);
});
test('rejeita JSON, UTF-8 e campos inválidos', async t => {
  const { post } = await setup(t);
  assert.equal((await post('{')).status, 400);
  assert.equal((await post(Buffer.from([255]))).status, 400);
  for (const data of [null, [], { message: '  ' }, { message: 123 },
    { message: 'x'.repeat(2001) }, { message: 'oi', userId: 123 }]) {
    assert.equal((await post(JSON.stringify(data))).status, 422);
  }
});
test('limita tamanho, inclusive sem Content-Length', async t => {
  const { post, base } = await setup(t);
  assert.equal((await post('x'.repeat(17_000))).status, 413);
  const status = await new Promise((resolve, reject) => {
    const req = http.request(base + '/v1/moderate', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + KEY, 'content-type': 'application/json',
        'transfer-encoding': 'chunked' }
    }, res => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.end('x'.repeat(17_000));
  });
  assert.equal(status, 413);
});
test('limita requisições autenticadas', async t => {
  const { post } = await setup(t, { maxPerMinute: 1 });
  assert.equal((await post('{"message":"Oi"}')).status, 200);
  const response = await post('{"message":"Oi"}');
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get('retry-after')) >= 1);
});
