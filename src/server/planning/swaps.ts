// Ingredient swaps that make sense in a kitchen. Nutrition alone cannot tell that bread flour is no
// replacement for pasta shells, so a swap is only offered between ingredients that cook the same way
// (a "family"), listed best first.

import { ingredientsHaveAllergen } from "./filter";
import { violatesDiet } from "./substitution";

interface Family {
  /** Recipe wording that belongs here. It must END the ingredient name ("onion", not "onion powder"). */
  match: string[];
  /** What can replace it, best first. */
  options: string[];
  /** Extra words the method may use for this ingredient ("pasta" for "penne"). */
  inSteps?: string[];
}

const F = (match: string[], options: string[], inSteps?: string[]): Family => ({ match, options, inSteps });

const FAMILIES: Family[] = [
  // pasta and grains
  F(["jumbo shell", "jumbo pasta shell", "large pasta shell", "manicotti", "manicotti shell", "cannelloni"], ["manicotti tubes", "cannelloni tubes", "large rigatoni"], ["shells", "pasta shells"]),
  F(["shell pasta", "pasta shell", "seashell pasta", "small shell", "medium shell", "conchiglie"], ["orecchiette", "elbow macaroni", "fusilli"], ["shells", "pasta"]),
  F(["penne", "penne pasta", "rigatoni", "ziti", "fusilli", "rotini", "farfalle", "bow tie pasta", "macaroni", "elbow macaroni", "pasta", "orecchiette"], ["penne", "rigatoni", "fusilli", "rotini", "farfalle", "elbow macaroni"], ["pasta"]),
  F(["spaghetti", "linguine", "fettuccine", "fettucine", "angel hair", "angel hair pasta", "tagliatelle", "spaghettini", "capellini", "bucatini"], ["spaghetti", "linguine", "fettuccine", "angel hair pasta", "tagliatelle"], ["pasta"]),
  F(["lasagna noodle", "lasagne noodle", "lasagna sheet", "lasagne sheet"], ["oven-ready lasagna sheets", "fresh lasagna sheets", "thinly sliced zucchini"], ["noodles", "lasagna noodles"]),
  F(["egg noodle"], ["fettuccine", "tagliatelle", "rice noodles"], ["noodles"]),
  F(["rice noodle", "rice vermicelli"], ["glass noodles", "rice vermicelli", "soba noodles"], ["noodles"]),
  F(["white rice", "rice", "basmati rice", "jasmine rice", "long grain rice"], ["brown rice", "basmati rice", "quinoa", "couscous"]),
  F(["brown rice", "quinoa", "couscous"], ["white rice", "quinoa", "brown rice", "couscous"]),
  F(["rice flour", "almond flour", "coconut flour", "corn flour", "chickpea flour", "oat flour"], ["gluten-free flour blend", "all-purpose flour"]),
  F(["flour", "all-purpose flour", "plain flour"], ["whole wheat flour", "gluten-free flour blend", "bread flour"]),
  F(["cornstarch", "corn starch"], ["potato starch", "arrowroot", "all-purpose flour"]),
  F(["breadcrumb", "bread crumb", "panko"], ["panko", "crushed crackers", "gluten-free breadcrumbs"]),

  // aromatics and vegetables
  F(["onion", "yellow onion", "white onion", "red onion", "sweet onion"], ["shallot", "leek", "red onion", "yellow onion"], ["onion"]),
  F(["shallot", "leek"], ["onion", "shallot", "leek"]),
  F(["green onion", "scallion", "spring onion", "chive"], ["chives", "green onions", "leek"]),
  F(["garlic"], ["garlic powder", "shallot"]),
  F(["carrot"], ["parsnip", "butternut squash", "sweet potato"]),
  F(["potato"], ["sweet potato", "parsnip", "cauliflower"]),
  F(["sweet potato", "yam"], ["butternut squash", "potato", "carrot"]),
  F(["butternut squash", "pumpkin"], ["sweet potato", "pumpkin", "butternut squash"]),
  F(["bell pepper", "red bell pepper", "green bell pepper", "red pepper", "green pepper", "yellow pepper", "capsicum"], ["poblano pepper", "yellow bell pepper", "zucchini"]),
  F(["zucchini", "courgette", "yellow squash"], ["yellow squash", "zucchini", "eggplant"]),
  F(["eggplant", "aubergine"], ["zucchini", "portobello mushrooms"]),
  F(["mushroom", "button mushroom", "white mushroom", "cremini mushroom", "crimini mushroom", "shiitake mushroom"], ["cremini mushrooms", "shiitake mushrooms", "portobello mushrooms", "button mushrooms"], ["mushroom"]),
  F(["portobello mushroom", "portabella mushroom", "portabello mushroom"], ["cremini mushrooms", "shiitake mushrooms", "eggplant"], ["mushroom"]),
  F(["spinach", "baby spinach"], ["kale", "swiss chard", "arugula"]),
  F(["kale", "swiss chard", "chard", "collard green"], ["spinach", "swiss chard", "kale"]),
  F(["lettuce", "romaine lettuce", "arugula"], ["romaine lettuce", "spinach", "arugula"]),
  F(["broccoli"], ["cauliflower", "broccolini", "green beans"]),
  F(["cauliflower"], ["broccoli", "romanesco"]),
  F(["green bean"], ["snap peas", "asparagus", "broccoli"]),
  F(["asparagus"], ["green beans", "broccolini", "snap peas"]),
  F(["pea", "green pea"], ["edamame", "green beans", "snap peas"]),
  F(["corn", "corn kernel"], ["green peas", "diced bell pepper"]),
  F(["celery"], ["fennel", "bok choy"]),
  F(["cabbage"], ["bok choy", "kale", "brussels sprouts"]),
  F(["cucumber"], ["zucchini", "celery"]),
  F(["tomato", "roma tomato", "plum tomato", "cherry tomato"], ["cherry tomatoes", "canned diced tomatoes", "roasted red peppers"], ["tomato"]),
  F(["diced tomato", "canned tomato", "crushed tomato", "whole tomato"], ["crushed tomatoes", "tomato puree", "chopped fresh tomatoes"], ["tomatoes"]),
  F(["tomato sauce", "marinara sauce", "pasta sauce", "spaghetti sauce"], ["marinara sauce", "crushed tomatoes", "tomato puree"]),
  F(["sun-dried tomato", "green tomato"], ["roasted red peppers"]),
  F(["tomato paste"], ["tomato puree", "sun-dried tomato paste"]),

  // dairy and alternatives
  F(["mozzarella", "mozzarella cheese"], ["provolone cheese", "monterey jack cheese", "fontina cheese", "vegan mozzarella cheese"], ["mozzarella"]),
  F(["parmesan", "parmesan cheese", "romano cheese"], ["pecorino romano cheese", "asiago cheese", "vegan parmesan cheese", "nutritional yeast"], ["parmesan"]),
  F(["cheddar", "cheddar cheese"], ["colby cheese", "monterey jack cheese", "gouda cheese", "vegan cheddar cheese"], ["cheddar"]),
  F(["swiss cheese", "gruyere", "gruyere cheese"], ["gruyere cheese", "swiss cheese", "provolone cheese"]),
  F(["ricotta", "ricotta cheese"], ["cottage cheese", "mascarpone cheese", "mashed firm tofu"], ["ricotta"]),
  F(["feta", "feta cheese", "goat cheese"], ["goat cheese", "queso fresco", "feta cheese"], ["feta"]),
  F(["cream cheese"], ["mascarpone cheese", "neufchatel cheese", "vegan cream cheese"]),
  F(["milk", "whole milk", "skim milk"], ["oat milk", "soy milk", "almond milk"]),
  F(["cream", "heavy cream", "whipping cream", "half-and-half", "half and half"], ["evaporated milk", "coconut cream", "half and half"]),
  F(["sour cream"], ["greek yogurt", "creme fraiche", "coconut yogurt"]),
  F(["yogurt", "plain yogurt", "greek yogurt"], ["greek yogurt", "sour cream", "soy yogurt"]),
  F(["butter", "unsalted butter"], ["olive oil", "vegan butter", "margarine"]),
  F(["coconut milk"], ["coconut cream", "evaporated milk", "oat milk"]),

  // look-alikes with no good swap, so they do not fall into "butter", "milk" or "cream"
  F(["apple butter", "cocoa butter", "cashew butter", "sunflower butter", "cookie butter"], []),
  F(["condensed milk", "sweetened condensed milk", "evaporated milk", "powdered milk", "dry milk"], []),
  F(["ice cream"], ["frozen yogurt", "sorbet"]),

  // proteins
  F(["egg"], ["egg whites", "silken tofu", "unsweetened applesauce"]),
  F(["egg white"], ["egg", "aquafaba"]),
  F(["tofu", "firm tofu", "extra firm tofu"], ["tempeh", "seitan", "chickpeas"]),
  F(["tempeh", "seitan"], ["firm tofu", "tempeh", "seitan"]),
  F(["ground beef", "ground pork", "ground turkey", "ground chicken", "ground meat"], ["ground turkey", "ground chicken", "ground pork", "cooked lentils"]),
  F(["chicken breast", "chicken"], ["turkey breast", "chicken thighs", "firm tofu"], ["chicken"]),
  F(["chicken thigh"], ["chicken breast", "turkey thigh", "firm tofu"], ["chicken"]),
  F(["bacon"], ["turkey bacon", "smoked mushrooms", "smoked tempeh"]),
  F(["shrimp", "prawn"], ["scallops", "firm white fish", "firm tofu"]),
  F(["salmon"], ["trout", "tuna", "firm white fish"]),

  // pulses, nuts
  F(["black bean", "kidney bean", "pinto bean"], ["black beans", "kidney beans", "pinto beans"]),
  F(["chickpea", "garbanzo bean"], ["white beans", "butter beans", "cooked lentils"]),
  F(["white bean", "cannellini bean", "great northern bean", "navy bean"], ["cannellini beans", "chickpeas", "navy beans"]),
  F(["lentil", "split pea"], ["split peas", "brown lentils", "chickpeas"]),
  F(["almond", "walnut", "pecan", "cashew", "hazelnut", "pistachio"], ["walnuts", "pecans", "almonds", "sunflower seeds"]),
  F(["peanut butter", "almond butter"], ["almond butter", "sunflower seed butter", "tahini"]),
  F(["peanut"], ["cashews", "sunflower seeds", "roasted chickpeas"]),

  // oils, seasonings, liquids
  F(["olive oil", "extra virgin olive oil"], ["canola oil", "avocado oil", "vegetable oil"]),
  F(["vegetable oil", "canola oil", "oil", "corn oil", "sunflower oil"], ["canola oil", "olive oil", "sunflower oil"]),
  F(["sesame oil", "toasted sesame oil"], ["peanut oil", "canola oil"]),
  F(["sugar", "white sugar", "granulated sugar"], ["brown sugar", "maple syrup", "honey"]),
  F(["brown sugar"], ["white sugar", "maple syrup", "coconut sugar"]),
  F(["honey", "maple syrup"], ["maple syrup", "agave syrup", "honey"]),
  F(["lemon juice"], ["lime juice", "white wine vinegar"]),
  F(["lime juice"], ["lemon juice", "rice vinegar"]),
  F(["lemon"], ["lime"]),
  F(["lime"], ["lemon"]),
  F(["vinegar", "white vinegar", "cider vinegar", "red wine vinegar", "rice vinegar", "balsamic vinegar"], ["red wine vinegar", "cider vinegar", "lemon juice"]),
  F(["soy sauce"], ["tamari", "coconut aminos"]),
  F(["mayonnaise", "mayo"], ["greek yogurt", "vegan mayonnaise"]),
  F(["chicken broth", "chicken stock", "beef broth", "beef stock"], ["vegetable broth", "low sodium vegetable broth"], ["broth", "stock"]),
  F(["basil", "fresh basil", "dried basil"], ["oregano", "parsley", "thyme"]),
  F(["parsley", "fresh parsley"], ["cilantro", "basil", "chives"]),
  F(["cilantro", "coriander leaf"], ["parsley", "basil"]),
  F(["oregano", "marjoram"], ["marjoram", "thyme", "basil"]),
  F(["thyme", "rosemary"], ["oregano", "rosemary", "thyme"]),
  F(["black pepper", "ground black pepper"], ["white pepper", "lemon pepper"]),
  F(["paprika", "chili powder"], ["smoked paprika", "chili powder", "paprika"]),
  F(["cumin", "ground cumin"], ["ground coriander", "chili powder"]),
  F(["crushed red pepper", "red pepper flake", "ground red pepper", "cayenne", "cayenne pepper"], ["cayenne pepper", "red pepper flakes", "chili powder"]),
];

