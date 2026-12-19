import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { id, artifact } from '../contracts/common.ts';
import { hash } from '../pipeline/hash.ts';

function missing(error: unknown) { return (error as NodeJS.ErrnoException).code === 'ENOENT'; }
async function stat(p: string) {
  try { return await fs.lstat(p); } catch (e) { if (!missing(e)) throw e; }
}
async function directory(p: string) {
  await fs.mkdir(p).catch(e => { if (e.code !== 'EEXIST') throw e; });
  if (!(await fs.lstat(p)).isDirectory()) throw new Error('Unsafe storage directory');
}
export interface ArtifactStore {
  read(name: string): Promise<Buffer>;
  write(name: string, data: string | Buffer): Promise<void>;
  exists(name: string): Promise<boolean>;
  hash(name: string): Promise<string>;
  deleteTemporary(name: string): Promise<void>;
}
export async function withRun<T>(root: string, scope: readonly string[], work: (store: ArtifactStore) => Promise<T>): Promise<T> {
  if (scope.length !== 3) throw new Error('Expected owner, project and version');
  scope.forEach(s => id.parse(s));
  let dir = path.resolve(root);
  await directory(dir);
  for (const part of scope) { dir = path.join(dir, part); await directory(dir); }
  const lock = path.join(dir, '.writer');
  const handle = await fs.open(lock, 'wx').catch(e => { if (e.code === 'EEXIST') throw new Error('Run already locked'); throw e; });
  let active = true;
  async function location(name: string) {
    if (!active) throw new Error('Writer closed');
    if (name !== 'manifest.json') artifact.shape.path.parse(name);
    const parts = name.split('/');
    if (parts.length === 2) { id.parse(parts[1].split('.')[0]); await directory(path.join(dir, parts[0])); }
    const dest = path.join(dir, ...parts);
    const info = await stat(dest);
    if (info && !info.isFile()) throw new Error('Unsafe artifact path');
    return dest;
  }
  const temps = new Set<string>();
  async function deleteTemporary(name: string) {
    if (!active || !temps.has(name)) throw new Error('Unknown temporary file');
    await fs.rm(name, { force: true }); temps.delete(name);
  }
  const store: ArtifactStore = {
    async read(name) { return fs.readFile(await location(name)); },
    async exists(name) { return !!await stat(await location(name)); },
    async hash(name) { return hash(await this.read(name)); },
    deleteTemporary,
    async write(name, data) {
      const dest = await location(name);
      if (name !== 'manifest.json' && await stat(dest)) {
        if (!(await fs.readFile(dest)).equals(Buffer.from(data))) throw new Error('Immutable artifact differs');
        return;
      }
      const temp = dest + '.' + randomUUID() + '.tmp';
      const output = await fs.open(temp, 'wx');
      temps.add(temp);
      try {
        try { await output.writeFile(data); } finally { await output.close(); }
        await fs.rename(temp, dest);
      } finally { await deleteTemporary(temp); }
    }
  };
  try { return await work(store); } finally {
    try { for (const temp of temps) await deleteTemporary(temp); }
    finally { active = false; await handle.close(); await fs.unlink(lock); }
  }
}
