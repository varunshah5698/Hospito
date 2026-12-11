import { createBrowserClient } from "@supabase/ssr";

/**
 * Browser client. Uses the publishable key only — never a service-role key.
 * All authorization is enforced by RLS and SECURITY DEFINER functions.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
