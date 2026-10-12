import type { VercelRequest, VercelResponse } from '../types';

async function requireUser(req: VercelRequest) {
  const raw = req.headers?.authorization || req.headers?.Authorization || '';
  const header = Array.isArray(raw) ? raw[0] : String(raw || '');
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const url = (process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/(rest|auth)\/v1$/i, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !anonKey || !token) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: anonKey },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string };
    return data.id ? data : null;
  } catch {
    return null;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY?.trim()),
      vercel: Boolean(process.env.VERCEL),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (!(await requireUser(req))) {
    res.status(401).json({ error: 'Wymagane logowanie' });
    return;
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    res.status(200).json({
      useFallback: true,
      error:
        'Na Vercel brakuje OPENAI_API_KEY. Dodaj klucz w Settings → Environment Variables i zrób Redeploy.',
    });
    return;
  }

  try {
    const body =
      req.body && typeof req.body === 'object'
        ? req.body
        : typeof req.body === 'string'
          ? JSON.parse(req.body)
          : {};
    const audioBase64 = body?.audioBase64;
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType : 'audio/webm';
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Brak nagrania' });
      return;
    }

    const binary = atob(audioBase64);
    const audio = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) audio[i] = binary.charCodeAt(i);
    if (audio.length < 200) {
      res.status(200).json({ useFallback: true, error: 'Nagranie jest puste albo za krótkie' });
      return;
    }

    const filename = mimeType.includes('mp4') || mimeType.includes('m4a')
      ? 'audio.m4a'
      : mimeType.includes('wav')
        ? 'audio.wav'
        : 'audio.webm';
    const models = ['gpt-4o-mini-transcribe', 'whisper-1'];
    let lastError = 'OpenAI transcribe failed';

    for (const model of models) {
      const form = new FormData();
      form.append('model', model);
      form.append('language', 'pl');
      form.append('response_format', 'json');
      form.append('file', new Blob([audio], { type: mimeType.split(';')[0] || 'audio/webm' }), filename);

      const openaiRes = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
      });
      const json = (await openaiRes.json()) as { text?: string; error?: { message?: string } };
      if (openaiRes.ok) {
        res.status(200).json({
          transcript: String(json.text || '')
            .replace(/^["'«»]+|["'«»]+$/g, '')
            .trim(),
        });
        return;
      }
      lastError = json.error?.message || `OpenAI transcribe ${openaiRes.status}`;
    }

    res.status(200).json({ useFallback: true, error: lastError });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Voice transcribe failed:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
