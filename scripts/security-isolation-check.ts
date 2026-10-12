/**
 * 1) Private APIs reject unauthenticated calls with 401.
 * 2) Optional two-user check: TOKEN_A and TOKEN_B (Supabase access tokens).
 */
const base = process.argv.find((arg) => arg.startsWith('--base='))?.slice(7) || 'http://localhost:3005';
const tokenA = process.env.TOKEN_A || '';
const tokenB = process.env.TOKEN_B || '';

async function request(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function main() {
  let failed = 0;
  const unauth = [
    ['GET', '/api/state'],
    ['POST', '/api/memories'],
    ['POST', '/api/reminders'],
    ['DELETE', '/api/memories/mem_init_1'],
    ['POST', '/api/tts'],
  ] as const;

  for (const [method, path] of unauth) {
    const res = await request(method, path, {
      body: method === 'GET' ? undefined : { content: 'x', title: 'x', text: 'x' },
    });
    const ok = res.status === 401;
    console.log(`${ok ? 'OK' : 'FAIL'} unauth ${method} ${path} -> ${res.status}`);
    if (!ok) failed += 1;
  }

  const config = await request('GET', '/api/auth/config');
  const hasUrl = Boolean((config.json as { url?: string } | null)?.url);
  console.log(`${config.status === 200 ? 'OK' : 'FAIL'} GET /api/auth/config -> ${config.status}`);
  if (config.status !== 200) failed += 1;
  if (!hasUrl) console.log('PENDING Supabase: dodaj SUPABASE_URL i SUPABASE_ANON_KEY, potem test dwóch użytkowników.');

  if (!tokenA || !tokenB) {
    console.log('SKIP two-user: ustaw TOKEN_A i TOKEN_B, aby sprawdzić izolację kont.');
    process.exit(failed ? 1 : 0);
  }

  const noteId = `mem_iso_${Date.now()}`;
  const created = await request('POST', '/api/memories', {
    token: tokenA,
    body: { id: noteId, content: 'Notatka tylko dla użytkownika A', category: 'general', source: 'voice' },
  });
  const createdOk = created.status === 200;
  console.log(`${createdOk ? 'OK' : 'FAIL'} A POST memory -> ${created.status}`);
  if (!createdOk) failed += 1;

  const stateB = await request('GET', '/api/state', { token: tokenB });
  const memoriesB = ((stateB.json as { memories?: Array<{ id: string }> } | null)?.memories || []).map((row) => row.id);
  const leak = memoriesB.includes(noteId);
  console.log(`${!leak && stateB.status === 200 ? 'OK' : 'FAIL'} B GET /api/state nie zawiera notatki A`);
  if (leak || stateB.status !== 200) failed += 1;

  const deleteB = await request('DELETE', `/api/memories/${noteId}`, { token: tokenB });
  const blockedDelete = deleteB.status === 404 || deleteB.status === 401;
  console.log(`${blockedDelete ? 'OK' : 'FAIL'} B DELETE notatki A -> ${deleteB.status}`);
  if (!blockedDelete) failed += 1;

  const stateA = await request('GET', '/api/state', { token: tokenA });
  const memoriesA = ((stateA.json as { memories?: Array<{ id: string }> } | null)?.memories || []).map((row) => row.id);
  const stillThere = memoriesA.includes(noteId);
  console.log(`${stillThere ? 'OK' : 'FAIL'} A nadal widzi swoją notatkę`);
  if (!stillThere) failed += 1;

  const alertsA = await request('GET', '/api/phone-alerts', { token: tokenA });
  const alertsB = await request('GET', '/api/phone-alerts', { token: tokenB });
  const topicA = (alertsA.json as { topic?: string } | null)?.topic;
  const topicB = (alertsB.json as { topic?: string } | null)?.topic;
  const topicsOk = Boolean(topicA && topicB && topicA !== topicB);
  console.log(`${topicsOk ? 'OK' : 'FAIL'} ntfy topics różne (${topicA} vs ${topicB})`);
  if (!topicsOk) failed += 1;

  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
