// Não aceita URLs enviadas pelo cliente: só bytes de JPEG ou PNG.
export const IMAGE_LIMIT = 5 * 1024 * 1024;
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

export function photoType(bytes) {
  if (bytes.length >= 45 && bytes.subarray(0, 8).equals(PNG)
      && bytes.readUInt32BE(8) === 13 && bytes.toString('ascii', 12, 16) === 'IHDR') {
    const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
    if (!w || !h || w > 4096 || h > 4096) return null;
    let hasData = false;
    for (let start = 8; start + 12 <= bytes.length;) {
      const length = bytes.readUInt32BE(start);
      const type = bytes.toString('ascii', start + 4, start + 8);
      const end = start + 12 + length;
      if (end > bytes.length || ['acTL', 'fcTL', 'fdAT'].includes(type)) return null;
      if (type === 'IDAT' && length > 0) hasData = true;
      if (type === 'IEND') return length === 0 && end === bytes.length && hasData ? 'image/png' : null;
      start = end;
    }
  }
  if (bytes.length >= 12 && bytes.readUInt16BE(0) === 0xffd8
      && bytes.readUInt16BE(bytes.length - 2) === 0xffd9) {
    let sizeOK = false;
    for (let i = 2; i + 4 <= bytes.length;) {
      if (bytes[i++] !== 0xff) return null;
      while (bytes[i] === 0xff) i++;
      const marker = bytes[i++];
      if (marker === 0xda) return sizeOK ? 'image/jpeg' : null;
      if (i + 2 > bytes.length) return null;
      const len = bytes.readUInt16BE(i);
      if (len < 2 || i + len > bytes.length - 2) return null;
      if ([0xc0, 0xc1, 0xc2].includes(marker) && len >= 8) {
        const h = bytes.readUInt16BE(i + 3), w = bytes.readUInt16BE(i + 5);
        sizeOK = Boolean(w && h && w <= 4096 && h <= 4096);
      }
      i += len;
    }
  }
  return null;
}

export function openAIImageClassifier(apiKey, fetcher = globalThis.fetch) {
  if (!apiKey?.trim()) return undefined;
  return async (image, type, signal) => {
    const response = await fetcher('https://api.openai.com/v1/moderations', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + apiKey, 'content-type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      body: JSON.stringify({
        model: 'omni-moderation-latest',
        input: [{ type: 'image_url', image_url: { url: 'data:' + type + ';base64,' + image.toString('base64') } }]
      })
    });
    if (!response.ok) throw new Error('classifier_unavailable');
    const data = await response.json();
    const result = data?.results?.[0];
    if (data?.results?.length !== 1 || typeof result?.categories?.sexual !== 'boolean'
        || typeof result.flagged !== 'boolean'
        || !result.category_applied_input_types?.sexual?.includes('image')) {
      throw new Error('invalid_classifier_response');
    }
    const sexual = result.categories.sexual;
    return {
      action: sexual ? 'block' : result.flagged ? 'review' : 'allow',
      categories: sexual ? ['sexual_content'] : result.flagged ? ['other_flagged_content'] : [],
      rules_version: 'image-1'
    };
  };
}
