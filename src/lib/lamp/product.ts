// Product data for the lamp product page. Swap these values for the real
// product (name, finishes, prices, specs) — the page and the 3D lamp read from here.

export type FinishId = "zwart" | "messing" | "wit";

export interface Finish {
  id: FinishId;
  label: string;
  name: string;
  price: number;
  swatch: string;
  /** Linen shade colour as sRGB 0–255. */
  shade: [number, number, number];
  /** Physically based material for base, pole and rims. */
  pbr: { color: string; metalness: number; roughness: number; clearcoat: number };
  /** Colours for the simplified 2D lamp (used when WebGL is unavailable). */
  flat: [string, string, string];
  /** How the finish is described to the AI when making the image photorealistic. */
  describe: string;
}

export const FINISHES: Finish[] = [
  {
    id: "zwart",
    label: "Zwart",
    name: "Zwart / naturel linnen",
    price: 249,
    swatch: "linear-gradient(135deg,#4a4b50,#121214)",
    shade: [216, 204, 184],
    pbr: { color: "#1c1c1f", metalness: 0.35, roughness: 0.36, clearcoat: 0.5 },
    flat: ["#55565b", "#0d0d0f", "#2a2b2e"],
    describe: "black powder-coated steel pole and round base with a natural (beige) linen drum shade",
  },
  {
    id: "messing",
    label: "Messing",
    name: "Messing / wit linnen",
    price: 279,
    swatch: "linear-gradient(135deg,#ecd08e,#8c6a2c)",
    shade: [238, 233, 224],
    pbr: { color: "#c9a052", metalness: 1, roughness: 0.24, clearcoat: 0 },
    flat: ["#f0d58f", "#7d5d22", "#c49a4a"],
    describe: "brushed brass pole and round base with an off-white linen drum shade",
  },
  {
    id: "wit",
    label: "Wit",
    name: "Wit / naturel linnen",
    price: 249,
    swatch: "linear-gradient(135deg,#ffffff,#cfccc4)",
    shade: [216, 204, 184],
    pbr: { color: "#efede7", metalness: 0, roughness: 0.45, clearcoat: 0.3 },
    flat: ["#ffffff", "#bdb9b0", "#e9e7e1"],
    describe: "white powder-coated steel pole and round base with a natural (beige) linen drum shade",
  },
];

export const finishById = (id: FinishId): Finish => FINISHES.find((f) => f.id === id) ?? FINISHES[0];

export const LAMP = {
  name: "Halo",
  type: "Vloerlamp met linnen kap",
  /** Real dimensions in metres; the 3D model is built at this scale. */
  height: 1.52,
  lumen: 806,
  specs: [
    ["Hoogte", "152 cm"],
    ["Kap", "Ø 45 × 28 cm, linnen"],
    ["Voet", "Ø 30 cm, gepoedercoat staal"],
    ["Fitting", "E27"],
    ["Lichtbron", "LED 8,5 W · 806 lm · 2200–4000 K"],
    ["Dimbaar", "Ja, voetdimmer in het snoer"],
    ["Snoer", "2,5 m, zwart textiel"],
  ] as const,
};

export function kelvinName(k: number): string {
  if (k < 2500) return "extra warm";
  if (k < 3000) return "warm wit";
  if (k < 3500) return "zacht wit";
  return "neutraal wit";
}

export interface LightingState {
  on: boolean;
  night: boolean;
  dim: number; // 0–1
  kelvin: number;
}

/** Text the AI gets to keep the lamp and lighting faithful when refining the composite. */
export function describeForAi(finish: Finish, light: LightingState): string {
  const lamp = `a 152 cm tall floor lamp with a slim ${finish.describe} (shade 45 cm wide, 28 cm tall, open top and bottom)`;
  const time = light.night
    ? "It is evening: the room is dark apart from this lamp"
    : "It is daytime with natural daylight in the room";
  const lampLight = light.on
    ? `the lamp is switched on at about ${Math.round(light.dim * 100)}% brightness with ${light.kelvin} K (${
        light.kelvin < 3000 ? "warm" : "neutral"
      }) light: the linen shade glows, light washes up the wall above it and down onto the floor`
    : "the lamp is switched off";
  return `${lamp}. ${time}; ${lampLight}.`;
}
