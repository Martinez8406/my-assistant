import { processAssistantWithGpt } from '../../src/server/assistantProcess';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const userMessage = body?.userMessage;
    if (!userMessage || typeof userMessage !== 'string') {
      return Response.json({ error: 'Brak wiadomości użytkownika' }, { status: 400 });
    }

    const parsedResult = await processAssistantWithGpt({
      userMessage,
      memories: Array.isArray(body?.memories) ? body.memories : [],
      tasks: Array.isArray(body?.tasks) ? body.tasks : [],
      reminders: Array.isArray(body?.reminders) ? body.reminders : [],
      conversationHistory: Array.isArray(body?.conversationHistory)
        ? (body.conversationHistory as Array<{ sender: string; text: string }>)
        : [],
      currentTime: typeof body?.currentTime === 'string' ? body.currentTime : undefined,
    });
    return Response.json(parsedResult);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Error processing message with GPT:', message);
    return Response.json({ useFallback: true, error: message });
  }
}
