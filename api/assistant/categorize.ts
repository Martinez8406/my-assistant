import type { VercelRequest, VercelResponse } from '../types';
import { categorizeTranscript } from '../../src/server/voiceProcess';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const config = {
  runtime: 'nodejs',
  maxDuration: 60,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const transcript = req.body?.transcript;
    if (!transcript || typeof transcript !== 'string') {
      res.status(400).json({ error: 'Brak transkrypcji' });
      return;
    }

    const result = await categorizeTranscript({
      transcript,
      memories: req.body?.memories || [],
      tasks: req.body?.tasks || [],
      reminders: req.body?.reminders || [],
      conversationHistory: req.body?.conversationHistory || [],
      currentTime: req.body?.currentTime,
    });
    res.status(200).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Voice categorize failed:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
