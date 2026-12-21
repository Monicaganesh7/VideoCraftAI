import { z } from 'zod';

export const targetSeconds = z.union([z.literal(30), z.literal(60), z.literal(90)]);
export const voicePreset = z.enum(['indian-english-male', 'indian-english-female']);
export const captionPreset = z.enum(['minimal', 'bold', 'highlighted']);
