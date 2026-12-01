import { expect, it } from 'vitest';
import { neutral } from './adjustments';
import { decodeRecipe, encodeRecipe, readPresets } from './recipes';

it('round trips adjustments without placing image data in the recipe', () => {
  const recipe = { ...neutral, exposure: 1.35, warmth: -0.4 };
  expect(decodeRecipe(encodeRecipe(recipe))).toEqual(recipe);
  expect(Object.keys(JSON.parse(encodeRecipe(recipe)))).toEqual(['format', 'version', 'adjustments']);
});

it('rejects malformed JSON, unknown versions, and out-of-range values', () => {
  expect(() => decodeRecipe('{')).toThrow('valid');
  expect(() => decodeRecipe(encodeRecipe(neutral).replace('"version": 2', '"version": 3'))).toThrow('unsupported');
  expect(() => decodeRecipe(encodeRecipe({ ...neutral, exposure: 9 }))).toThrow('invalid');
});

it('imports version 1 recipes with neutral defaults for new controls', () => {
  const v1 = JSON.stringify({ format: 'pixelsense-recipe', version: 1, adjustments: { exposure: 0.5, contrast: 0, saturation: 0, warmth: -0.2 } });
  expect(decodeRecipe(v1)).toEqual({ ...neutral, exposure: 0.5, warmth: -0.2 });
});

it('retains valid local presets alongside corrupted entries', () => {
  const valid = { name: 'My edit', recipe: neutral };
  const text = JSON.stringify([null, { name: 'Broken', recipe: {} }, valid]);
  expect(readPresets({ getItem: () => text })).toEqual([valid]);
});
