import { Prisma } from "@prisma/client";
import { z } from "zod";
import type { MealType, RecipeIngredient, RecipeLite } from "@/types";
import { topTags } from "../adherence/affinity";
import { HttpError } from "../auth/require-user";
import { prisma } from "../db/prisma";
import { detectAllergens } from "../planning/allergens";
import { MEAL_SHARE } from "../planning/generate-plan";
import { MEAL_TAGS } from "../planning/meal-types";
import { formatEntry, getPlanningContext, getTasteScores, loadCandidates, suggestWithoutAi } from "../planning/service";
import { rankRecipes } from "../planning/rank";
import { macroDistance } from "../planning/substitution";
import { applySwap, familyOf, swapOptionsFor } from "../planning/swaps";
import { mondayOf, toDate } from "../planning/week";
import { convertSteps, generateRecipe, modifyRecipe, phraseSubstitution } from "./adapter";
import { AiUnavailableError } from "./errors";
import { conversionFallbackNote } from "./fallback";
import { getNutritionLookup } from "./lookup";
import { takeAiBudget } from "./rate-limit";

/** Cap on AI-generated recipes stored per user per day. */
const GENERATED_PER_DAY = 10;

const ingredientLine = z.object({
  name: z.string().min(1),
  quantity: z.number().positive().catch(1),
  unit: z.string().catch("item"),
});

function parseIngredients(json: unknown): RecipeIngredient[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw) => {
    const r = ingredientLine.safeParse(raw);
    return r.success ? [r.data] : [];
  });
}

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i]);

/** The user's own plan entry with its recipe, or a 404. Other users' entries are never visible. */
async function loadEntry(userId: string, entryId: string) {
  const entry = await prisma.planEntry.findFirst({
    where: { id: entryId, userId },
    include: { recipe: true },
  });
  if (!entry) throw new HttpError(404, "Plan entry not found");
  return entry;
}

function toLite(r: Awaited<ReturnType<typeof loadEntry>>["recipe"]): RecipeLite {
  return {
    id: r.id, name: r.name, calories: r.calories, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG,
    ingredients: parseIngredients(r.ingredients), steps: r.steps,
    tags: r.tags, equipment: r.equipment, allergens: r.allergens, diets: r.diets,
  };
}

// ---------- equipment conversion ----------

/** Convert a plan entry's steps for the user's equipment. The result is cached on the entry. */
export async function convertEntry(userId: string, entryId: string, chosenEquipment?: string[]) {
  const entry = await loadEntry(userId, entryId);
  const ctx = await getPlanningContext(userId);
  // The user can pick the appliance(s) to cook with for this meal; otherwise their saved kitchen is used.
  const equipment = chosenEquipment && chosenEquipment.length > 0 ? [...new Set(chosenEquipment)] : ctx.equipment;
  if (equipment.length === 0) throw new HttpError(400, "Add your kitchen equipment to your profile first");

  if (entry.convertedSteps.length > 0 && sameSet(entry.convertedForEquipment, equipment)) {
    return { available: true, steps: entry.convertedSteps, note: "", cached: true, equipment };
  }

  const modified = entry.modifiedRecipe as { steps?: string[]; ingredients?: unknown } | null;
  const lite = toLite(entry.recipe);
  if (modified?.steps?.length) {
    lite.steps = modified.steps;
    lite.ingredients = parseIngredients(modified.ingredients);
  }

  // Over the AI limit is treated like the AI being down: original steps plus general tips, not an error.
  if (!takeAiBudget(userId)) {
    return { available: false, steps: lite.steps ?? [], note: conversionFallbackNote(equipment), cached: false, equipment };
  }

  const out = await convertSteps(lite, equipment);
  if (out.available) {
    await prisma.planEntry.update({
      where: { id: entry.id },
      data: { convertedSteps: out.steps, convertedForEquipment: equipment },
    });
  }
  return { ...out, cached: false, equipment };
}

// ---------- recipe modification ----------

/** What still works without the AI, offered whenever a change in words cannot be made. */
const WITHOUT_AI_CHANGE = "You can still swap a single ingredient (tap Swap next to it) or swap the whole recipe.";

/** Apply a free-text change ("make it vegetarian") to a plan entry's recipe, for this user only. */
export async function modifyEntry(userId: string, entryId: string, request: string) {
  const entry = await loadEntry(userId, entryId);
  const ctx = await getPlanningContext(userId);

  if (!takeAiBudget(userId)) throw new HttpError(429, `Too many AI requests. Please wait a minute. ${WITHOUT_AI_CHANGE}`);
  const lookup = await getNutritionLookup();
  let result;
  try {
    result = await modifyRecipe(toLite(entry.recipe), request, ctx, lookup);
  } catch (e) {
    if (!(e instanceof AiUnavailableError)) throw e;
    throw new HttpError(503, `The AI is unavailable right now, so this recipe wasn't changed. ${WITHOUT_AI_CHANGE}`, { aiUnavailable: true });
  }
  if (!result) throw new HttpError(422, "That change could not be made safely. Try different wording.");

  const updated = await prisma.planEntry.update({
    where: { id: entry.id },
    // A modified recipe has new steps, so any earlier equipment conversion no longer applies.
    data: { modifiedRecipe: result as unknown as Prisma.InputJsonValue, convertedSteps: [], convertedForEquipment: [] },
    include: { recipe: { select: { id: true, name: true, source: true, calories: true, proteinG: true, carbsG: true, fatG: true, tags: true, equipment: true } } },
  });
  return { entry: formatEntry(updated), modified: result };
}

