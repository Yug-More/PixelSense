export const limits = {
  exposure: 2, contrast: 0.5, highlights: 1, shadows: 1, saturation: 1, vibrance: 1, warmth: 1, tint: 1,
} as const;

export type Control = keyof typeof limits;
export type Recipe = Readonly<Record<Control, number>>;
export type EnhancementMode = 'Smart Auto' | 'Portrait' | 'Landscape' | 'Low Light' | 'Cinematic' | 'Natural';

export const controls = Object.keys(limits) as Control[];
export const neutral: Recipe = {
  exposure: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, vibrance: 0, warmth: 0, tint: 0,
};

const luma = (red: number, green: number, blue: number) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;
const exposureCurve = 1.15;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 100) / 100;

export function setAdjustment(recipe: Recipe, control: Control, value: number): Recipe {
  const limit = limits[control];
  return { ...recipe, [control]: Number.isFinite(value) ? clamp(value, -limit, limit) : 0 };
}

export function scaleRecipe(recipe: Recipe, strength: number): Recipe {
  const amount = Number.isFinite(strength) ? clamp(strength, 0, 1) : 0;
  const scale = (value: number) => round(value * amount);
  return Object.fromEntries(controls.map(control => [control, scale(recipe[control])])) as unknown as Recipe;
}

function percentile(histogram: number[], total: number, fraction: number) {
  let accumulated = 0;
  for (const [intensity, weight] of histogram.entries()) {
    accumulated += weight;
    if (accumulated >= total * fraction) return intensity / 255;
  }
  return 1;
}

export type ImageAnalysis = {
  brightness: number; contrast: number; saturation: number; midtone: number; p10: number; p90: number;
  dynamicRange: number; shadowClipping: number; highlightClipping: number; warmCast: number; tintCast: number;
  sharpness: number;
};

export function analyzePixels(pixels: Uint8ClampedArray, imageWidth = 0): ImageAnalysis | null {
  const histogram = Array<number>(256).fill(0);
  let brightness = 0; let saturation = 0; let total = 0;
  let castWeight = 0; let warmCast = 0; let tintCast = 0; let shadowClipping = 0; let highlightClipping = 0;
  let gradient = 0; let gradientSamples = 0;
  const width = imageWidth || (pixels.length % 4 === 0 ? Math.floor(Math.sqrt(pixels.length / 4)) : 0);
  for (let i = 0; i < pixels.length; i += 4) {
    const weight = pixels[i + 3] / 255;
    if (!weight) continue;
    const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2];
    const intensity = luma(red, green, blue);
    histogram[Math.round(intensity)] += weight;
    brightness += intensity / 255 * weight;
    const highest = Math.max(red, green, blue), lowest = Math.min(red, green, blue);
    const chroma = highest ? (highest - lowest) / highest : 0;
    saturation += chroma * weight;
    if (intensity <= 4) shadowClipping += weight;
    if (intensity >= 251) highlightClipping += weight;
    if (intensity >= 32 && intensity <= 232 && chroma <= 0.26
        && green >= Math.min(red, blue) - 4 && green <= Math.max(red, blue) + 4) {
      const confidence = weight * (1 - chroma);
      warmCast += (red - blue) * confidence;
      tintCast += (green - (red + blue) / 2) * confidence;
      castWeight += confidence;
    }
    // A small horizontal neighbor sample gives a reproducible edge-energy sharpness estimate.
    if (width > 1 && i / 4 % width < width - 1 && i + 7 < pixels.length) {
      const next = i + 4;
      if (pixels[next + 3]) { gradient += Math.abs(intensity - luma(pixels[next], pixels[next + 1], pixels[next + 2])) * weight; gradientSamples += weight; }
    }
    total += weight;
  }
  if (!total) return null;
  const p10 = percentile(histogram, total, 0.10), p90 = percentile(histogram, total, 0.90);
  return {
    brightness: brightness / total, contrast: percentile(histogram, total, 0.95) - percentile(histogram, total, 0.05),
    saturation: saturation / total, midtone: percentile(histogram, total, 0.5), p10, p90,
    dynamicRange: p90 - p10, shadowClipping: shadowClipping / total, highlightClipping: highlightClipping / total,
    warmCast: castWeight >= total * 0.12 ? warmCast / castWeight : 0,
    tintCast: castWeight >= total * 0.12 ? tintCast / castWeight : 0,
    sharpness: gradientSamples ? gradient / gradientSamples / 255 : 0,
  };
}

