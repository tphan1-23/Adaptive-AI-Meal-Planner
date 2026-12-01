import { NextResponse } from "next/server";
import { z } from "zod";
import { passwordProblem } from "@/lib/password";
import { usernameProblem } from "@/lib/username";
import { isUsernameTaken, setUsername } from "@/server/account/username";
import { allowRequest } from "@/server/ai/rate-limit";
import { HttpError } from "@/server/auth/require-user";
import { createSupabaseAdmin } from "@/server/auth/admin";
import { createSupabaseServer } from "@/server/auth/supabase-server";

const input = z.object({ email: z.string().trim().email().max(200), password: z.string().max(200), username: z.string().trim().max(40) });
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

// POST /api/auth/signup { email, password, username } -> creates the account and reserves the username.
// Public. Returns { signedIn }: false means the email has to be confirmed first.
export async function POST(req: Request) {
  try {
    return await signUp(req);
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.message);
    throw e;
  }
}

async function signUp(req: Request) {
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Enter a valid email, a username and a password.");
  const { email, password, username } = parsed.data;
  const problem = usernameProblem(username) ?? passwordProblem(password);
  if (problem) return fail(400, problem);

  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  if (!allowRequest(`signup-from:${address}`, 10)) return fail(429, "Too many tries. Wait a minute and try again.");
  if (await isUsernameTaken(username)) return fail(409, "That username is taken.");

  const origin = req.headers.get("origin") ?? new URL(req.url).origin;
  const { data, error } = await createSupabaseServer().auth.signUp({ email, password, options: { emailRedirectTo: `${origin}/login` } });
  if (error) return fail(error.status === 429 ? 429 : 400, error.message);

  // For an email that already has an account Supabase sends nothing and answers with an empty placeholder user.
  // Say so, instead of letting the visitor wait for an email that will never come.
  if (!data.user || (data.user.identities?.length ?? 0) === 0) {
    return fail(409, "An account with that email already exists. Sign in, or use Forgot password.");
  }
  try {
    await setUsername(data.user.id, username);
  } catch (e) {
    // Someone took the name a moment ago: do not leave a brand-new account behind without it.
    // (An older account that only asked for its confirmation email again is never deleted.)
    if (Date.now() - new Date(data.user.created_at).getTime() < 60_000) await createSupabaseAdmin().auth.admin.deleteUser(data.user.id);
    throw e;
  }
  return NextResponse.json({ signedIn: !!data.session });
}
