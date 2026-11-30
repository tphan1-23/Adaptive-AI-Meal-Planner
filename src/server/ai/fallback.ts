// What the app says without the AI. Everything here is plain code, so it always works.

/** General, cautious cooking tips per appliance, shown when a recipe cannot be converted by the AI. */
const APPLIANCE_TIPS: Record<string, string> = {
  stovetop: "Stovetop: cook in a covered pan over medium heat and stir now and then; add a splash of water if it starts to stick.",
  oven: "Oven: many one-pan dishes can bake covered at about 180 °C / 350 °F; uncover near the end to brown.",
  "air-fryer": "Air fryer: from an oven recipe, lower the temperature by about 15 °C / 25 °F, cut the time by about a fifth and check early.",
  microwave: "Microwave: cover loosely, cook in short bursts, stir between them and let it rest a minute.",
  grill: "Grill: cut into even pieces, oil lightly and turn once; use a pan or foil for anything saucy.",
  "slow-cooker": "Slow cooker: use less liquid than on the stove; about 30 minutes on the stove is 4 to 6 hours on low.",
  "pressure-cooker": "Pressure cooker: always include enough liquid for your model; it cooks much faster than stovetop simmering.",
  "rice-cooker": "Rice cooker: good for grains and one-pot dishes; put grain and liquid at the bottom and quick-cooking items on top.",
  steamer: "Steamer: good for vegetables, fish and dumplings; keep pieces in one layer and the water topped up.",
  blender: "Blender: use it for sauces and soups; let hot liquids cool a little and vent the lid.",
  "food-processor": "Food processor: use it for chopping and dough; pulse so it does not turn to paste.",
  "stand-mixer": "Stand mixer: use it for doughs and batters; the cooking itself stays as written.",
};

export function equipmentTips(equipment: string[]): string {
  return equipment
    .map((e) => APPLIANCE_TIPS[e])
    .filter(Boolean)
    .slice(0, 3)
    .join(" ");
}

export function conversionFallbackNote(equipment: string[]): string {
  const tips = equipmentTips(equipment);
  return `The AI converter is unavailable right now, so the original steps are shown.${tips ? ` General tips: ${tips} Always check that food is cooked through.` : ""}`;
}
