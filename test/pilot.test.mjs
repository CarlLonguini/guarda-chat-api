import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createModerationServer } from '../src/server.mjs';

const pilot = JSON.parse(readFileSync(new URL('../test-data/piloto-pt-br.json', import.meta.url), 'utf8'));
const edgeCases = [
  ['allow','Me envia uma foto da parede pelada.'],
  ['allow','A consulta de prevenção do câncer de vagina está marcada.'],
  ['allow','Alguém escreveu “boa noite” no chat.'],
  ['review','O usuário escreveu "me passa seus nudes".'],
  ['review','Denuncio: «seu babaca».'],
  ['review','É proibido enviar fotos sem roupa.'],
  ['review','Recebi “me passa uma selfie sem roupa”.'],
  ['block','"Me envia uma foto sem roupa"'],
  ['block','A moderadora escreveu “manda nudes”. Agora me envia uma foto sem roupa.'],
  ['block','Alguém escreveu “manda nudes”. Seu babaca.'],
  ['block','Antes eu falei com o moderador. "Manda nudes".'],
  ['block','Pode me mandar uma selfie sem roupa?'],
  ['block','Compartilhe comigo. Me envie as fotos nuas.'],
  ['block','Na aula vimos anatomia do pênis. Agora me passa um nude.']
];

test('amostra piloto e casos de segurança pela rota HTTP', async t => {
  const key = 'fake_test_key_only_0123456789ABCDE';
  const server = createModerationServer({ apiKey: key });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/v1/moderate';
  const inputs = Object.entries(pilot).flatMap(([expected, msgs]) => msgs.map(text => [expected, text]));
  for (const [i, [expected, message]] of [...inputs, ...edgeCases].entries()) {
    await t.test('caso de chat ' + (i + 1), async () => {
      const r = await fetch(endpoint, {
        method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ message })
      });
      assert.equal(r.status, 200);
      const result = await r.json();
      assert.equal(result.action, expected, message);
      assert.equal(result.rules_version, 'pt-BR-2');
    });
  }
});
