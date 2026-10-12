import { createClient, SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;
let loading: Promise<SupabaseClient | null> | null = null;

async function loadConfig() {
  const res = await fetch('/api/auth/config');
  if (!res.ok) throw new Error('Nie udało się pobrać konfiguracji logowania');
  const data = (await res.json()) as { url?: string; anonKey?: string };
  if (!data.url || !data.anonKey) {
    throw new Error('Brak SUPABASE_URL lub SUPABASE_ANON_KEY na serwerze');
  }
  return { url: data.url, anonKey: data.anonKey };
}

export async function getSupabase(): Promise<SupabaseClient | null> {
  if (client) return client;
  if (!loading) {
    loading = loadConfig()
      .then(({ url, anonKey }) => {
        client = createClient(url, anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return client;
      })
      .catch((error) => {
        loading = null;
        console.error(error);
        return null;
      });
  }
  return loading;
}

export async function getAccessToken(): Promise<string> {
  const supabase = await getSupabase();
  if (!supabase) return '';
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || '';
}

export async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}
