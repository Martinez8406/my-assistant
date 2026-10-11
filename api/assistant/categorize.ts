export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { transcript?: unknown } | null;
  if (!body?.transcript || typeof body.transcript !== 'string') {
    return Response.json({ error: 'Brak transkrypcji' }, { status: 400 });
  }
  return Response.json({ useFallback: true });
}
