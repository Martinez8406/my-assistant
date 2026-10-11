import type { VercelRequest, VercelResponse } from '../types';
import { processAssistantWithGpt } from '../../src/server/assistantProcess';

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
    const {
      userMessage,
      memories = [],
      tasks = [],
      reminders = [],
      conversationHistory = [],
      currentTime,
    } = req.body || {};

    if (!userMessage || typeof userMessage !== 'string') {
      res.status(400).json({ error: 'Brak wiadomości użytkownika' });
      return;
    }

    const parsedResult = await processAssistantWithGpt({
      userMessage,
      memories,
      tasks,
      reminders,
      conversationHistory,
      currentTime,
    });
    res.status(200).json(parsedResult);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error processing message with GPT:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
