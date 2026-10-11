import https from 'https';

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

function mimeToFilename(mimeType: string): string {
  if (mimeType.includes('wav')) return 'audio.wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'audio.mp3';
  if (mimeType.includes('mp4') || mimeType.includes('m4a')) return 'audio.m4a';
  if (mimeType.includes('ogg')) return 'audio.ogg';
  return 'audio.webm';
}

function openaiHttps(options: {
  path: string;
  headers: Record<string, string>;
  body: Buffer;
}): Promise<{ status: number; json: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      {
        hostname: 'api.openai.com',
        path: options.path,
        method: 'POST',
        headers: options.headers,
        rejectUnauthorized: false,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          try {
            const json = JSON.parse(raw || '{}') as Record<string, unknown>;
            resolve({ status: res.statusCode || 500, json });
          } catch {
            reject(new Error(`OpenAI invalid JSON (${res.statusCode}): ${raw.slice(0, 240)}`));
          }
        });
      }
    );
    req.on('error', reject);
    req.write(options.body);
    req.end();
  });
}

async function openaiPostJson(
  path: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const apiKey = getApiKey();
  const body = Buffer.from(JSON.stringify(payload), 'utf8');

  if (process.env.VERCEL) {
    const res = await fetch(`https://api.openai.com${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: body.toString('utf8'),
    });
    const json = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      const err = json.error as { message?: string } | undefined;
      throw new Error(err?.message || `OpenAI ${res.status}`);
    }
    return json;
  }

  const { status, json } = await openaiHttps({
    path,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'Content-Length': String(body.length),
    },
    body,
  });
  if (status >= 400) {
    const err = json.error as { message?: string } | undefined;
    throw new Error(err?.message || `OpenAI ${status}`);
  }
  return json;
}

export async function openaiTranscribe(input: {
  audioBase64: string;
  mimeType?: string;
}): Promise<string> {
  const apiKey = getApiKey();
  const mimeType =
    input.mimeType && input.mimeType.startsWith('audio/') ? input.mimeType : 'audio/wav';
  const filename = mimeToFilename(mimeType);
  const audio = Buffer.from(input.audioBase64, 'base64');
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
    const suffix = `\r\n--${boundary}--\r\n`;
    const body = Buffer.concat([Buffer.from(prefix, 'utf8'), audio, Buffer.from(suffix, 'utf8')]);

    try {
      if (process.env.VERCEL) {
        const form = new FormData();
        form.append('model', model);
        form.append('language', 'pl');
        form.append('response_format', 'json');
        form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType }), filename);
        const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}` },
          body: form,
        });
        const json = (await res.json()) as { text?: string; error?: { message?: string } };
        if (!res.ok) {
          throw new Error(json.error?.message || `OpenAI transcribe ${res.status}`);
        }
        return String(json.text || '').trim();
      }

      const { status, json } = await openaiHttps({
        path: '/v1/audio/transcriptions',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': String(body.length),
        },
        body,
      });
      if (status >= 400) {
        const err = json.error as { message?: string } | undefined;
        throw new Error(err?.message || `OpenAI transcribe ${status}`);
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

export async function openaiChatTools(input: {
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  tools: unknown[];
}): Promise<{ text: string; functionCalls: Array<{ name: string; args: Record<string, unknown> }> }> {
  const data = await openaiPostJson('/v1/chat/completions', {
    model: CHAT_MODEL,
    temperature: 0.2,
    tools: input.tools,
    tool_choice: 'auto',
    parallel_tool_calls: true,
    messages: [{ role: 'system', content: input.system }, ...input.messages],
  });

  const message = (data.choices as Array<{ message?: Record<string, unknown> }> | undefined)?.[0]
    ?.message;
  const text = String(message?.content || '').trim();
  const toolCalls = Array.isArray(message?.tool_calls) ? (message.tool_calls as Array<Record<string, unknown>>) : [];

  const functionCalls = toolCalls
    .map((call) => {
      const fn = call.function as { name?: string; arguments?: string } | undefined;
      if (!fn?.name) return null;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(fn.arguments || '{}') as Record<string, unknown>;
      } catch {
        args = {};
      }
      return { name: fn.name, args };
    })
    .filter((call): call is { name: string; args: Record<string, unknown> } => !!call);

  return { text, functionCalls };
}

export function hasOpenAiKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}
