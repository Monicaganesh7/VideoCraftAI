const ideaPrefix = 'videocraft:unsaved-idea:';

export const ideaRecoveryKey = (ownerId: string, projectId: string) => `${ideaPrefix}${ownerId}:${projectId}`;

export function purgeIdeaRecovery(keepOwner?: string) {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(ideaPrefix) && (!keepOwner || !key.startsWith(`${ideaPrefix}${keepOwner}:`))) {
        sessionStorage.removeItem(key);
      }
    }
  } catch { /* Browser storage is optional. */ }
}
