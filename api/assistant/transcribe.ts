import type { VercelRequest, VercelResponse } from '../types';
import { transcribeAudio } from '../../src/server/voiceProcess';

export const config = {
  maxDuration: 60,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    let body: { audioBase64?: unknown; mimeType?: unknown } = {};
    if (req.body && typeof req.body === 'object') {
      body = req.body;
    } else if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body);
      } catch {
        body = {};
      }
    }
    const audioBase64 = body?.audioBase64;
    const mimeType = body?.mimeType;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Brak nagrania' });
      return;
    }

    const result = await transcribeAudio({ audioBase64, mimeType });
    res.status(200).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Voice transcribe failed:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
