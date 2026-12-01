import { NextResponse } from "next/server";
import { z } from "zod";
import { getUsername, setUsername } from "@/server/account/username";
import { withUser } from "@/server/auth/require-user";

// GET /api/username -> { username } (null if none chosen)
export const GET = withUser(async (userId) => NextResponse.json({ username: await getUsername(userId) }));

// PUT /api/username { username } -> sets or changes it. 400 not allowed, 409 taken.
export const PUT = withUser(async (userId, req: Request) => {
  const parsed = z.object({ username: z.string().max(40) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Send { "username": "..." }' }, { status: 400 });
  return NextResponse.json({ username: await setUsername(userId, parsed.data.username) });
});