/** Throw away a modification and go back to the original recipe. */
export async function resetModification(userId: string, entryId: string) {
  const entry = await loadEntry(userId, entryId);
  await prisma.planEntry.update({
    where: { id: entry.id },
    data: { modifiedRecipe: Prisma.DbNull, convertedSteps: [], convertedForEquipment: [] },
  });
}

// ---------- fully AI-generated recipe ----------

/**
 * Create a brand-new recipe from the user's tastes. Nutrition is computed in code from the
 * Ingredient table, allergens are detected from the ingredient names, and the recipe is private
 * to the user. With `date`, it is also added to that day as an extra.
 */
export async function generateForUser(
  userId: string,
  input: { wish?: string; date?: string; mealType: MealType },
) {
  const ctx = await getPlanningContext(userId);

  const since = new Date(Date.now() - 86_400_000);
  const today = await prisma.recipe.count({ where: { ownerId: userId, source: "ai", createdAt: { gte: since } } });
  // Creating a recipe needs the AI. When it cannot be done, offer existing recipes that fit instead.
  const instead = async (status: number, message: string) =>
    new HttpError(status, message, await suggestWithoutAi(userId, input.mealType, input.wish).catch(() => ({ suggestions: [], matchedWish: null })));
  if (today >= GENERATED_PER_DAY) throw await instead(429, "You've reached today's limit for new recipes.");
  if (!takeAiBudget(userId)) throw await instead(429, "Too many AI requests. Please wait a minute.");

  const [lookup, taste] = await Promise.all([getNutritionLookup(), getTasteScores(userId, ctx.cuisines)]);
  const targetCalories = ctx.calorieTarget * MEAL_SHARE[input.mealType];
  const pool = await loadCandidates(userId, ctx, input.mealType);
  const inspiration = rankRecipes(pool, { targetCalories, affinity: taste }).slice(0, 3);
  const likedTags = topTags(taste).liked;

  let generated;
  try {
    generated = await generateRecipe({ inspiration, likedTags, profile: ctx, targetCalories, wish: input.wish }, lookup);
  } catch (e) {
    if (!(e instanceof AiUnavailableError)) throw e;
    throw await instead(503, "The AI is unavailable right now, so a new recipe couldn't be created.");
  }
  if (!generated) throw await instead(422, "Could not create a safe recipe this time. Please try again.");

  const recipe = await prisma.recipe.create({
    data: {
      source: "ai",
      ownerId: userId,
      basedOnIds: inspiration.map((r) => r.id),
      name: generated.name,
      calories: generated.calories,
      proteinG: generated.proteinG,
      carbsG: generated.carbsG,
      fatG: generated.fatG,
      ingredients: generated.ingredients as unknown as Prisma.InputJsonValue,
      steps: generated.steps,
      tags: [...new Set([...generated.tags, ...MEAL_TAGS[input.mealType].slice(0, 1), "ai-generated"])],
      equipment: generated.equipment,
      allergens: detectAllergens(generated.ingredients.map((i) => i.name)),
      diets: [],
    },
  });

  let entry = null;
  if (input.date) {
    const date = toDate(input.date);
    const weekStart = toDate(mondayOf(input.date));
    const plan = await prisma.weeklyPlan.upsert({
      where: { userId_weekStart: { userId, weekStart } },
      create: { userId, weekStart, calorieTarget: ctx.calorieTarget },
      update: {},
    });
    const taken = await prisma.planEntry.findMany({
      where: { planId: plan.id, date, mealType: input.mealType },
      select: { position: true },
    });
    const created = await prisma.planEntry.create({
      data: {
        userId, planId: plan.id, recipeId: recipe.id, date, mealType: input.mealType,
        position: taken.length ? Math.max(...taken.map((t) => t.position)) + 1 : 0,
      },
      include: { recipe: { select: { id: true, name: true, source: true, calories: true, proteinG: true, carbsG: true, fatG: true, tags: true, equipment: true } } },
    });
    entry = formatEntry(created);
  }
  return { recipe, entry };
}

// ---------- ingredient substitution ----------

/** The AI sentence is a nicety: if it takes longer than this the template sentence is used. */
const PHRASING_TIMEOUT_MS = 6_000;

/** The ingredient lines and steps of this entry as the user currently sees them (their changes win). */
function currentVersion(entry: Awaited<ReturnType<typeof loadEntry>>) {
  const modified = entry.modifiedRecipe as (Record<string, unknown> & { ingredients?: unknown; steps?: unknown; request?: string }) | null;
  const own = parseIngredients(modified?.ingredients);
  return {
    modified,
    ingredients: own.length > 0 ? own : parseIngredients(entry.recipe.ingredients),
    steps: Array.isArray(modified?.steps) && modified.steps.length > 0 ? (modified.steps as string[]) : entry.recipe.steps,
  };
}

