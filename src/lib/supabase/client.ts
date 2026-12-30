import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase wiring.
 *
 * Only the ANON key is ever used here — it is safe for the browser and subject to
 * Row Level Security. Service-role keys or AI provider keys must NEVER be set as
 * VITE_* variables.
 */

const env = import.meta.env as Record<string, string | undefined>;

export const SUPABASE_URL = env.VITE_SUPABASE_URL?.trim() || '';
export const SUPABASE_ANON_KEY = env.VITE_SUPABASE_ANON_KEY?.trim() || '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return client;
}
