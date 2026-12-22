import type { z } from 'zod';
import type { voicePreset } from './input-options.ts';

export type NarrationPreset = z.infer<typeof voicePreset>;
export const narrationAccent = 'Indian English' as const;

// The keys are persisted compatibility IDs. They do not describe the accent.
export const narrationVoices = {
  'indian-english-male': { name: 'Rohan', gender: 'male' },
  'indian-english-female': { name: 'Meera', gender: 'female' }
} as const satisfies Record<NarrationPreset, { name: string; gender: string }>;

export function narrationLabel(preset: NarrationPreset) {
  const { name, gender } = narrationVoices[preset];
  return `${name} · ${narrationAccent} · ${gender}`;
}