export function recommendAdjustment(pixels: Uint8ClampedArray, mode: EnhancementMode = 'Smart Auto', imageWidth = 0): Recipe {
  const stats = analyzePixels(pixels, imageWidth);
  if (!stats) return neutral;
  const { brightness, saturation, midtone } = stats;
  const typicalTone = 0.7 * midtone + 0.3 * brightness;
  const target = mode === 'Natural' || mode === 'Portrait' ? 0.44 : mode === 'Low Light' ? 0.5 : 0.47;
  const darkBoost = typicalTone > 0 && typicalTone < (mode === 'Natural' ? 0.34 : 0.43)
    ? clamp(exposureCurve * Math.log2(target * (1 - typicalTone) / (typicalTone * (1 - target))), 0, mode === 'Natural' ? 0.85 : 2)
    : 0;
  const brightCut = clamp((brightness - (mode === 'Natural' ? 0.79 : 0.72)) * 1.6, 0, 0.65);
  let exposure = round(darkBoost - brightCut);
  const lowContrast = clamp((0.38 - stats.dynamicRange) * 0.65, 0, 0.22);
  let contrast = round(lowContrast * clamp(stats.dynamicRange / 0.12, 0, 1));
  let shadows = stats.shadowClipping > 0.95 ? 0
    : round(clamp((0.20 - stats.p10) * (mode === 'Low Light' ? 1.5 : 0.85), 0, mode === 'Portrait' ? 0.28 : 0.55));
  const highlights = round(stats.highlightClipping > 0.03 || stats.p90 < 0.84 ? 0 : clamp((stats.p90 - 0.84) * -2, -0.32, 0));
  const revealed = exposure ? analyzePixels(adjustPixels(pixels, { ...neutral, exposure }), imageWidth) ?? stats : stats;
  let warmth = round(Math.abs(revealed.warmCast) >= 3 ? clamp(-revealed.warmCast / 46, -0.35, 0.35) : 0);
  let tint = round(Math.abs(revealed.tintCast) >= 3 ? clamp(-revealed.tintCast / 52, -0.25, 0.25) : 0);
  let vibrance = round(saturation > 0.02 && saturation < 0.28 ? clamp((0.28 - saturation) * 0.65, 0, 0.22) : 0);
  let colorSaturation = round(saturation > 0.68 ? -clamp((saturation - 0.68) * 0.5, 0, 0.12) : 0);

  if (mode === 'Natural' || mode === 'Portrait') { contrast = round(contrast * 0.55); shadows = round(shadows * 0.5); vibrance = round(vibrance * 0.45); }
  if (mode === 'Landscape') { contrast = round(Math.min(0.24, contrast + 0.07)); shadows = round(Math.min(0.6, shadows + 0.08)); vibrance = round(Math.min(0.3, vibrance + 0.12)); }
  if (mode === 'Low Light') { exposure = round(Math.min(2, exposure + 0.18)); shadows = round(Math.min(0.65, shadows + 0.12)); vibrance = round(vibrance * 0.55); }
  if (mode === 'Cinematic') { exposure = round(clamp(exposure - 0.12, -0.6, 1.8)); contrast = round(Math.min(0.3, contrast + 0.12)); colorSaturation = round(Math.min(0, colorSaturation - 0.12)); warmth = round(clamp(warmth - 0.08, -0.4, 0.3)); }
  if (mode === 'Natural' && brightness > 0.35 && brightness < 0.68 && stats.dynamicRange > 0.3) {
    exposure = round(exposure * 0.5); shadows = round(shadows * 0.5);
  }
  return { ...neutral, exposure, contrast, highlights, shadows, warmth, tint, vibrance, saturation: colorSaturation };
}

