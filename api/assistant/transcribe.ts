import type { IncomingMessage } from 'http';
import { transcribeAudio } from '../../src/server/voiceProcess';
import { hasOpenAiKey } from '../../src/server/openaiRest';
import type { VercelRequest, VercelResponse } from '../types';

export const runtime = 'nodejs';
export const maxDuration = 60;

export const config = {
  runtime: 'nodejs',
  maxDuration: 60,
};

async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  try {
    const body = req.body;
    if (typeof body === 'string') {
      return body ? (JSON.parse(body) as Record<string, unknown>) : {};
    }
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(body)) {
      const raw = body.toString('utf8');
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    }
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
  } catch (error) {
    console.warn('Transcribe JSON body helper failed:', error);
  }

  const stream = req as unknown as IncomingMessage;
  if (typeof stream.on === 'function') {
    const raw = await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
      stream.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      stream.on('error', reject);
    });
    if (raw) {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
  }

  return {};
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      hasOpenAiKey: hasOpenAiKey(),
      vercel: Boolean(process.env.VERCEL),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    if (!hasOpenAiKey()) {
      res.status(200).json({
        useFallback: true,
        error: 'Na Vercel brakuje OPENAI_API_KEY. Dodaj klucz w Settings → Environment Variables i zrób Redeploy.',
      });
      return;
    }

    const body = await readJsonBody(req);
    const audioBase64 = body.audioBase64;
    const mimeType = body.mimeType;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Brak nagrania' });
      return;
    }

    const result = await transcribeAudio({
      audioBase64,
      mimeType: typeof mimeType === 'string' ? mimeType : undefined,
    });
    res.status(200).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Voice transcribe failed:', message);
    res.status(200).json({ useFallback: true, error: message });
  }
}
