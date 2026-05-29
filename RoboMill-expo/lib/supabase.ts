// RoboMill-expo/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!
);

export function getSupabaseAdmin() {
  throw new Error('getSupabaseAdmin is not available in the Expo client — use supabase directly');
}
