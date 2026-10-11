import { categorizeTranscript } from '../../src/server/voiceProcess';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const transcript = body?.transcript;
    if (!transcript || typeof transcript !== 'string') {
      return Response.json({ error: 'Brak transkrypcji' }, { status: 400 });
    }

    const result = await categorizeTranscript({
      transcript,
      memories: (body?.memories as never) || [],
      tasks: (body?.tasks as never) || [],
      reminders: (body?.reminders as never) || [],
      conversationHistory: (body?.conversationHistory as never) || [],
      currentTime: typeof body?.currentTime === 'string' ? body.currentTime : undefined,
    });
    return Response.json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Voice categorize failed:', message);
    return Response.json({ useFallback: true, error: message });
  }
}
