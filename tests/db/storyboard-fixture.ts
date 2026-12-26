import { pilotTopic } from '../../src/storyboards/model.ts';
import { openRouterModel } from '../../src/storyboards/provider.ts';
import type { DraftConfig } from '../../src/projects/draft-model.ts';

export const brief: DraftConfig = {
  topic: pilotTopic, notes: '', script: '', audience: '', category: 'educational', targetSeconds: 30,
  voicePreset: 'indian-english-female', theme: 'clean_light', captionPreset: 'minimal'
};
const scenes = [
  ['Water rises', 'Follow the water as sunlight warms a shallow puddle. Some of it changes into invisible water vapor and rises into the air.', 'sun', 'water', 'Follow the water'],
  ['Clouds form', 'As that moist air rises and cools, some vapor changes back into tiny liquid droplets. Many droplets together make a visible cloud.', 'cloud', 'water', 'moist air rises'],
  ['Rain returns', 'When droplets grow heavy enough, they fall as rain. Water collects again in rivers and puddles, ready for sunlight to start another trip.', 'water', 'landscape', 'droplets grow heavy']
] as const;
export const output = {
  title: 'A Drop’s Round Trip', objective: 'Explain evaporation, condensation and precipitation in order.', warnings: [],
  scenes: scenes.map(([headline, text, first, second, phrase], index) => ({
    id: 'scene-' + (index + 1), purpose: headline, estimatedSeconds: 9, narration: [{ id: 'narration', text }], sourceRefs: [],
    composition: { layout: index === 0 ? 'hook' : 'split', arrangement: 'pair', headline: [headline], tone: 'dark', beats: [
      { id: 'follow', targetId: 'path', cue: { blockId: 'narration', phrase, occurrence: 1 }, durationMs: 650, preset: 'trace' }
    ] },
    visual: { mode: 'vector', objects: [
      { id: 'subject', kind: 'semantic', asset: first },
      { id: 'support', kind: 'semantic', asset: second },
      { id: 'path', kind: 'connector', from: 'subject', to: 'support', style: 'neutral' }
    ] }
  }))
};
export const metadata = {
  data: { id: openRouterModel, endpoints: [{ tag: 'nvidia', status: 0, pricing: { prompt: '0', completion: '0', discount: 0 },
    supported_parameters: ['tools', 'tool_choice', 'max_tokens', 'reasoning'] }] }
};
export const providerOutput = (argumentsJson = JSON.stringify(output), finish_reason = 'tool_calls') => ({
  model: openRouterModel, provider: 'Nvidia', choices: [{ finish_reason, message: { content: null, tool_calls: [
    { type: 'function', function: { name: 'submit_storyboard', arguments: argumentsJson } }
  ] } }], usage: { cost: 0, prompt_tokens: 1000, completion_tokens: 600, total_tokens: 1600 }
});
export const pilotEnv = {
  VIDEOCRAFT_STORYBOARD_MODE: 'live', VIDEOCRAFT_STORYBOARD_PILOT_OWNER_ID: 'owner-test',
  VIDEOCRAFT_STORYBOARD_PILOT_PROJECT_ID: 'project-test', VIDEOCRAFT_STORYBOARD_PILOT_PERMIT: '13e4b4d4-3550-4230-8b63-d2f82747a588',
  OPENROUTER_API_KEY: 'private-mock-key', OPENROUTER_STORYBOARD_MODEL: openRouterModel
};
