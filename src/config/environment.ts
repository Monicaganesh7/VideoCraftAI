import path from 'node:path';
import { z } from 'zod';
import * as fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';

export function configuration(env: NodeJS.ProcessEnv = process.env) {
  if (!/^v24\./.test(process.version)) throw new Error('P0 requires Node.js 24');
  if ((env.VIDEOCRAFT_MODE ?? 'fixture') !== 'fixture') throw new Error('P0 supports fixture mode only');
  const root = z.string().min(1).max(1000).parse(env.VIDEOCRAFT_RUNS_DIR ?? 'runs');
  return { mode: 'fixture' as const, root: path.resolve(root) };
}
export async function preflight(root: string) {
  // The configured output location is operator-selected; its parent must exist.
  await fs.mkdir(root).catch(e => { if (e.code !== 'EEXIST') throw e; });
  if (!(await fs.lstat(root)).isDirectory()) throw new Error('Invalid output directory');
  const disk = await fs.statfs(root);
  const freeBytes = disk.bavail * disk.bsize;
  if (freeBytes < 1024 * 1024) throw new Error('Fixture output needs 1 MiB of free space');
  const probe = path.join(root, '.preflight-' + randomUUID());
  await fs.writeFile(probe, 'fixture', { flag: 'wx' }); await fs.unlink(probe);
  return { mode: 'fixture', node: process.version, writable: true, freeBytes, providerCalls: 0, renderTooling: 'local Remotion fixture renderer' };
}
