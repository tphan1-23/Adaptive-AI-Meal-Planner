import { describe, expect, it } from "vitest";
import { applySwap, familyOf, swapOptionsFor } from "@/server/planning/swaps";

const none = { allergies: [] as string[] };

describe("swapOptionsFor", () => {
  it("swaps pasta for pasta, never for flour", () => {
    for (const name of ["shell pasta", "jumbo pasta shells", "spaghetti", "penne pasta", "lasagna noodles"]) {
      const options = swapOptionsFor(name, none);
      expect(options.length, name).toBeGreaterThan(0);
      expect(options.join(" "), name).not.toMatch(/flour|crust|pastry|crouton/);
    }
  });

  it("swaps onion within its own kind", () => {
    expect(swapOptionsFor("onions", none).slice(0, 3)).toEqual(["shallot", "leek", "red onion"]);
  });

  it("does not offer the ingredient itself under another name", () => {
    expect(swapOptionsFor("penne pasta", none)).not.toContain("penne");
    expect(swapOptionsFor("fresh basil", none)).not.toContain("basil");
  });

  it("reads the end of the name, so a powder or a spread is not mistaken for the food", () => {
    expect(familyOf("onion powder")).toBeNull();
    expect(familyOf("garlic cloves")?.phrase).toBe("garlic");
    expect(swapOptionsFor("peanut butter", none)).toContain("almond butter");
    expect(swapOptionsFor("apple butter", none)).toEqual([]);
    expect(swapOptionsFor("sweetened condensed milk", none)).toEqual([]);
    expect(swapOptionsFor("rice flour", none)).not.toContain("bread flour");
  });

  it("offers nothing for foods without a sensible swap", () => {
    expect(swapOptionsFor("salt", none)).toEqual([]);
    expect(swapOptionsFor("water", none)).toEqual([]);
  });

  it("keeps allergens out", () => {
    expect(swapOptionsFor("shell pasta", { allergies: ["gluten"] })).toEqual([]);
    expect(swapOptionsFor("breadcrumbs", { allergies: ["gluten"] })).toEqual(["gluten-free breadcrumbs"]);
    expect(swapOptionsFor("sour cream", { allergies: ["dairy"] })).toEqual(["coconut yogurt"]);
    expect(swapOptionsFor("feta cheese", { allergies: ["dairy"] })).toEqual([]);
    expect(swapOptionsFor("soy sauce", { allergies: ["soy"] })).toEqual(["coconut aminos"]);
  });

  it("stays within the diet", () => {
    expect(swapOptionsFor("ground beef", { allergies: [], diet: "vegetarian" })).toEqual(["cooked lentils"]);
    const vegan = swapOptionsFor("mozzarella cheese", { allergies: [], diet: "vegan" });
    expect(vegan).toEqual(["vegan mozzarella cheese"]);
    expect(swapOptionsFor("sour cream", { allergies: [], diet: "vegan" })).toEqual(["coconut yogurt"]);
  });
});

describe("applySwap", () => {
  const recipe = {
    ingredients: [
      { name: "shell pasta", quantity: 200, unit: "g" },
      { name: "onion", quantity: 1, unit: "item" },
      { name: "green onions", quantity: 2, unit: "item" },
    ],
    steps: ["Boil the pasta shells.", "Fry the onions, then drain the shells.", "Top with green onions."],
  };

  it("changes the ingredient line and the method", () => {
    const out = applySwap(recipe, "shell pasta", "orecchiette", 180);
    expect(out.ingredients[0]).toEqual({ name: "orecchiette", quantity: 180, unit: "g" });
    expect(out.steps[0]).toBe("Boil the orecchiette.");
    expect(out.steps[1]).toBe("Fry the onions, then drain the orecchiette.");
  });

  it("leaves other ingredients with similar names alone", () => {
    const out = applySwap(recipe, "onion", "shallot");
    expect(out.ingredients.map((i) => i.name)).toEqual(["shell pasta", "shallot", "green onions"]);
    expect(out.ingredients[1]).toMatchObject({ quantity: 1, unit: "item" });
    expect(out.steps[1]).toBe("Fry the shallot, then drain the shells.");
    expect(out.steps[2]).toBe("Top with green onions.");
  });

  it("finds the singular when the recipe lists the plural", () => {
    const out = applySwap({ ingredients: [{ name: "lasagna noodles", quantity: 1, unit: "item" }], steps: ["Lay one noodle flat."] }, "lasagna noodles", "thinly sliced zucchini");
    expect(out.steps[0]).toBe("Lay one thinly sliced zucchini flat.");
  });
});
