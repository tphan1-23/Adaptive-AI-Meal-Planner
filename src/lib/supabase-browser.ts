"use client";

import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase client for the browser. Use it ONLY for auth (sign in, sign up, sign out,
 * password reset). All data goes through our own /api routes, never Supabase tables directly.
 * The session is stored in cookies, so the middleware and API routes can read it.
 */
export function createSupabaseBrowser() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}

/**
 * Used only to ask for a password-reset email. The default browser client builds a link that works only in the
 * browser that asked for it, so opening it from a mail app or another device fails. This one asks for a link that
 * carries the recovery session itself and keeps nothing in this browser.
 */
export function createRecoveryRequestClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "recovery-request" },
  });
}
