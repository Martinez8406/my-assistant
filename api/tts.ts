import type { VercelRequest, VercelResponse } from './types';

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
  if (!(await requireUser(req))) {
    res.status(401).json({ error: 'Wymagane logowanie' });
    return;
  }

  if (req.method === 'GET') {
    res.status(200).json({
      voices: [
        { voiceId: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', category: 'default', gender: 'female' },
        { voiceId: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli', category: 'default', gender: 'female' },
        { voiceId: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi', category: 'default', gender: 'female' },
        { voiceId: 'piTKgcLEGmPE4e6mEKli', name: 'Nicole', category: 'default', gender: 'female' },
        { voiceId: 'pNInz6obpgDQGcFmaJgB', name: 'Adam', category: 'default', gender: 'male' },
        { voiceId: 'ErXwobaYiN019PkySvjV', name: 'Antoni', category: 'default', gender: 'male' },
        { voiceId: 'TxGEqnHWrfWFTfGW9XjX', name: 'Josh', category: 'default', gender: 'male' },
        { voiceId: 'VR6AewLTigWG4xSOukaG', name: 'Arnold', category: 'default', gender: 'male' },
      ],
      defaultVoiceId: '21m00Tcm4TlvDq8ikWAM',
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({ error: 'TTS niedostępne' });
      return;
    }

    const rawText = req.body?.text;
    if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
      res.status(400).json({ error: 'Brak tekstu do odczytania' });
      return;
    }

    const cleanText = rawText
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/#+/g, '')
      .replace(/`/g, '')
      .trim()
      .slice(0, 2500);

    const allowed = new Set([
      '21m00Tcm4TlvDq8ikWAM',
      'MF3mGyEYCl7XYWbV9V6O',
      'AZnzlk1XvdvUeBnXmlld',
      'piTKgcLEGmPE4e6mEKli',
      'pNInz6obpgDQGcFmaJgB',
      'ErXwobaYiN019PkySvjV',
      'TxGEqnHWrfWFTfGW9XjX',
      'VR6AewLTigWG4xSOukaG',
    ]);
    const requested = String(req.body?.voiceId || process.env.ELEVENLABS_VOICE_ID || '');
    const voiceId = allowed.has(requested) ? requested : '21m00Tcm4TlvDq8ikWAM';
    const modelId = process.env.ELEVENLABS_MODEL_ID || 'eleven_v4';

    const elevenRes = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`,
      {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: modelId,
          language_code: 'pl',
        }),
      }
    );

    if (!elevenRes.ok) {
      console.error('ElevenLabs TTS failed with status:', elevenRes.status);
      res.status(502).json({ error: 'Nie udało się wygenerować głosu' });
      return;
    }

    const audio = Buffer.from(await elevenRes.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(audio);
  } catch (error) {
    console.error('ElevenLabs TTS request failed', error);
    res.status(500).json({ error: 'Błąd generowania głosu' });
  }
}
