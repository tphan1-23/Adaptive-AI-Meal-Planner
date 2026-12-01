import { NextResponse } from "next/server";
import { z } from "zod";
import { passwordProblem } from "@/lib/password";
import { usernameProblem } from "@/lib/username";
import { isUsernameTaken, setUsername } from "@/server/account/username";
import { allowRequest } from "@/server/ai/rate-limit";
import { createSupabaseServer } from "@/server/auth/supabase-server";

const input = z.object({ email: z.string().trim().email().max(200), password: z.string().max(200), username: z.string().trim().max(40) });
const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

// POST /api/auth/signup { email, password, username } -> creates the account and reserves the username.
// Public. Returns { signedIn }: false means the email has to be confirmed first.
export async function POST(req: Request) {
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

  // For an email that already has an account Supabase answers with an empty placeholder user: reserve nothing.
  if (data.user && (data.user.identities?.length ?? 0) > 0) await setUsername(data.user.id, username);
  return NextResponse.json({ signedIn: !!data.session });
}
