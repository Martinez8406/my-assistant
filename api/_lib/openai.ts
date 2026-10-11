const CHAT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const TRANSCRIBE_MODELS = [
  process.env.OPENAI_TRANSCRIBE_MODEL || 'gpt-4o-mini-transcribe',
  'whisper-1',
].filter((model, index, all) => all.indexOf(model) === index);

function getApiKey(): string {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) throw new Error('Brak OPENAI_API_KEY');
  return key;
}

export function hasOpenAiKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function textBytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

function detectAudioMime(audio: Uint8Array, fallback?: string): string {
  const raw = String(fallback || '')
    .toLowerCase()
    .split(';')[0]
    .trim();
  if (audio.length >= 12) {
    const head = String.fromCharCode(...audio.slice(0, 4));
    const wave = String.fromCharCode(...audio.slice(8, 12));
    const ftyp = String.fromCharCode(...audio.slice(4, 8));
    if (head === 'RIFF' && wave === 'WAVE') return 'audio/wav';
    if (head === 'OggS') return 'audio/ogg';
    if (head === 'fLaC') return 'audio/flac';
    if (head === 'ID3') return 'audio/mpeg';
    if (ftyp === 'ftyp') return 'audio/mp4';
    if (audio[0] === 0x1a && audio[1] === 0x45 && audio[2] === 0xdf && audio[3] === 0xa3) {
      return 'audio/webm';
    }
  }
  if (raw.includes('wav')) return 'audio/wav';
  if (raw.includes('mpeg') || raw.includes('mp3')) return 'audio/mpeg';
  if (raw.includes('mp4') || raw.includes('m4a')) return 'audio/mp4';
  if (raw.includes('ogg')) return 'audio/ogg';
  if (raw.includes('webm')) return 'audio/webm';
  return 'audio/webm';
}

function mimeToFilename(mimeType: string): string {
  if (mimeType.includes('wav')) return 'audio.wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'audio.mp3';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'audio.m4a';
  if (mimeType.includes('ogg')) return 'audio.ogg';
  return 'audio.webm';
}

async function openaiPostJson(
  path: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const apiKey = getApiKey();
  const res = await fetch(`https://api.openai.com${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok) {
    const err = json.error as { message?: string } | undefined;
    throw new Error(err?.message || `OpenAI ${res.status}`);
  }
  return json;
}

export async function openaiTranscribe(input: {
  audioBase64: string;
  mimeType?: string;
}): Promise<string> {
  const apiKey = getApiKey();
  const audio = decodeBase64(input.audioBase64);
  const mimeType = detectAudioMime(audio, input.mimeType);
  const filename = mimeToFilename(mimeType);
  if (audio.length < 200) {
    throw new Error('Nagranie jest puste albo za krótkie');
  }

  let lastError: Error | null = null;
  for (const model of TRANSCRIBE_MODELS) {
    const boundary = `----assistant${Date.now().toString(16)}`;
    const prefix = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="model"`,
      '',
      model,
      `--${boundary}`,
      `Content-Disposition: form-data; name="language"`,
      '',
      'pl',
      `--${boundary}`,
      `Content-Disposition: form-data; name="response_format"`,
      '',
      'json',
      `--${boundary}`,
      `Content-Disposition: form-data; name="file"; filename="${filename}"`,
      `Content-Type: ${mimeType}`,
      '',
      '',
    ].join('\r\n');
    const body = concatBytes([
      textBytes(prefix),
      audio,
      textBytes(`\r\n--${boundary}--\r\n`),
    ]);

    try {
      const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
      });
      const json = (await res.json()) as { text?: string; error?: { message?: string } };
      if (!res.ok) {
        throw new Error(json.error?.message || `OpenAI transcribe ${res.status}`);
      }
      return String(json.text || '').trim();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      console.warn(`OpenAI transcribe model ${model} failed: ${lastError.message}`);
    }
  }

  throw lastError || new Error('OpenAI transcribe failed');
}

export async function openaiChatJson(input: {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<Record<string, unknown>> {
  const data = await openaiPostJson('/v1/chat/completions', {
    model: CHAT_MODEL,
    temperature: 0.2,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: input.system }, ...input.messages],
  });
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  const raw = String(choices?.[0]?.message?.content || '{}')
    .replace(/^```json\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return { intent: 'GENERAL_CHAT', reply: raw };
  }
}
