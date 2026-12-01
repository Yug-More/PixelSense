import { limits, neutral, setAdjustment, type Control, type Recipe } from './adjustments';

export const presets: Record<string, Recipe> = {
  Natural: neutral,
  Portrait: { ...neutral, exposure: 0.25, contrast: 0.04, shadows: 0.08, saturation: -0.08, vibrance: 0.08, warmth: 0.08 },
  Vibrant: { ...neutral, exposure: 0.08, contrast: 0.12, vibrance: 0.28, saturation: 0.12 },
  Warm: { ...neutral, exposure: 0.08, contrast: 0.05, vibrance: 0.08, warmth: 0.4 },
  Cool: { ...neutral, highlights: -0.08, warmth: -0.32, tint: 0.04 },
  Cinematic: { ...neutral, exposure: -0.12, contrast: 0.22, highlights: -0.12, shadows: 0.12, saturation: -0.15, warmth: -0.08 },
  'Black & White': { ...neutral, contrast: 0.1, saturation: -1 },
  'Soft Portrait': { ...neutral, exposure: 0.12, contrast: -0.08, highlights: -0.1, shadows: 0.08, vibrance: 0.08 },
};

const phrases: Record<string, [Control, number]> = {
  brighter: ['exposure', 1],
  brighten: ['exposure', 1],
  lighter: ['exposure', 1],
  darker: ['exposure', -1],
  darken: ['exposure', -1],
  warmer: ['warmth', 1],
  'warm up': ['warmth', 1],
  cooler: ['warmth', -1],
  'cool down': ['warmth', -1],
  'more colorful': ['saturation', 1],
  'more vibrant': ['saturation', 1],
  'make the colors more vibrant': ['vibrance', 1],
  'less colorful': ['saturation', -1],
  desaturate: ['saturation', -1],
  'reduce the highlights': ['highlights', -1],
  'brighten the shadows': ['shadows', 1],
  'make the shadows brighter': ['shadows', 1],
  'the shadows brighter': ['shadows', 1],
  'remove the yellow tint': ['warmth', -1],
  'remove yellow tint': ['warmth', -1],
  'make this image warmer': ['warmth', 1],
  'make this image cooler': ['warmth', -1],
};

const nouns: Record<string, Control> = {
  exposure: 'exposure', brightness: 'exposure', contrast: 'contrast',
  warmth: 'warmth', saturation: 'saturation', vibrance: 'vibrance', highlights: 'highlights', shadows: 'shadows',
};

export function interpretInstruction(text: string, current: Recipe): Recipe | null {
  const normalized = text.toLowerCase().replace(/[,.;]/g, ' and ').replace(/[^a-z\s]/g, ' ')
    .replace(/\s+and\s*$/, '').trim();
  if (/^(undo|undo the last edit)$/.test(normalized)) return null;
  const clauses = normalized.replace(/\s+without affecting the highlights/g, '')
    .replace(/\s+without affecting the shadows/g, '')
    .split(/\s+and\s+/);
  const seen = new Map<Control, number>();
  let next = current;

  for (const clause of clauses) {
    const command = clause.replace(/^then\s+/, '').replace(/\s+/g, ' ')
      .replace(/^(please )?(make )?(this photo |this image |the photo |it )?/, '')
      .trim();
    const strength = command.match(/^(slightly|a little bit|a little|a bit|much|a lot) /)?.[1]
      ?? command.match(/ (slightly|a little bit|a little|a bit|much|a lot)$/)?.[1];
    const phrase = strength
      ? command.replace(new RegExp(`(?:^| )${strength.replace(' ', '\\s+')}(?: |$)`), ' ').replace(/\s+/g, ' ').trim()
      : command;
    if (/^reset (?:the )?(exposure|brightness|contrast|warmth|saturation|vibrance|highlights|shadows)$/.test(phrase)) {
      const control = nouns[phrase.split(' ').at(-1)!];
      if (!control || seen.has(control)) return null;
      seen.set(control, 0);
      next = setAdjustment(next, control, 0);
      continue;
    }
    const match = phrase.match(/^(increase|raise|add|boost|more|reduce|lower|decrease|less|brighten) (?:the )?(exposure|brightness|contrast|warmth|saturation|vibrance|highlights|shadows)$/);
    const operation = match
      ? [nouns[match[2]], /^(reduce|lower|decrease|less)$/.test(match[1]) ? -1 : 1] as const
      : Object.hasOwn(phrases, phrase) ? phrases[phrase] : /^(the )?colors more vibrant$/.test(phrase)
        ? ['vibrance', 1] as const : undefined;
    if (!operation) return null;
    const [control, direction] = operation;
    if (seen.has(control) && seen.get(control) !== direction) return null;
    seen.set(control, direction);
    const fraction = strength ? (/^(much|a lot)$/.test(strength) ? 1 : 0.25) : 0.5;
    next = setAdjustment(next, control, Math.round(direction * fraction * limits[control] * 100) / 100);
  }

  return next;
}
