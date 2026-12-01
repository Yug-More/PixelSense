import { controls, limits, neutral, setAdjustment, type Recipe } from './adjustments';

export type SavedPreset = { name: string; recipe: Recipe };

export const presetStorageKey = 'pixelsense.presets.v1';
export const maxPresets = 20;
export const maxPresetName = 40;
export const maxRecipeBytes = 16_384;

function readRecipe(value: unknown, legacy = false): Recipe {
  if (!value || typeof value !== 'object') throw new Error('This file has no adjustment settings.');
  const fields = value as Record<string, unknown>;
  let recipe = neutral;
  for (const control of controls) {
    const setting = fields[control];
    if (setting === undefined && legacy) continue;
    if (typeof setting !== 'number' || !Number.isFinite(setting) || Math.abs(setting) > limits[control]) {
      throw new Error('This file contains an invalid adjustment.');
    }
    recipe = setAdjustment(recipe, control, Math.round(setting * 100) / 100);
  }
  return recipe;
}

export function encodeRecipe(recipe: Recipe) {
  return JSON.stringify({ format: 'pixelsense-recipe', version: 2, adjustments: recipe }, null, 2);
}

export function decodeRecipe(json: string): Recipe {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('Choose a valid PixelSense recipe JSON file.');
  }
  const header = data as { format?: unknown; version?: unknown; adjustments?: unknown } | null;
  if (header?.format !== 'pixelsense-recipe' || ![1, 2].includes(header.version as number)) {
    throw new Error('This recipe format or version is unsupported.');
  }
  const oldRecipe = readRecipe(header.adjustments, header.version === 1);
  // Version 1 contains four sliders. Version 2 adds tonal and color controls.
  const values = header.adjustments as Record<string, unknown>;
  if (header.version === 1) return oldRecipe;
  let recipe = oldRecipe;
  for (const control of controls) {
    const value = values[control];
    if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > limits[control]) {
      throw new Error('This file contains an invalid adjustment.');
    }
    recipe = setAdjustment(recipe, control, Math.round(value * 100) / 100);
  }
  return recipe;
}

export function readPresets(storage: Pick<Storage, 'getItem'>): SavedPreset[] {
  const list: unknown = JSON.parse(storage.getItem(presetStorageKey) ?? '[]');
  if (!Array.isArray(list)) return [];
  return list.slice(0, maxPresets).flatMap(item => {
    const name = item?.name;
    if (typeof name !== 'string' || !name.trim() || name.length > maxPresetName) return [];
    try {
      return [{ name, recipe: readRecipe(item.recipe) }];
    } catch {
      return [];
    }
  });
}
