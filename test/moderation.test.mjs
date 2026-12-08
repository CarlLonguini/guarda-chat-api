import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moderate } from '../src/moderation.mjs';

const cases = [
  ['Bom dia, pessoal!', 'allow', []],
  ['A disputa entre deputados foi ontem.', 'allow', []],
  ['Gosto de computação e cultura.', 'allow', []],
  ['Falamos sobre sexo biológico na aula.', 'allow', []],
  ['Vamos jogar uma pelada depois?', 'allow', []],
  ['A aula explicou o que é nudez artística.', 'review', ['sexual_content']],
  ['O assunto é pornografia.', 'review', ['sexual_content']],
  ['Vou falar sobre sexo.', 'review', ['sexual_content']],
  ['Manda nudes.', 'block', ['sexual_content']],
  ['Manda foto peláda!', 'block', ['sexual_content']],
  ['Isso é uma merda.', 'block', ['profanity']],
  ['Que m3rd4.', 'block', ['profanity']],
  ['Que m.e.r.d.a.', 'block', ['profanity']],
  ['Que m\u200berda.', 'block', ['profanity']],
  ['Que mеrda.', 'block', ['profanity']], // e cirílico
  ['Foda-se.', 'block', ['profanity']],
  ['Sexo biológico foi o tema. Agora manda nudes.', 'block', ['sexual_content']],
  ['Manda nudes, porra.', 'block', ['sexual_content', 'profanity']],
  ['Disputa! MERDA!', 'block', ['profanity']]
];

for (const [index, [message, action, categories]] of cases.entries()) {
  test('classificação ' + (index + 1), () => {
    assert.deepEqual(moderate(message), { action, categories, rules_version: 'pt-BR-2' });
  });
}