const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// One immutable, ordered transformation pipeline is shared by previews and exports.
export function adjustPixels(source: Uint8ClampedArray, recipe: Recipe) {
  const result = new Uint8ClampedArray(source);
  if (controls.every(control => recipe[control] === 0)) return result;
  const gain = 2 ** (recipe.exposure / exposureCurve);
  const warmth = recipe.warmth * 26, tint = recipe.tint * 20;
  const contrast = 1 + recipe.contrast;
  for (let i = 0; i < source.length; i += 4) {
    if (!source[i + 3]) continue;
    const red0 = source[i], green0 = source[i + 1], blue0 = source[i + 2];
    const peak = Math.max(red0, green0, blue0);
    const pixelGain = gain > 1 ? gain / (1 + (gain - 1) * peak / 255) : gain;
    const level = luma(red0, green0, blue0) / 255;
    const shadowMask = 1 - smooth((level - 0.03) / 0.52);
    const highlightMask = smooth((level - 0.46) / 0.52);
    const localLift = recipe.shadows * 62 * shadowMask;
    const highlightAdjustment = recipe.highlights * 52 * highlightMask;
    const temperature = warmth * 4 * level * (1 - level);
    const red = (red0 * pixelGain + localLift + highlightAdjustment + temperature + tint) * contrast + 127.5 * (1 - contrast);
    const green = (green0 * pixelGain + localLift + highlightAdjustment) * contrast + 127.5 * (1 - contrast) - tint * 0.35;
    const blue = (blue0 * pixelGain + localLift + highlightAdjustment - temperature + tint) * contrast + 127.5 * (1 - contrast);
    const gray = luma(red, green, blue);
    const chromaScale = 1 + recipe.saturation;
    const chroma = 1 + recipe.vibrance * (1 - clamp(Math.max(red, green, blue) - Math.min(red, green, blue), 0, 255) / 255);
    const saturation = chromaScale * chroma;
    result[i] = gray + (red - gray) * saturation;
    result[i + 1] = gray + (green - gray) * saturation;
    result[i + 2] = gray + (blue - gray) * saturation;
  }
  return result;
}

export function explainEnhancement(before: ImageAnalysis | null, after: ImageAnalysis | null, recipe: Recipe, mode: EnhancementMode) {
  if (!before || !after) return `${mode} could not analyze visible pixels.`;
  const notes: string[] = [];
  if (recipe.exposure > 0.05) notes.push(`lifted exposure by ${recipe.exposure.toFixed(2)} EV`);
  if (recipe.exposure < -0.05) notes.push(`lowered exposure by ${Math.abs(recipe.exposure).toFixed(2)} EV`);
  if (recipe.shadows > 0.05) notes.push(`opened shadows by ${Math.round(recipe.shadows * 100)}%`);
  if (recipe.highlights < -0.05) notes.push(`pulled highlights by ${Math.round(Math.abs(recipe.highlights) * 100)}%`);
  if (recipe.warmth > 0.04) notes.push('reduced a measured cool cast');
  if (recipe.warmth < -0.04) notes.push('reduced a measured warm cast');
  if (recipe.tint) notes.push('balanced the measured green–magenta tint');
  if (recipe.contrast > 0.04) notes.push('added contrast to the limited tonal range');
  if (recipe.vibrance > 0.04) notes.push('lifted muted colors while protecting vivid colors');
  if (!notes.length) notes.push('kept the edit subtle because the measured tones are already balanced');
  return `${mode}: ${notes.join('; ')}. Brightness ${Math.round(before.brightness * 100)}% → ${Math.round(after.brightness * 100)}%; dynamic range ${Math.round(before.dynamicRange * 100)}% → ${Math.round(after.dynamicRange * 100)}%.`;
}