function lineFor(ingredients: RecipeIngredient[], ingredient: string): RecipeIngredient {
  const wanted = ingredient.trim().toLowerCase();
  const line = ingredients.find((l) => l.name.toLowerCase() === wanted);
  if (!line) throw new HttpError(404, "That ingredient is not in this recipe");
  return line;
}

/**
 * Suggest swaps for one ingredient of a plan entry's recipe. Only ingredients that cook the same way
 * are offered (planning/swaps.ts), best first, never containing the user's allergens and always within
 * their diet. Nutrition only sets the amount and the quality label. The AI words the best suggestion; the
 * others use a template, and so does the best one if the AI is unavailable or over the user's limit.
 */
export async function suggestSubstitutes(userId: string, entryId: string, ingredient: string) {
  const entry = await loadEntry(userId, entryId);
  const ctx = await getPlanningContext(userId);
  const line = lineFor(currentVersion(entry).ingredients, ingredient);

  // Recipe amounts are only usable as grams; otherwise assume 100 g and say so.
  const amountAssumed = !(line.unit.toLowerCase() === "g" && line.quantity > 0);
  const originalGrams = amountAssumed ? 100 : line.quantity;
  const lookup = await getNutritionLookup();
  const target = lookup(line.name);

  const substitutes = swapOptionsFor(line.name, ctx)
    .slice(0, 3)
    .map((name) => {
      const found = lookup(name);
      const asRow = (n: string, p: NonNullable<typeof found>) => ({ id: n, name: n, category: null, ...p });
      const distance = target && found ? Math.round(macroDistance(asRow(line.name, target), asRow(name, found)) * 1000) / 1000 : null;
      const grams =
        target && found && found.calories > 0 && target.calories > 0
          ? Math.round(Math.min(400, Math.max(5, (target.calories * originalGrams) / found.calories)))
          : Math.round(originalGrams);
      return {
        name,
        distance,
        grams,
        per100g: found ?? null,
        quality: (distance !== null && distance <= 1 ? "close" : "rough") as "close" | "rough",
        note: amountAssumed
          ? `Use ${name} instead of ${line.name}, in about the same amount.`
          : `Use about ${grams} g of ${name} instead of ${Math.round(originalGrams)} g of ${line.name}.`,
      };
    });

  if (substitutes[0] && takeAiBudget(userId)) {
    const phrased = await Promise.race([
      phraseSubstitution({
        recipeName: entry.recipe.name,
        original: line.name,
        substitute: substitutes[0].name,
        ...(amountAssumed ? {} : { grams: substitutes[0].grams, originalGrams }),
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), PHRASING_TIMEOUT_MS)),
    ]);
    if (phrased) substitutes[0].note = phrased;
  }
  return { ingredient: line.name, matchedAs: familyOf(line.name)?.phrase ?? line.name, amountAssumed, originalGrams, substitutes };
}

/**
 * Put a swap into the user's copy of the recipe: the ingredient list and the method change, for this
 * plan entry only. The replacement must be one of the safe suggestions, so allergy and diet rules
 * cannot be bypassed. Several swaps add up; "undo my change" returns to the original recipe.
 */
export async function applySubstitute(userId: string, entryId: string, ingredient: string, replacement: string) {
  const entry = await loadEntry(userId, entryId);
  const ctx = await getPlanningContext(userId);
  const current = currentVersion(entry);
  const line = lineFor(current.ingredients, ingredient);

  const allowed = swapOptionsFor(line.name, ctx).find((o) => o.toLowerCase() === replacement.trim().toLowerCase());
  if (!allowed) throw new HttpError(422, "That swap is not available for you. Pick one of the suggestions.");

  const lookup = await getNutritionLookup();
  const from = lookup(line.name);
  const to = lookup(allowed);
  const grams = line.unit === "g" && from && to && to.calories > 0 ? Math.max(5, Math.round((from.calories * line.quantity) / to.calories)) : undefined;
  const next = applySwap({ ingredients: current.ingredients, steps: current.steps }, line.name, allowed, grams);

  const change = `${line.name} for ${allowed}`;
  const modified = {
    ...(current.modified ?? {}),
    request: current.modified?.request ? `${current.modified.request}; ${change}` : `swap ${change}`,
    name: (current.modified?.name as string | undefined) ?? entry.recipe.name,
    ingredients: next.ingredients,
    steps: next.steps,
    calories: (current.modified?.calories as number | undefined) ?? entry.recipe.calories,
    caloriesVerified: false,
  };
  await prisma.planEntry.update({
    where: { id: entry.id },
    // The recipe changed, so an earlier equipment conversion no longer matches it.
    data: { modifiedRecipe: modified as unknown as Prisma.InputJsonValue, convertedSteps: [], convertedForEquipment: [] },
  });
  return { applied: { from: line.name, to: allowed }, modified };
}
