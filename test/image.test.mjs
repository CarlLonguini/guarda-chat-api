import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createModerationServer } from '../src/server.mjs';
import { openAIImageClassifier, photoType, IMAGE_LIMIT } from '../src/image-moderation.mjs';

const KEY = 'fake_test_key_only_0123456789ABCDE';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf1sAAAAASUVORK5CYII=', 'base64');
const jpeg = Buffer.from('ffd8ffc0000b080001000101011100ffda0008010100003f00ffd9', 'hex');
const signal = new AbortController().signal;
async function setup(t, imageClassifier) {
  const server = createModerationServer({ apiKey: KEY, imageClassifier });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return (body = PNG, type = 'image/png', key = KEY) =>
    fetch('http://127.0.0.1:' + server.address().port + '/v1/moderate-image', {
      method: 'POST', body, headers: { authorization: 'Bearer ' + key, 'content-type': type }
    });
}
function providerFixture(t, { sexual = false, flagged = false, types = ['image'] } = {}) {
  return openAIImageClassifier('fake_provider_key', async (url, request) => {
    assert.equal(url, 'https://api.openai.com/v1/moderations');
    assert.equal(request.redirect, 'error');
    assert.equal(request.headers.authorization, 'Bearer fake_provider_key');
    const json = JSON.parse(request.body);
    assert.equal(json.model, 'omni-moderation-latest');
    assert.deepEqual(json.input, [{
      type: 'image_url', image_url: { url: 'data:image/png;base64,' + PNG.toString('base64') }
    }]);
    return Response.json({ results: [{
      categories: { sexual }, flagged, category_applied_input_types: { sexual: types }
    }] });
  });
}

test('reconhece PNG e estrutura JPEG, sem confiar no cabeçalho HTTP', () => {
  assert.equal(photoType(PNG), 'image/png');
  assert.equal(photoType(jpeg), 'image/jpeg');
  assert.equal(photoType(PNG.subarray(0, 38)), null);
  const large = Buffer.from(PNG); large.writeUInt32BE(4097, 16);
  assert.equal(photoType(large), null);
  const animatedChunk = Buffer.from('000000086163544c000000010000000000000000','hex');
  assert.equal(photoType(Buffer.concat([PNG.subarray(0, 33), animatedChunk, PNG.subarray(33)])), null);
});
for (const [action, flags, categories] of [
  ['allow', {}, []],
  ['block', { sexual: true, flagged: true }, ['sexual_content']],
  ['review', { flagged: true }, ['other_flagged_content']]
]) {
  test('foto: ' + action, async t => {
    const request = await setup(t, providerFixture(t, flags));
    const response = await request();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { action, categories, rules_version: 'image-1' });
  });
}
test('sem configuração: 503, nunca libera', async t => {
  const request = await setup(t);
  assert.equal((await request()).status, 503);
});
test('rejeita formatos, imagens e tamanhos indevidos sem chamar o provedor', async t => {
  let called = false;
  const request = await setup(t, () => { called = true; });
  assert.equal((await request(PNG, 'image/png', 'chave_incorreta')).status, 401);
  assert.equal((await request('https://example.com/test.png', 'application/json')).status, 415);
  assert.equal((await request(PNG, 'image/jpeg')).status, 422);
  assert.equal((await request(Buffer.alloc(IMAGE_LIMIT + 1))).status, 413);
  assert.equal(called, false);
});
test('modelo sem categoria sexual para imagem não libera', async t => {
  const request = await setup(t, providerFixture(t, { types: ['text'] }));
  assert.equal((await request()).status, 503);
});
test('falha de rede/provedor não libera', async t => {
  const request = await setup(t, openAIImageClassifier('fake_provider_key', async () => Response.json({}, { status: 429 })));
  assert.equal((await request()).status, 503);
});
test('chamada cancelada não devolve uma decisão falsa', async () => {
  const classifier = openAIImageClassifier('fake_provider_key', async (_url, options) => {
    options.signal.throwIfAborted();
  });
  const aborted = AbortSignal.abort();
  await assert.rejects(classifier(PNG, 'image/png', aborted), { name: 'AbortError' });
});
