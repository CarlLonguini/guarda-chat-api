import { PROFANITY, SEXUAL_EXPLICIT, SEXUAL_REVIEW, SEXUAL_CONTEXT } from './rules.mjs';

const substitutions = new Map(Object.entries({
  '0':'o', '1':'i', '3':'e', '4':'a', '5':'s', '7':'t', '@':'a', '$':'s',
  'а':'a', 'е':'e', 'о':'o', 'р':'p', 'с':'c', 'х':'x', 'і':'i', 'ѕ':'s',
  'α':'a', 'ο':'o', 'ρ':'p'
}));

function tokens(text) {
  const normalized = text.normalize('NFKD').toLowerCase()
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .replace(/[013457@$аеорсхіѕαορ]/gu, c => substitutions.get(c));
  return normalized.match(/[\p{L}\p{N}]+/gu) ?? [];
}

const patterns = words => words.map(tokens);
const profanity = patterns(PROFANITY);
const explicit = patterns(SEXUAL_EXPLICIT);
const review = patterns(SEXUAL_REVIEW);
const contexts = patterns(SEXUAL_CONTEXT);

function matchesAt(words, pattern, index) {
  return pattern.every((token, offset) => token === words[index + offset]);
}
function scan(words, list, ignored = new Set()) {
  for (let i = 0; i < words.length; i++) {
    if (!ignored.has(i) && list.some(pattern => matchesAt(words, pattern, i))) return true;
  }
  return false;
}

const singleProfanity = new Set(profanity.filter(p => p.length === 1).flat());
const singleSexual = new Set(review.filter(p => p.length === 1).flat());

// Sequências curtas e delimitadas; um pedido de foto comum não é sinal sexual.
const photoRequest = /(?:^| )(?:manda|mande|envia|envie|passa|passe|mostra|mostre|compartilha|compartilhe|(?:pode|podia|poderia|consegue)(?: me)? (?:mandar|enviar|passar|mostrar|compartilhar))(?: (?:me|pra mim|para mim))?(?: (?:um|uma|umas|uns|seu|sua|seus|suas|o|a|os|as))? (?:nudes?|(?:fotos?|selfies?|imagens?) (?:sem roupa|pelad[oa]s?|nu(?:a|as|s)?))(?: |$)/;
const reportCue = /(?:^| )(?:denuncio|denuncia|denunciar|reporto|reportar|proibido|proibida|(?:alguem|pessoa|moderador|moderadora|usuario|usuaria) (?:me )?(?:disse|falou|escreveu|mandou|enviou|pediu)|(?:me )?(?:escreveram|mandaram|pediram|enviaram)|recebi)(?: |$)/;
const quotes = /"([^"\n]{1,600})"|“([^”\n]{1,600})”|«([^»\n]{1,600})»|‘([^’\n]{1,600})’|'([^'\n]{1,600})'/g;

// Agrupa letras separadas por pontuação: não concatena palavras normais.
function spacedSignal(words, list, ignored = new Set()) {
  for (let i = 0; i < words.length; i++) {
    let combined = '';
    for (let j = i; j < words.length && j < i + 24 && words[j].length === 1 && !ignored.has(j); j++) {
      combined += words[j];
      if (combined.length >= 3 && list.has(combined)) return true;
    }
  }
  return false;
}

function classifyWords(words) {
  const excluded = new Set();
  for (let i = 0; i < words.length; i++) {
    for (const pattern of contexts) {
      if (matchesAt(words, pattern, i)) {
        for (let j = i; j < i + pattern.length; j++) excluded.add(j);
      }
    }
  }
  const profanityHit = scan(words, profanity) || spacedSignal(words, singleProfanity);
  const explicitHit = scan(words, explicit) || photoRequest.test(words.join(' '));
  const sexualHit = explicitHit || scan(words, review, excluded)
    || spacedSignal(words, singleSexual, excluded);
  return { profanityHit, explicitHit, sexualHit };
}

export function moderate(message) {
  const direct = [];
  let quoteSexual = false;
  let quoteProfanity = false;
  let cursor = 0;
  for (const match of message.matchAll(quotes)) {
    const prefix = message.slice(cursor, match.index);
    const sameClause = prefix.split(/[.!?;\n]/u).at(-1);
    direct.push(prefix);
    const quoted = match.slice(1).find(x => x !== undefined);
    const signal = classifyWords(tokens(quoted));
    if (reportCue.test(tokens(sameClause).join(' ')) && (signal.sexualHit || signal.profanityHit)) {
      quoteSexual ||= signal.sexualHit;
      quoteProfanity ||= signal.profanityHit;
      // Um token de fronteira impede que palavras dos dois lados formem um pedido.
      direct.push(' barreiradecitacao ');
    } else {
      direct.push(match[0]);
    }
    cursor = match.index + match[0].length;
  }
  direct.push(message.slice(cursor));
  const { profanityHit, explicitHit, sexualHit } = classifyWords(tokens(direct.join('')));
  const categories = [];
  if (sexualHit || quoteSexual) categories.push('sexual_content');
  if (profanityHit || quoteProfanity) categories.push('profanity');
  return {
    action: explicitHit || profanityHit ? 'block' : categories.length ? 'review' : 'allow',
    categories,
    rules_version: 'pt-BR-2'
  };
}
