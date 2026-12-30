import { createClient } from '@supabase/supabase-js';
import { config } from '../config.js';

let anonClient = null;
let adminClient = null;

export function isSupabaseAuthConfigured() {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey);
}

export function getSupabaseClient() {
  if (!isSupabaseAuthConfigured()) return null;
  if (!anonClient) {
    anonClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return anonClient;
}

export function getSupabaseAdminClient() {
  if (!config.supabaseUrl || !config.supabaseServiceRoleKey) return null;
  if (!adminClient) {
    adminClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

export async function verifySupabaseToken(token) {
  const client = getSupabaseClient();
  if (!client || !token) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user) return null;
    return data.user;
  } catch {
    return null;
  }
}