/** Words after the food that describe a portion ("garlic cloves", "basil leaves"). */
const PORTION = new Set(["clove", "leaf", "sprig", "stalk", "slice", "half", "floret", "rib", "head", "bunch", "piece"]);

function singular(w: string): string {
  if (w === "leaves") return "leaf";
  if (w === "halves") return "half";
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 4 && /(oes|ches|shes|sses)$/.test(w)) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !/(ss|us)$/.test(w)) return w.slice(0, -1);
  return w;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/).filter(Boolean).map(singular);

export interface FamilyMatch {
  /** The words of the ingredient name that identified it. */
  phrase: string;
  options: string[];
  inSteps: string[];
}

/** The family an ingredient belongs to (the longest wording that ends its name), or null. */
export function familyOf(ingredientName: string): FamilyMatch | null {
  let name = words(ingredientName);
  while (name.length > 1 && PORTION.has(name[name.length - 1])) name = name.slice(0, -1);
  const text = ` ${name.join(" ")}`;

  let best: { family: Family; phrase: string; length: number } | null = null;
  for (const family of FAMILIES) {
    for (const phrase of family.match) {
      const key = words(phrase).join(" ");
      if (text.endsWith(` ${key}`) && (!best || key.length > best.length)) best = { family, phrase, length: key.length };
    }
  }
  if (!best) return null;
  return { phrase: best.phrase, options: best.family.options, inSteps: best.family.inSteps ?? [] };
}

