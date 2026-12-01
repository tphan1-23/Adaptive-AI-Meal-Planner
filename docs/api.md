# API reference

All endpoints are Next.js route handlers under `src/app/api/`. The browser only talks to these,
never to Gemini or the database directly.

## Conventions
- **Send the user's date** on every request as `X-Local-Date: YYYY-MM-DD` (the date on their device). The server runs on UTC, so without it
  "today" is wrong for part of every day (in the Americas it turns to tomorrow in the evening, and on Sunday evening to next week). It is used
  only when it is within one day of the UTC date; otherwise, or when missing, the UTC date is used. The web and phone apps send it automatically.

- **Auth:** every endpoint requires a logged-in Supabase session. Two ways to send it: the session **cookie** (web), or
  an `Authorization: Bearer <access token>` header (the Expo phone app, which has no cookies). The token is the
  Supabase access token from `supabase.auth.getSession()`; the server checks it with Supabase on every request, so a
  forged or expired token is `401`. Without a valid login the response is `401 { "error": "Unauthorized" }`. A user only
  ever sees and changes their own data.
- **Errors:** always `{ "error": "message" }`. Validation failures also include `issues` (the zod issue list).
- **Dates:** `YYYY-MM-DD`. A "week" starts on Monday.
- **Bodies:** JSON, with `Content-Type: application/json`.

| Status | Meaning |
| --- | --- |
| 400 | Invalid input (or missing prerequisite, e.g. no equipment saved) |
| 401 | Not logged in |
| 404 | Not found, or it belongs to another user |
| 409 | Onboarding not finished (no profile or calorie target yet) |
| 422 | Nothing matches the filters, or an AI result failed validation. Safe to retry |
| 503 | The AI is unavailable and the feature cannot work without it (see "When the AI is unavailable") |
| 429 | AI rate limit (6 calls per minute per user) or daily AI-recipe limit (10) |

## Allowed values (use these exact strings in forms)

| Field | Values |
| --- | --- |
| `sex` | `male`, `female` |
| `activityLevel` | `sedentary`, `light`, `moderate`, `active`, `very_active` |
| `goal` | `lose`, `maintain`, `gain` |
| `diet` | `vegetarian`, `vegan`, `gluten-free`, `dairy-free` (or `null`) |
| `allergies` | `peanut`, `tree-nut`, `dairy`, `egg`, `gluten`, `soy`, `fish`, `shellfish`, `sesame` |
| `equipment` | `oven`, `stovetop`, `microwave`, `grill`, `slow-cooker`, `pressure-cooker`, `blender`, `food-processor`, `air-fryer`, `stand-mixer`, `rice-cooker`, `steamer` |
| `cuisines` | `vietnamese`, `dominican`, `kazakh`, `russian`, `american`, `italian`, `french`, `asian`, `chinese`, `japanese`, `thai`, `korean`, `indian`, `filipino`, `indonesian`, `malaysian`, `caribbean`, `cuban`, `mexican`, `greek`, `spanish`, `german`, `middle-eastern` |
| `mealType` | `breakfast`, `lunch`, `dinner`, `snack` |

The source of truth is `src/server/db/vocab.ts`.

---

## Profile

### `GET /api/profile`
The logged-in user's profile, or `null` before onboarding.
```json
{ "profile": { "id": "…", "heightCm": 180, "weightKg": 80, "age": 30, "sex": "male",
  "activityLevel": "moderate", "goal": "lose", "goalRateKg": 0.5, "cuisines": ["italian"],
  "diet": "vegetarian", "allergies": ["peanut"], "equipment": ["oven"], "calorieTarget": 2209 } }
```

