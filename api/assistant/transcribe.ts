import { hasOpenAiKey, openaiTranscribe } from '../_lib/openai';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
  return Response.json({
    ok: true,
    hasOpenAiKey: hasOpenAiKey(),
    vercel: Boolean(process.env.VERCEL),
  });
}

export async function POST(request: Request) {
  try {
    if (!hasOpenAiKey()) {
      return Response.json({
        useFallback: true,
        error:
          'Na Vercel brakuje OPENAI_API_KEY. Dodaj klucz w Settings → Environment Variables i zrób Redeploy.',
      });
    }

    const body = (await request.json().catch(() => null)) as
      | { audioBase64?: unknown; mimeType?: unknown }
      | null;
    const audioBase64 = body?.audioBase64;
    const mimeType = body?.mimeType;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      return Response.json({ error: 'Brak nagrania' }, { status: 400 });
    }

    const transcript = (await openaiTranscribe({
      audioBase64,
      mimeType: typeof mimeType === 'string' ? mimeType : undefined,
    }))
      .replace(/^["'«»]+|["'«»]+$/g, '')
      .trim();

    return Response.json({ transcript });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Voice transcribe failed:', message);
    return Response.json({ useFallback: true, error: message });
  }
}
