// Uso no backend do chat. Nunca coloque a chave no frontend ou no app mobile.
export async function verificarAntesDePublicar(message) {
  const { MODERATION_URL, MODERATION_API_KEY } = process.env;
  if (!MODERATION_URL || !MODERATION_API_KEY) return { action: 'unavailable' };

  try {
    const url = new URL('/v1/moderate', MODERATION_URL);
    const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
      return { action: 'unavailable' };
    }
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + MODERATION_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ message }),
      signal: AbortSignal.timeout(2500),
      redirect: 'error'
    });
    if (!response.ok) return { action: 'unavailable' };

    const result = await response.json();
    if (!['allow', 'review', 'block'].includes(result?.action)) return { action: 'unavailable' };
    return result;
  } catch {
    return { action: 'unavailable' };
  }
}
