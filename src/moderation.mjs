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

const singleRules = [
  [new Set(profanity.filter(p => p.length === 1).flat()), 'profanity'],
  [new Set(review.filter(p => p.length === 1).flat()), 'sexual_content']
];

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

export function moderate(message) {
  const words = tokens(message);
  const excluded = new Set();
  for (let i = 0; i < words.length; i++) {
    for (const pattern of contexts) {
      if (matchesAt(words, pattern, i)) {
        for (let j = i; j < i + pattern.length; j++) excluded.add(j);
      }
    }
  }
  const profanityHit = scan(words, profanity) || spacedSignal(words, singleRules[0][0]);
  const explicitHit = scan(words, explicit);
  const sexualHit = explicitHit || scan(words, review, excluded)
    || spacedSignal(words, singleRules[1][0], excluded);
  const categories = [];
  if (sexualHit) categories.push('sexual_content');
  if (profanityHit) categories.push('profanity');
  return {
    action: explicitHit || profanityHit ? 'block' : sexualHit ? 'review' : 'allow',
    categories,
    rules_version: 'pt-BR-1'
  };
}
