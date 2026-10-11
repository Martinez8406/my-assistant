import { DEFAULT_MODEL_ID, loadAssistantVoices, sanitizeVoiceId } from '../src/server/elevenLabs';
import type { VercelRequest, VercelResponse } from './types';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const config = {
  runtime: 'nodejs',
  maxDuration: 60,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    try {
      const data = await loadAssistantVoices();
      res.status(200).json(data);
    } catch (error) {
      console.error('ElevenLabs voices list failed', error);
      res.status(500).json({ error: 'Nie udało się pobrać głosów' });
    }
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const apiKey = process.env.ELEVENLABS_API_KEY;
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

    const voiceId = sanitizeVoiceId(req.body?.voiceId, sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID));
    const modelId = process.env.ELEVENLABS_MODEL_ID || DEFAULT_MODEL_ID;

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
