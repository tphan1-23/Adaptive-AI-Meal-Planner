import { Prisma } from "@prisma/client";
import { usernameProblem } from "@/lib/username";
import { createSupabaseAdmin } from "../auth/admin";
import { HttpError } from "../auth/require-user";
import { prisma } from "../db/prisma";

const keyOf = (name: string) => name.trim().toLowerCase();
const taken = () => new HttpError(409, "That username is taken.");

export async function getUsername(userId: string): Promise<string | null> {
  return (await prisma.username.findUnique({ where: { userId } }))?.name ?? null;
}

/** The owner of a username, or null. A name whose login no longer exists is released. */
async function ownerOf(name: string): Promise<{ userId: string; email: string | null } | null> {
  const row = await prisma.username.findUnique({ where: { key: keyOf(name) } });
  if (!row) return null;
  const { data, error } = await createSupabaseAdmin().auth.admin.getUserById(row.userId);
  if (error?.status === 404) {
    await prisma.username.deleteMany({ where: { userId: row.userId } });
    return null;
  }
  // If Supabase cannot be asked right now, the name still counts as taken.
  return { userId: row.userId, email: data.user?.email ?? null };
}

export async function isUsernameTaken(name: string, byOtherThan?: string): Promise<boolean> {
  const owner = await ownerOf(name);
  return !!owner && owner.userId !== byOtherThan;
}

/** Gives the user this username, replacing any earlier one. 400 if it is not allowed, 409 if someone has it. */
export async function setUsername(userId: string, name: string): Promise<string> {
  const problem = usernameProblem(name);
  if (problem) throw new HttpError(400, problem);
  if (await isUsernameTaken(name, userId)) throw taken();
  const data = { name: name.trim(), key: keyOf(name) };
  try {
    await prisma.username.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw taken();
    throw e;
  }
  return data.name;
}

/** The email behind a username, for signing in. Never send it to the browser. */
export async function emailForUsername(name: string): Promise<string | null> {
  if (usernameProblem(name)) return null;
  return (await ownerOf(name))?.email ?? null;
}
