import { NextResponse } from "next/server";
import { z } from "zod";
import { suggestSubstitutes, applySubstitute } from "@/server/ai/service";
import { withUser } from "@/server/auth/require-user";

const input = z.object({
  entryId: z.string().min(1),
  ingredient: z.string().trim().min(1).max(100),
  // Send the chosen suggestion to put it into the recipe.
  use: z.string().trim().min(1).max(100).optional(),
});

// POST /api/substitute { entryId, ingredient } -> up to 3 swaps for one ingredient of that recipe: foods that
// cook the same way, never containing the user's allergens and within their diet.
// POST /api/substitute { entryId, ingredient, use } -> puts that suggestion into the user's copy of the recipe
// (ingredient list, method and shopping list). 422 if it is not one of the suggestions.
// 404 if the ingredient is not in the recipe.
export const POST = withUser(async (userId, req: Request) => {
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input", issues: parsed.error.issues }, { status: 400 });
  }
  const { entryId, ingredient, use } = parsed.data;
  return NextResponse.json(
    use ? await applySubstitute(userId, entryId, ingredient, use) : await suggestSubstitutes(userId, entryId, ingredient),
  );
});
