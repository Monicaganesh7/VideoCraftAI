const ideaPrefix = 'videocraft:unsaved-idea:';
const brainstormPrefix = 'videocraft:brainstorm-pending:';
const storyboardPrefix = 'videocraft:unsaved-storyboard:';

export const ideaRecoveryKey = (ownerId: string, projectId: string) => `${ideaPrefix}${ownerId}:${projectId}`;
export const brainstormRecoveryKey = (ownerId: string, projectId: string) => `${brainstormPrefix}${ownerId}:${projectId}`;
export const storyboardRecoveryKey = (ownerId: string, projectId: string) => `${storyboardPrefix}${ownerId}:${projectId}`;

export function purgeIdeaRecovery(keepOwner?: string) {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      const prefix = [ideaPrefix, brainstormPrefix, storyboardPrefix].find(value => key?.startsWith(value));
      if (key && prefix && (!keepOwner || !key.startsWith(`${prefix}${keepOwner}:`))) {
        sessionStorage.removeItem(key);
      }
    }
  } catch { /* Browser storage is optional. */ }
}
