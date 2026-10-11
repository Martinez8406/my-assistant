import { DEFAULT_MODEL_ID, loadAssistantVoices, sanitizeVoiceId } from '../src/server/elevenLabs';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
  try {
    const data = await loadAssistantVoices();
    return Response.json(data);
  } catch (error) {
    console.error('ElevenLabs voices list failed', error);
    return Response.json({ error: 'Nie udało się pobrać głosów' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.ELEVENLABS_API_KEY;
    if (!apiKey) {
      return Response.json({ error: 'TTS niedostępne' }, { status: 503 });
    }

    const payload = (await request.json().catch(() => null)) as
      | { text?: unknown; voiceId?: unknown }
      | null;
    const rawText = payload?.text;
    if (!rawText || typeof rawText !== 'string' || !rawText.trim()) {
      return Response.json({ error: 'Brak tekstu do odczytania' }, { status: 400 });
    }

    const cleanText = rawText
      .replace(/\*\*/g, '')
      .replace(/\*/g, '')
      .replace(/#+/g, '')
      .replace(/`/g, '')
      .trim()
      .slice(0, 2500);

    const voiceId = sanitizeVoiceId(payload?.voiceId, sanitizeVoiceId(process.env.ELEVENLABS_VOICE_ID));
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
      return Response.json({ error: 'Nie udało się wygenerować głosu' }, { status: 502 });
    }

    const audio = await elevenRes.arrayBuffer();
    return new Response(audio, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('ElevenLabs TTS request failed', error);
    return Response.json({ error: 'Błąd generowania głosu' }, { status: 500 });
  }
}