### `PUT /api/profile`
Save the onboarding answers. Creates or updates the profile and computes the starting `calorieTarget`
(Mifflin-St Jeor TDEE, adjusted for the goal, never below the safety floor). The first save also records the
starting weight.
```json
{ "heightCm": 180, "weightKg": 80, "age": 30, "sex": "male", "activityLevel": "moderate",
  "goal": "lose", "goalRateKg": 0.5,
  "cuisines": ["vietnamese", "italian"], "diet": "vegetarian",
  "allergies": ["peanut"], "equipment": ["oven", "stovetop"] }
```
Limits: `heightCm` 100-250, `weightKg` 30-300, `age` 13-100, `goalRateKg` 0-1 (kg per week, optional).
`cuisines`, `allergies`, `equipment` default to `[]`; `diet` and `goalRateKg` may be `null` or omitted.
Returns `{ "profile": { … } }` (same shape as GET). `400` on invalid input.

**Editing later (settings screen):** send the whole body again with the changed parts. The calorie target is recomputed only
when height, weight, age, sex, activity level, goal or pace changed. Changing only diet, allergies, equipment or cuisines
keeps the current target, including any adjustments from weekly weigh-ins. (Send the profile's current `weightKg`, which weigh-ins keep up to date.)

---

## Weigh-ins

### `GET /api/logs`
The 30 most recent weigh-ins, newest first.
```json
{ "logs": [ { "id": "…", "userId": "…", "weightKg": 79.6, "loggedAt": "2026-11-16T12:00:00.000Z" } ] }
```

### `POST /api/logs`
Save a weigh-in: `{ "weightKg": 79.6 }` (30-300). Returns `201`:
```json
{ "log": { "id": "…", "weightKg": 79.6, "loggedAt": "…" },
  "adjustment": { "newTarget": 2109, "changed": true, "trendKgPerWeek": -0.05,
                  "expectedKgPerWeek": -0.5, "reason": "Weight is trending higher than your goal, so the target was lowered slightly." } }
```
`adjustment` is `null` unless the previous weigh-in was at least 6 days earlier, so the target changes at most
about once a week. When evaluated, the target moves by one 100 kcal step only if the trend is more than 0.2 kg/week off
the goal's pace. It never goes below the safety floor (1500 kcal men, 1200 women).

---

## Weekly plan

An **entry** is one meal in a plan:
```json
{ "id": "…", "date": "2026-11-16", "mealType": "dinner", "position": 0,
  "recipe": { "id": "…", "name": "Pho Bo", "calories": 480, "proteinG": 28, "carbsG": 52, "fatG": 14,
              "tags": ["vietnamese", "asian"], "equipment": ["stovetop"],
              "imageUrl": "https://upload.wikimedia.org/…/500px-Pho.jpg" },
  "converted": false, "modified": false }
```
`imageUrl` is a photo of the dish, or `null` when no photo matches (show an illustration instead). See
[Dish photos](#dish-photos). `recipe.source` is `"dataset"` for Food.com recipes and `"ai"` for a recipe the AI made for this
user: label those "AI-made" so the user knows which content is AI-generated.

### `GET /api/plan?date=YYYY-MM-DD`
The plan for the week containing `date` (default: this week).
```json
{ "plan": { "id": "…", "weekStart": "2026-11-16", "calorieTarget": 2209, "entries": [ /* entries, sorted by date */ ] } }
```
`404` if no plan exists yet (call POST). `400` on a bad date.

### `POST /api/plan`
Plan a week of dinners, one per day. Body (all optional): `{ "date": "2026-11-16", "regenerate": false }`.
Returns the existing plan unless `regenerate` is `true`. Respects allergies and diet, avoids recipes used in the last
3 weeks, and favors the user's cuisines and learned tastes. Does not use the AI.

**If the user changed their allergies or diet since the plan was made** (for example by redoing onboarding), every meal
from today onwards that no longer fits is replaced with a safe one before the plan is returned, by both `POST` and
`GET /api/plan` (same plan id, same days). An AI modification that no longer fits is undone. A meal on a day that has
already passed is only kept if the user logged eating it. So the frontend does not need to regenerate the plan after a profile edit; just read it again.
Errors: `409` onboarding not finished, `422` no recipes match.

### `POST /api/recommendation`
One recipe for one day. Body (all optional): `{ "date", "mealType": "dinner", "extra": false }`.
A day that already has a pick returns it, unless `extra: true`, which adds another. The AI chooses from a shortlist
built in code and falls back to the top-ranked recipe if it is unavailable.
```json
{ "entry": { /* entry */ }, "reason": "Fits your calorie target and you like Italian food.", "fromAi": true }
```
`reason` is `null` when the day already had a pick. `fromAi` is `false` when the fallback was used.

---

### `POST /api/plan/entries`
`{ "date": "2026-11-24", "mealType": "dinner", "recipeId": "…" }` adds that recipe to the day **as another meal**. Nothing is replaced: the
day's other meals, and anything the user logged for them, stay as they are. `mealType` defaults to `dinner`. The recipe must pass the same
allergy, diet and real-ingredient checks as a swap (`422` otherwise). `date` must be within the last 14 days or the next 60 (`400`).
Returns `201 { "entry": { … } }`. Use `POST /api/swap` instead to replace a meal.

## When the AI is unavailable
"Unavailable" means no key, quota or rate limit, overload, network trouble, or no answer in time. Nothing returns a bare server error.

| Feature | What happens | Longest wait |
| --- | --- | --- |
| Plan a week, swap options, shopping list, nutrition, targets | Never use the AI | |
| `/api/swap`, `/api/recommendation` | The best-ranked safe recipe is used, `fromAi: false` | 10 s |
| `/api/substitute` | Same swaps (chosen by code), template sentence. Applying a swap never needs the AI | 6 s |
| `/api/convert` | `200`, `available: false`, original steps, and a `note` with general tips for the chosen appliances. Also the answer when the user is over the AI limit | 25 s |
| `/api/modify` | `503` `{ error, aiUnavailable: true }`; the recipe is unchanged and the message names what still works (ingredient swap, recipe swap). Over the limit: `429` | 35 s |
| `/api/generate` | `503` (down), `429` (limit) or `422` (no valid result), each with `suggestions`: up to 3 existing safe recipes `{ recipeId, name, calories, tags, imageUrl }`, matched to the wish when possible (`matchedWish`). Add one with `POST /api/plan/entries` | 40 s |

Show the `error` text, and when `suggestions` is present offer them as "add one of these instead".

## Accounts and usernames
A username is 3 to 20 letters, numbers or underscores, starting with a letter. It is unique ignoring case. New
passwords need at least 8 characters with a lowercase letter, an uppercase letter and a number.

| Route | Login needed | Body | Returns |
| --- | --- | --- | --- |
| `POST /api/auth/signup` | no | `{ email, password, username }` | `{ signedIn }` (`false`: confirm the email first). 400 rules not met, 409 username taken or email already has an account, 429 too many tries |
| `POST /api/auth/login` | no | `{ username, password }` | `{ ok: true }` and the login cookies. 401 wrong name or password, 403 email not confirmed, 429 too many tries |
| `GET /api/username` | yes | | `{ username }` or `null` |
| `PUT /api/username` | yes | `{ username }` | `{ username }`. 400 not allowed, 409 taken |

Signing in with an email goes straight to Supabase from the app. `/api/auth/login` sets web cookies, so it is not for
the phone app.

## Recipe detail

### `GET /api/entries/:id`
Use this for the recipe page. One of the user's plan entries with the full recipe and their own changes.
```json
{ "entry": { /* entry */ },
  "recipe": { "id": "…", "name": "…", "source": "dataset", "calories": 480, "proteinG": 28, "carbsG": 52, "fatG": 14,
              "ingredients": [ { "name": "garlic", "quantity": 1, "unit": "item" } ],
              "steps": ["…"], "tags": ["…"], "equipment": ["…"], "allergens": ["…"], "diets": ["…"],
              "imageUrl": "https://…" , "isFavorite": false },
  "convertedSteps": [], "convertedForEquipment": [], "modifiedRecipe": null }
```
Note: Food.com ingredients have **no real quantities** (`quantity: 1, unit: "item"`). Show names only for dataset recipes.
`isFavorite` says whether the user saved the recipe (see [Favorites](#favorites)). `convertedForEquipment` lists the
appliances the converted steps were written for.

### `GET /api/recipes?q=&mealType=&minCalories=&maxCalories=&sort=&saved=&offset=&limit=`
Browse every recipe that is safe for the user, one page at a time. All parameters are optional:
`q` (search words in the name or tags), `mealType` (`breakfast`, `lunch`, `dinner`, `snack`), `minCalories`, `maxCalories`,
`sort` (`for-you` is the default: calorie fit for the meal plus learned tastes; `name`; `calories` lightest first),
`saved=true` (only the user's saved recipes), `offset` and `limit` (1-30, default 20). Returns
`{ "recipes": [{ id, name, calories, proteinG, tags, source, imageUrl, isFavorite }], "total", "hasMore", "nextOffset" }`.
Recipes with the user's allergens or outside their diet are never listed (checked in SQL, in code, and on the real ingredient
names of each page). No AI is used. Open one with `GET /api/recipes/:id`; put it on a day with `POST /api/swap { entryId, recipeId }`;
log it as eaten with `POST /api/meal-logs { status: "ad_hoc", recipeId }`.

### `GET /api/recipes/:id`
`{ "recipe": { … } }` (same recipe shape, with `imageUrl` and `isFavorite`). Shared recipes and the user's own AI recipes only, otherwise `404`.
Use it for a saved recipe that is not a plan entry.

### Dish photos
The Food.com dataset has no photos. A recipe is matched to a well-known dish by its name (about 76% of dinner recipes
match one of 68 dishes) and gets a free photo of that dish from Wikipedia / Wikimedia Commons, each under its own free
license, so apps should show a credit (the phone app does, under Settings, About). The photo addresses are stored in
`src/server/recipes/dish-photos.json` and built by `npm run build:dish-photos`, so serving a recipe makes no outside
request. The photo shows the dish, not necessarily this exact recipe.

---

## Favorites

Saved recipes. Saving also records a `favorite` taste signal, once per recipe.

### `GET /api/favorites`
```json
{ "favorites": [ { "id": "…", "name": "Spinach Feta Penne With Pine Nuts", "calories": 824, "proteinG": 27, "carbsG": 88, "fatG": 46,
                   "tags": ["greek"], "imageUrl": "https://…", "savedAt": "2026-11-21T08:00:00.000Z" } ] }
```
Newest first. `id` is the recipe id (open it with `GET /api/recipes/:id`).

### `POST /api/favorites`
`{ "recipeId": "…" }` saves a recipe. `201 { "saved": true, "created": true }`, or `200` with `"created": false` if it was
already saved. `404` for a recipe the user may not see.

### `DELETE /api/favorites`
`{ "recipeId": "…" }` removes it. `{ "saved": false }` (also when it was not saved).

---

## Swap, convert, modify, generate

### `POST /api/swap/options`
`{ "entryId": "…", "request": "no beans" }` (`request` optional) returns up to 3 safe, ranked replacements for that
meal, for the swap sheet. **Read-only**: nothing is changed and the AI is not called (fast, and it does not use the
AI budget). Every option already passed the diet, allergy and ingredient checks.
```json
{ "options": [ { "recipeId": "…", "name": "Lentil and spinach curry", "calories": 610, "proteinG": 28, "tags": ["indian"],
                 "note": "On target for this meal · matches indian dishes you like" } ],
  "matchedRequest": true, "note": null }
```
`note` is set (and `matchedRequest` is `false`) when nothing matched the request and close alternatives are shown.
`404` unknown entry, `422` nothing fits. Send the chosen `recipeId` to `POST /api/swap`.

### `POST /api/swap`
`{ "entryId": "…", "request": "something with chicken", "recipeId": "…" }` replaces that meal with another that fits the user. Clears
any conversion or modification and teaches the preference model.

`recipeId` (optional) is a choice from `/api/swap/options`, or any recipe the user picked (a saved one or one found with
`GET /api/recipes`). That exact recipe is used, with no AI call. A recipe outside the top options is allowed, but only after the
same allergy, diet and real-ingredient checks as everything else; one that is not safe for the user is refused. Either way the
answer is `422` when it can't be used. Without `recipeId`, the AI (or the top-ranked recipe) chooses.
This is how a saved or browsed recipe **replaces** a meal: `POST /api/swap { entryId, recipeId }`. To add it as another meal instead, use `POST /api/plan/entries`.

Replacing means the user is not eating the old meal, so any meal log on that entry (ate it, changed it, skipped) is **removed**. The answer includes
`clearedLog: true` when that happened, so the app can say so.

`request` is optional plain text up to 200 characters, such as `"something with chicken"`, `"Thai noodles"` or
`"lighter, no onions"`. Words after "no", "without" or "avoid" are things to leave out. The new recipe is chosen from
recipes that match the request, always inside the user's diet and allergies, so asking for "chicken" as a vegetarian
never returns real meat. Matching is on recipe names and tags, so vague words like "light" match nothing.

```json
{ "entry": { /* entry */ }, "reason": "It features tofu and has the calorie count closest to the target.",
  "fromAi": true, "matchedRequest": true }
```
`matchedRequest` is `true` when something matched the request, `false` when nothing did (a normal swap was done and
`reason` says nothing matched, and any "no X" words are still honoured), and `null` when no request was sent.
`fromAi` is `false` when the AI was unavailable or over its limit and the best match was used instead.
`404` unknown entry, `422` no other recipe fits.

### `POST /api/substitute`
**Suggest.** `{ "entryId": "…", "ingredient": "onion" }` returns up to 3 swaps for one ingredient of that meal's recipe
(`ingredient` must be one of the recipe's ingredient names, exactly as shown).
```json
{ "ingredient": "onion", "matchedAs": "onion", "amountAssumed": true, "originalGrams": 100,
  "substitutes": [ { "name": "shallot", "quality": "close", "grams": 56, "distance": 0.98,
                     "per100g": { "calories": 72, "proteinG": 2.5, "carbsG": 16.8, "fatG": 0.1 },
                     "note": "Use shallot instead of onion, in about the same amount." } ] }
```
Swaps are foods that cook the same way (pasta for pasta, an onion for another onion-like vegetable), listed best
first. They never contain the user's allergens and stay within their diet. `quality` is `close` or `rough` and
`distance` compares calories and macros (`null`, with `per100g: null`, when we have no nutrition data). `note` is a
ready-to-show sentence (worded by the AI for the first swap when available). `amountAssumed` is `true` when the
recipe gives no gram amount. `matchedAs` is the wording that identified the ingredient. `substitutes` is empty when
there is no sensible swap (for example salt or water). `404` if the ingredient is not in the recipe.

**Apply.** Add `"use": "shallot"` to put a suggestion into the user's copy of the recipe. The ingredient list and
the steps change for this meal only, the shopping list follows, and converted steps are cleared. Returns
`{ "applied": { "from", "to" }, "modified": { … } }`; reload `GET /api/entries/:id` to show it. Several swaps add
up, and `DELETE /api/modify { entryId }` undoes all changes. Calories keep the original number
(`caloriesVerified: false`). `422` if `use` is not one of the swaps offered to this user.

### `POST /api/convert`
`{ "entryId": "…", "equipment": ["air-fryer"] }` adapts the steps to the appliances the user wants to cook with.
`equipment` is optional (one or more of the allowed equipment values); without it the user's saved kitchen is used, and
that needs equipment in the profile (else `400`). This lets the user choose "cook this in the air fryer" even when the
recipe itself tags no equipment.
```json
{ "available": true, "steps": ["…"], "note": "", "cached": false, "equipment": ["air-fryer"] }
```
When the AI is down or fails, `available` is `false` and `steps` are the **original** steps with a `note` to show the
user. A successful conversion is saved on the entry, so asking again returns `cached: true` at no cost.

### `POST /api/modify`
`{ "entryId": "…", "request": "make it vegetarian" }` (`request` 3-200 characters). Creates a version of the recipe
for this user only. Allergies are re-checked and calories recomputed in code.
Returns `{ "entry": { … }, "modified": { /* modified recipe: name, ingredients, steps, calories, … */ } }`.
`422` if it can't be done safely.

### `DELETE /api/modify`
`{ "entryId": "…" }` goes back to the original recipe. Returns `{ "ok": true }`.

### `POST /api/generate`
Build a brand-new AI recipe from the user's tastes. Body (all optional):
`{ "wish": "something spicy with noodles", "date": "2026-11-18", "mealType": "dinner" }`.
Nutrition is computed from ingredient data, not by the AI. The recipe is private to the user. With `date`, it is also
added to that day as an extra. Returns `{ "recipe": { … }, "entry": { … } | null }`.
The AI only proposes ingredients and grams; the server matches every ingredient to the nutrition table, scales the portion in code to
the meal's calorie target when the AI's portion is too big or small, and tries up to 3 times (telling the AI which names could not
be matched) before giving up. `422` if every try fails validation (retry), `429` at the daily limit.

---

## Shopping list

### `GET /api/shopping-list?weekStart=YYYY-MM-DD`
The de-duplicated list for that week's plan. Omit `weekStart` for the most recent plan. Items already ticked stay ticked.
```json
{ "planId": "…", "weekStart": "2026-11-16",
  "items": [ { "id": "…", "name": "garlic", "quantity": 3, "unit": "item", "checked": false, "mealCount": 3,
               "aisle": "produce", "staple": false,
               "usedIn": [ { "mealId": "…", "recipe": "Lasagna", "date": "2026-11-17" } ] } ] }
```
`quantity` for dataset recipes counts how many times the item is needed (placeholder units). `mealCount` is how many
planned meals use it. `404` if the user has no plan.

**Names are cleaned in code** (no AI, `src/server/shopping-list/tidy.ts`): the same product written different ways becomes one
item ("garlic clove", "garlic cloves", "minced garlic" -> "garlic"; "lean ground beef" -> "ground beef"; "basil leaves" ->
"basil"), plural forms are fixed ("chilies" -> "chili"), and combined lines are split ("salt and pepper" -> "salt" and
"black pepper"). Dried and fresh herbs stay separate products, and an allergen such as peanut oil is never merged into plain oil.
Measured on real 7-dinner weeks: 76 items became 61 (56 to buy once pantry basics are set aside), and 56 became 46 (41 to buy).
What remains are mostly genuinely different products; a week of seven different dinners cannot shrink much further, which is why
clients should also offer the by-aisle and by-recipe views.

- `aisle` is one of `produce`, `meat`, `seafood`, `dairy`, `bakery`, `frozen`, `pantry`, `spices`, `other`. Items come back in aisle order.
- `staple` is `true` for things most kitchens already have (salt, black pepper, water, cooking oil, olive oil, sugar, flour). Show
  them apart ("Pantry basics") and leave them out of the "to buy" count.
- `usedIn` lists the meals that need the item, so a client can group **by recipe** instead of by aisle.
- Ticks are remembered by cleaned name and unit. Lists built before names were cleaned lose their old ticks once.

### `PATCH /api/shopping-list`
`{ "itemId": "…", "checked": true }` ticks or unticks an item. Returns `{ "ok": true }`, or `404` if the item isn't theirs.

---

## Meal logs and adherence

Where the user says what they actually ate. This feeds the dashboard's planned-versus-actual charts.

### `POST /api/meal-logs`
Record a meal. `status` decides what else is needed:

| `status` | Needs | Calories stored |
| --- | --- | --- |
| `eaten_as_planned` | `entryId` | the planned meal's (the modified recipe's calories if the user changed it) |
| `skipped` | `entryId` | 0 |
| `modified` | `entryId`, `calories` | what the user sends |
| `ad_hoc` (not in the plan) | `calories` **or** `recipeId`; `date` and `mealType` default to today and dinner; no `entryId` | what the user sends, else the recipe's |

`recipeId` (only with `ad_hoc`) logs a recipe the user ate outside the plan, for example one found with `GET /api/recipes`: its calories and
macros fill in what is not sent, its name becomes the `note`, and it records one positive `eaten` taste signal. `404` if the recipe is
not visible to the user; `400` if `recipeId` is sent with another status.

Optional on any: `proteinG`, `carbsG`, `fatG`, `note` (up to 300 characters). `calories` is 0-5000. For a planned meal the
date and meal type come from the plan entry. A meal cannot be logged for a day after tomorrow.
```json
{ "entryId": "…", "status": "modified", "calories": 950, "note": "added extra rice" }
```
Returns `201`:
```json
{ "log": { "id": "…", "date": "2026-11-18", "mealType": "dinner", "status": "modified", "entryId": "…",
           "recipe": { "id": "…", "name": "Pho Bo" }, "calories": 950, "proteinG": null, "carbsG": null,
           "fatG": null, "note": "added extra rice", "createdAt": "…" } }
```
Logging the same planned meal again **updates** the earlier log (one log per planned meal). Marking a meal `skipped`
also teaches the preference model (a `skip` signal), once, not on every save. `400` invalid input or a future date,
`404` if the entry is not the user's.

### `GET /api/meal-logs?from=YYYY-MM-DD&to=YYYY-MM-DD`
The user's logs, newest first, in the same shape as above. Defaults to the last 28 days, at most 120 days.
`{ "from": "…", "to": "…", "logs": [ { … } ] }`

### `DELETE /api/meal-logs`
`{ "id": "…" }` removes a log (undo). `{ "ok": true }`, or `404` if it is not the user's.

### `GET /api/adherence?from=YYYY-MM-DD&to=YYYY-MM-DD`
Planned versus actual, shaped for charts. Same range rules as above, and the end is never later than today (planned
meals in the future would look like missed meals).
```json
{ "from": "2026-10-24", "to": "2026-11-20",
  "totals": { /* summary, see below */ },
  "days":  [ { "date": "2026-11-18", "plannedMeals": 1, "plannedCalories": 899, "actualCalories": 950,
               "loggedPlannedMeals": 1, "eatenAsPlanned": 0, "modified": 1, "skipped": 0, "adHoc": 0, "loggedDays": 1,
               "plannedCaloriesOnLoggedDays": 899 } ],
  "weeks": [ { "weekStart": "2026-11-16", /* summary fields */ "avgWeightKg": 79.5, "weightChangeKg": -0.5 } ],
  "adherenceVsWeight": { "r": null, "weeks": 1, "note": "Not enough data yet: …" } }
```
A **summary** (in `totals` and every week) has the counts above plus:
- `loggedShare`: planned meals that were logged, 0 to 1 (`null` if nothing was planned)
- `followedRate`: of the planned meals that were logged, the share eaten exactly as planned, 0 to 1 (`null` if none logged)
- `calorieDifferencePerDay`: average actual minus planned calories over days that have a log (positive = ate more).
  Days with no log are left out, so they do not look like undereating.

A day or week with nothing logged has zeros and `null` rates, never `NaN`. Skipped meals count as 0 calories.
`weeks` are Monday-start calendar weeks; `avgWeightKg` is the average of that week's weigh-ins and `weightChangeKg` the
change from the previous week's average (`null` if either week has no weigh-in).
`adherenceVsWeight.r` (-1 to 1) relates how closely the plan was followed to the weekly weight change. It stays `null`
until 3 weeks have both numbers; show the `note` instead. It shows a pattern, not a cause.

Suggested charts: planned vs actual calories per day (bars), `followedRate` per week (line), and `avgWeightKg` per
week next to it.

---

## Preference learning

### `POST /api/signals`
Record how the user reacted to a recipe: `{ "recipeId": "…", "type": "favorite" }`.
`type` is `favorite`, `skip`, `swap_in`, `swap_out` or `rating` (a rating also needs `"value": 1-5`).
Generic dataset tags (`cuisine`, `course`, `30-minutes-or-less`, `vegan`, …) are ignored.
Returns `201 { "updatedTags": { "italian": 0.1, "pasta": 0.1 } }`. `404` if the recipe isn't visible to the user.

### `GET /api/signals`
```json
{ "affinity": { "italian": 0.3, "spicy": -0.1 }, "liked": ["italian"], "disliked": ["spicy"] }
```

### How the planner learns (what is and is not recorded)
The planner keeps one **taste score per tag per user** (for example `italian`, `noodles`, `spicy`), between -1.5 and +1.5.
Every signal on a recipe moves the scores of that recipe's meaningful tags by `strength x 0.1`:

| Signal | Strength | Recorded when |
| --- | --- | --- |
| `favorite` | +1.0 | the user saves a recipe (once per recipe) |
| `swap_in` | +0.4 | the user chooses a replacement meal |
| `eaten` | +0.3 | a planned meal is logged "eaten as planned" for the first time (recorded by the server, not sent by clients) |
| `rating` | -1.0 to +1.0 | the user answers "How was it?" (5 stars = Loved it, 1 = Not for me) |
| `swap_out` | -0.6 | the user swaps a meal away |
| `skip` | -0.8 | a planned meal is logged "skipped" for the first time |

How the scores are used: they nudge the **ranking** of recipes that already passed the allergy, diet and calorie filters
(`score = calorie error - 0.05 x tag scores`), and the user's top liked tags are passed to the AI as context when it chooses a
recipe or writes a new one. The cuisines chosen at onboarding start with a small boost. This is a per-user preference
model, not training of the AI. It never touches safety: allergies and diet are rules in code, not learned. Not recorded:
ad-hoc foods the user logged, ingredient-level likes or dislikes, and anything about time or effort (those tags are ignored as generic).

---

## Typical flows

**First run:** `PUT /api/profile` → `POST /api/plan` → `GET /api/plan` → `GET /api/shopping-list`.

**Recipe page:** `GET /api/entries/:id` → optionally `POST /api/convert` or `POST /api/modify`.

**Weekly check-in:** `POST /api/logs` with the new weight, then re-read `GET /api/profile` for the updated target.

**Logging a day:** `GET /api/plan`, then `POST /api/meal-logs` for each meal (eaten, skipped or changed), plus `ad_hoc` for anything off plan. The dashboard reads `GET /api/adherence`.

**Other food (not in the plan):** `POST /api/meal-logs { "status": "ad_hoc", "calories": 320, "mealType": "snack", "date": "2026-11-21", "note": "Greek yogurt with honey" }`.
`note` (up to 300 characters) says what it was. Read the day back with `GET /api/meal-logs?from=<day>&to=<day>`; the sum of
`calories` (skipped meals count 0) against the target gives "eaten so far".

**Saved recipes:** `POST /api/favorites` when the heart is tapped, `GET /api/favorites` for the list, `GET /api/recipes/:id` to open one.

**Browsing all recipes:** `GET /api/recipes` for the searchable list, `GET /api/recipes/:id` to open one, then `POST /api/swap { entryId, recipeId }` to put it on a day or `POST /api/meal-logs { status: "ad_hoc", recipeId }` to log it as eaten.

---

## Account

### `DELETE /api/account`
`{ "confirm": "DELETE", "password": "…" }` permanently deletes the signed-in user's data (profile, plans, weigh-ins, logs,
signals, favorites, shopping items, private recipes) and then their login. The current password is required, so a stolen
access token alone cannot delete an account: `403` for a wrong password, `400` without `confirm: "DELETE"`. There is no
undo. Changing the password is done in the app with the Supabase client (`auth.updateUser`), not through this API.

## Not built yet

- Real ingredient quantities for dataset recipes.
