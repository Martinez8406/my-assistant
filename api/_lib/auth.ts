export type AuthUser = { id: string; email: string };

export const LEGACY_USER_ID = '__legacy__';

function normalizeSupabaseUrl(raw: string) {
  try {
    const parsed = new URL(raw.trim());
    parsed.pathname = '';
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString().replace(/\/$/, '');
  } catch {
    return raw.trim().replace(/\/+$/, '').replace(/\/(rest|auth)\/v1$/i, '');
  }
}

export function publicSupabaseConfig() {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return { url, anonKey };
}

export function bearerToken(req: { headers?: Record<string, string | string[] | undefined> }): string {
  const raw = req.headers?.authorization || req.headers?.Authorization || '';
  const header = Array.isArray(raw) ? raw[0] : raw;
  const value = String(header || '');
  if (value.toLowerCase().startsWith('bearer ')) return value.slice(7).trim();
  return '';
}

export async function verifyAccessToken(token: string): Promise<AuthUser | null> {
  const { url, anonKey } = publicSupabaseConfig();
  if (!url || !anonKey || !token) return null;
  try {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
      },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { id?: string; email?: string };
    if (!data.id || typeof data.id !== 'string') return null;
    return { id: data.id, email: String(data.email || '') };
  } catch {
    return null;
  }
}

export async function requireUser(req: {
  headers?: Record<string, string | string[] | undefined>;
}): Promise<AuthUser | null> {
  return verifyAccessToken(bearerToken(req));
}

export function isCronAuthorized(req: {
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, string | string[] | undefined>;
}): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = String(req.headers?.authorization || req.headers?.Authorization || '');
  if (header === `Bearer ${secret}`) return true;
  const query = req.query?.secret;
  const querySecret = Array.isArray(query) ? query[0] : query;
  return String(querySecret || '') === secret;
}