/** Words that do not make it a different food ("penne pasta" is "penne"). */
const FILLER = new Set(["pasta", "cheese", "fresh", "dried"]);
const core = (s: string) => {
  const all = words(s);
  const kept = all.filter((w) => !FILLER.has(w));
  return (kept.length > 0 ? kept : all).join(" ");
};

/** Same food under another spelling or plural ("onions" and "onion"). */
const sameFood = (a: string, b: string) => core(a) === core(b);

/** Swaps for an ingredient that respect the user's allergies and diet, in the family's order. */
export function swapOptionsFor(ingredientName: string, rules: { allergies: string[]; diet?: string | null }): string[] {
  const family = familyOf(ingredientName);
  if (!family) return [];
  return family.options.filter(
    (o) =>
      !sameFood(o, ingredientName) &&
      !sameFood(o, family.phrase) &&
      !ingredientsHaveAllergen([o], rules.allergies) &&
      !violatesDiet({ name: o, category: null }, rules.diet),
  );
}

export interface Line {
  name: string;
  quantity: number;
  unit: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Matches a word or phrase and its plural, as whole words. */
const wordPattern = (term: string) => {
  const parts = term.toLowerCase().split(/\s+/);
  parts[parts.length - 1] = singular(parts[parts.length - 1]);
  return new RegExp(`\\b${escape(parts.join(" "))}(es|s)?\\b`, "gi");
};

/**
 * The recipe with one ingredient replaced: its line in the list, and its mentions in the method.
 * Other ingredients are protected, so swapping "onion" never rewrites "green onions".
 * `grams` is used only when the recipe really measured the original in grams.
 */
export function applySwap(
  recipe: { ingredients: Line[]; steps: string[] },
  original: string,
  replacement: string,
  grams?: number,
): { ingredients: Line[]; steps: string[] } {
  const family = familyOf(original);
  const ingredients = recipe.ingredients.map((l) =>
    l.name.toLowerCase() === original.toLowerCase()
      ? { name: replacement, quantity: l.unit === "g" && grams ? grams : l.quantity, unit: l.unit }
      : l,
  );

  const others = recipe.ingredients
    .map((l) => l.name)
    .filter((n) => n.toLowerCase() !== original.toLowerCase())
    .sort((a, b) => b.length - a.length);
  const terms = [...new Set([original, ...(family ? [family.phrase, ...family.inSteps] : [])])].sort((a, b) => b.length - a.length);

  const steps = recipe.steps.map((step) => {
    const held: string[] = [];
    const hold = (text: string) => `\u0000${held.push(text) - 1}\u0000`;
    let s = step;
    for (const o of others) s = s.replace(wordPattern(o), (m) => hold(m));
    for (const t of terms) s = s.replace(wordPattern(t), () => hold(replacement));
    const out = s.replace(/\u0000(\d+)\u0000/g, (_, i) => held[Number(i)]);
    // "pasta shells" names the same thing twice; keep the replacement once.
    return out.replace(new RegExp(`(${escape(replacement)})(\\s+\\1)+`, "gi"), "$1");
  });
  return { ingredients, steps };
}
