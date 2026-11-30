import { afterEach, describe, expect, it, vi } from "vitest";
import { chooseRecipe, convertSteps, generateRecipe, modifyRecipe, phraseSubstitution } from "@/server/ai/adapter";
import { AiUnavailableError, withDeadline } from "@/server/ai/errors";
import { conversionFallbackNote, equipmentTips } from "@/server/ai/fallback";
import { callGemini } from "@/server/ai/gemini";
import type { RecipeLite } from "@/types";

const recipe: RecipeLite = {
  id: "a", name: "Rice bowl", calories: 600, proteinG: 20, carbsG: 80, fatG: 10,
  ingredients: [{ name: "rice", quantity: 100, unit: "g" }], steps: ["cook the rice"], tags: [], equipment: [], allergens: [], diets: [],
};
const lookup = () => ({ calories: 100, proteinG: 1, carbsG: 1, fatG: 1 });
const down = vi.fn(async (): Promise<string> => {
  throw new AiUnavailableError();
});
const hangs = () => new Promise<string>(() => {});
const generateInput = { inspiration: [recipe], likedTags: [], profile: { allergies: [], diet: null }, targetCalories: 500 };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  down.mockClear();
});

describe("features with a code fallback keep working without the AI", () => {
  it("choosing a recipe takes the best-ranked one", async () => {
    expect(await chooseRecipe([recipe], { targetCalories: 600, likedTags: [] }, down)).toMatchObject({ recipeId: "a", fromAi: false });
  });
  it("choosing does not keep the user waiting on a silent AI", async () => {
    vi.useFakeTimers();
    const choice = chooseRecipe([recipe], { targetCalories: 600, likedTags: [] }, hangs);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await choice).toMatchObject({ recipeId: "a", fromAi: false });
  });
  it("conversion keeps the original steps and gives appliance tips", async () => {
    const out = await convertSteps(recipe, ["air-fryer"], down);
    expect(out).toMatchObject({ available: false, steps: ["cook the rice"] });
    expect(out.note).toContain("Air fryer");
  });
  it("ingredient swap wording is left to the template", async () => {
    expect(await phraseSubstitution({ recipeName: "x", original: "rice", substitute: "quinoa", grams: 1, originalGrams: 1 }, down)).toBeNull();
  });
});

describe("AI-only features say the AI is down instead of blaming the request", () => {
  it("changing a recipe throws AiUnavailableError", async () => {
    await expect(modifyRecipe(recipe, "less salt", { allergies: [] }, lookup, down)).rejects.toBeInstanceOf(AiUnavailableError);
  });
  it("creating a recipe throws at once, without retrying", async () => {
    await expect(generateRecipe(generateInput, lookup, down)).rejects.toBeInstanceOf(AiUnavailableError);
    expect(down).toHaveBeenCalledTimes(1);
  });
  it("creating a recipe gives up on a silent AI within its time limit", async () => {
    vi.useFakeTimers();
    const result = expect(generateRecipe(generateInput, lookup, hangs)).rejects.toBeInstanceOf(AiUnavailableError);
    await vi.advanceTimersByTimeAsync(40_000);
    await result;
  });
  it("a bad answer is still just a failed attempt", async () => {
    expect(await modifyRecipe(recipe, "less salt", { allergies: [] }, lookup, async () => "not json")).toBeNull();
    expect(await generateRecipe(generateInput, lookup, async () => "not json")).toBeNull();
  });
});

describe("helpers", () => {
  it("a missing key counts as unavailable", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    await expect(callGemini("x")).rejects.toBeInstanceOf(AiUnavailableError);
  });
  it("withDeadline passes a quick answer through", async () => {
    await expect(withDeadline(Promise.resolve("ok"), 1000)).resolves.toBe("ok");
  });
  it("tips cover every appliance the apps offer", async () => {
    const { EQUIPMENT } = await import("@/lib/vocab");
    for (const key of Object.keys(EQUIPMENT)) expect(equipmentTips([key]), key).not.toBe("");
    expect(conversionFallbackNote(["something-else"])).toContain("original steps");
  });
});
