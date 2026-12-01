import { NextResponse } from "next/server";
import { z } from "zod";
import { emailForUsername } from "@/server/account/username";
import { allowRequest } from "@/server/ai/rate-limit";
import { createSupabaseServer } from "@/server/auth/supabase-server";

const input = z.object({ username: z.string().trim().min(1).max(40), password: z.string().min(1).max(200) });
const wrong = () => NextResponse.json({ error: "Wrong username or password." }, { status: 401 });

// POST /api/auth/login { username, password } -> signs in with a username and sets the login cookies.
// Public. The email behind the username is never returned, and a wrong name and a wrong password look the same.
// Signing in with an email goes straight to Supabase from the browser.
export async function POST(req: Request) {
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return wrong();
  const { username, password } = parsed.data;

  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!allowRequest(`login:${username.toLowerCase()}`, 8) || !allowRequest(`login-from:${address}`, 30)) {
    return NextResponse.json({ error: "Too many tries. Wait a minute and try again." }, { status: 429 });
  }

  const email = await emailForUsername(username);
  if (!email) return wrong();
  const { error } = await createSupabaseServer().auth.signInWithPassword({ email, password });
  if (error?.code === "email_not_confirmed") {
    return NextResponse.json({ error: "Confirm your email first, using the link we sent you." }, { status: 403 });
  }
  return error ? wrong() : NextResponse.json({ ok: true });
}
