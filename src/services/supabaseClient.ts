import { createClient } from '@supabase/supabase-js';
import { safeGetItem, safeRemoveItem, safeSetItem } from './safeStorage';

const DEFAULT_SUPABASE_URL = 'https://mmzbvbaejoqbbvapfyhp.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'sb_publishable_dHK_2iqs2TJbIxYylbRC8Q_9toI-VKT';

const rawUrl =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_URL;
const supabaseUrl = rawUrl.replace(/\/+$/, '');

const supabaseAnonKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ||
  DEFAULT_SUPABASE_ANON_KEY;

const safeAuthStorage = {
  getItem: (key: string): string | null => safeGetItem(key),
  setItem: (key: string, value: string): void => safeSetItem(key, value),
  removeItem: (key: string): void => safeRemoveItem(key),
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: safeAuthStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as {
    code?: string;
    message?: string;
    status?: number;
  };
  const code = String(errObj.code ?? '');
  const msg = String(errObj.message ?? '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    errObj.status === 404 ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  if (!error) return false;
  const msg =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === 'object' && 'message' in error
        ? String((error as { message?: unknown }).message ?? '').toLowerCase()
        : String(error).toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed') ||
    msg.includes('fetch')
  );
}
