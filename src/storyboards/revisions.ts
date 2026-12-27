import { z } from 'zod';
import { engineContentSchema } from '../db/records.ts';
import { key } from '../pipeline/hash.ts';
import { pacingIssues, StoryboardValidationError } from './planner.ts';
import type { revisionRequest } from './model.ts';

type Content = z.infer<typeof engineContentSchema>;
export type Revision = Omit<z.infer<typeof revisionRequest>, 'expectedDraftRevision'>;

export function changedScenes(source: Content, result: Content) {
  const before = new Map(source.scenes.map((scene, index) => [scene.id, key({ scene, index })]));
  return result.scenes.filter((scene, index) => before.get(scene.id) !== key({ scene, index })).map(scene => scene.id);
}

// Offline responses exercise the same untrusted-output boundary as a planner.
export type RevisionPlanner = (source: Content, request: Revision, context: readonly {
  role: 'user' | 'assistant';
  text: string;
}[]) => unknown;

export const revisionFixture: RevisionPlanner = (source, request) => {
  const tone = /^(?:use|apply|switch to) (?:a )?(light|dark) (?:tone|style)$/i.exec(request.instruction);
  const replace = /^replace "([^"]+)" with "([^"]+)" in narration$/i.exec(request.instruction);
  if (!tone && !replace) throw new StoryboardValidationError(
    'Which change should I make? Try “Use light tone” or “Replace "old words" with "new words" in narration”.');
  const result = structuredClone(source);
  for (const scene of result.scenes) {
    if (request.sceneId && scene.id !== request.sceneId) continue;
    if (tone && scene.composition) scene.composition.tone = tone[1].toLowerCase() as 'light' | 'dark';
    if (replace) {
      for (const block of scene.narration) block.text = block.text.split(replace[1]).join(replace[2]);
    }
  }
  return result;
};

export function validateRevision(raw: unknown, source: Content, sceneId?: string) {
  const parsed = engineContentSchema.safeParse(raw);
  if (!parsed.success) throw new StoryboardValidationError('Check the requested wording, references and exact cue phrases.');
  const content = parsed.data;
  const { scenes, ...metadata } = content;
  const { scenes: original, ...originalMetadata } = source;
  const changedSceneIds = changedScenes(source, content);
  if (key(metadata) !== key(originalMetadata) || scenes.length !== original.length ||
      scenes.some((scene, index) => scene.id !== original[index].id) ||
      (sceneId && changedSceneIds.some(id => id !== sceneId)))
    throw new StoryboardValidationError('The proposed changes exceeded the requested scope.');
  if (!changedSceneIds.length) throw new StoryboardValidationError('No changes matched. Check the current wording or tone.');
  const issue = pacingIssues(content)[0];
  if (issue) throw new StoryboardValidationError(issue.message);
  return { content, changedSceneIds };
}
