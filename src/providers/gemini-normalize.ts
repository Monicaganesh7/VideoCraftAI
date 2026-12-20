import { z } from 'zod';
import { id } from '../contracts/common.ts';
import { vectorObject } from '../visuals/vector.ts';

type JsonObject = Record<string, unknown>;
type Change = { path: string; operation: 'add' | 'remove' | 'replace'; before?: unknown; after?: unknown; reason: string };
const record = z.record(z.unknown());
const coordinates = z.array(z.number().finite().min(0).max(1000)).max(120);
const pairs = z.array(z.tuple([z.number().finite().min(0).max(1000), z.number().finite().min(0).max(1000)])).min(2).max(60);
const geometryFields: Record<string, string[]> = {
  semantic: ['x','y','size'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'],
  rect: ['x', 'y', 'width', 'height'], line: ['x1', 'y1', 'x2', 'y2', 'width']
};

export function normalizeStoryboard(value: unknown) {
  const draft = record.parse(structuredClone(value));
  const changes: Change[] = [];
  function set(obj: JsonObject, field: string, after: unknown, at: string, reason: string) {
    changes.push({ path: at + '.' + field, operation: Object.hasOwn(obj, field) ? 'replace' : 'add',
      ...(Object.hasOwn(obj, field) ? { before: obj[field] } : {}), after, reason });
    obj[field] = after;
  }
  function remove(obj: JsonObject, field: string, at: string, reason: string) {
    changes.push({ path: at + '.' + field, operation: 'remove', before: obj[field], reason });
    delete obj[field];
  }
  if (!Array.isArray(draft.scenes)) return { draft, changes };
  for (const [sceneIndex, rawScene] of draft.scenes.entries()) {
    const scene = record.parse(rawScene);
    const visual = record.parse(scene.visual);
    if (visual.mode !== 'vector' || !Array.isArray(visual.objects)) continue;
    const at = 'scenes.' + sceneIndex + '.visual.objects';
    const objects = z.array(record).max(60).parse(visual.objects);
    // Keep array order, IDs and all substantive geometry. Only explicitly supported
    // wire-format fields are converted; every other key is checked by strict Zod.
    for (const [index, obj] of objects.entries()) {
      const loc = at + '.' + index;
      const kind = String(obj.kind);
      if (Object.hasOwn(obj, 'geometry')) {
        const geometry = coordinates.parse(obj.geometry);
        if (kind === 'polygon') {
          if (Object.hasOwn(obj, 'points') || geometry.length % 2 !== 0) throw Error('Conflicting polygon geometry at ' + loc);
          set(obj, 'points', Array.from({length: geometry.length / 2}, (_, n) => geometry.slice(n * 2, n * 2 + 2)), loc, 'Decode polygon coordinate pairs');
        } else {
          const fields = geometryFields[kind];
          if (!fields || geometry.length !== fields.length || fields.some(f => Object.hasOwn(obj, f)))
            throw Error('Invalid or conflicting packed geometry at ' + loc);
          fields.forEach((field, n) => set(obj, field, geometry[n], loc, 'Decode shape-specific geometry'));
        }
        remove(obj, 'geometry', loc, 'Packed geometry decoded');
      }
      if (Object.hasOwn(obj, 'points') && ['circle', 'rect', 'line', 'ellipse'].includes(kind)) {
        const points = pairs.parse(obj.points);
        // The legacy schema sometimes emitted the exact boundary landmarks alongside
        // complete primitive geometry. Discard only verified redundant landmarks.
        const expected: unknown[] = kind === 'line' ? [[obj.x1, obj.y1], [obj.x2, obj.y2]]
          : kind === 'rect' ? [[obj.x, obj.y], [Number(obj.x) + Number(obj.width), obj.y],
            [Number(obj.x) + Number(obj.width), Number(obj.y) + Number(obj.height)], [obj.x, Number(obj.y) + Number(obj.height)]]
          : [[Number(obj.cx) - Number(kind === 'circle' ? obj.r : obj.rx), obj.cy],
            [obj.cx, Number(obj.cy) - Number(kind === 'circle' ? obj.r : obj.ry)],
            [Number(obj.cx) + Number(kind === 'circle' ? obj.r : obj.rx), obj.cy],
            [obj.cx, Number(obj.cy) + Number(kind === 'circle' ? obj.r : obj.ry)]];
        if (points.length !== expected.length || new Set(points.map(p => JSON.stringify(p))).size !== expected.length ||
            !points.every(p => expected.some(e => JSON.stringify(e) === JSON.stringify(p))))
          throw Error('Non-redundant points at ' + loc);
        remove(obj, 'points', loc, 'Verified redundant primitive landmarks');
      }
      if (kind === 'line' && !Object.hasOwn(obj, 'width')) set(obj, 'width', 8, loc, 'Default illustration stroke');
      if (['circle', 'ellipse', 'rect', 'polygon', 'path', 'line'].includes(kind) && !Object.hasOwn(obj, 'fillToken')) {
        const backdrop = kind === 'rect' && obj.x === 0 && obj.y === 0 && obj.width === 1000 && obj.height === 1000;
        const tone = record.safeParse(scene.composition);
        const dark = tone.success && tone.data.tone === 'dark';
        const colors = ['accent', 'warm', 'mist', 'secondary', 'deep', 'light'];
        const token = backdrop ? (dark ? 'ink' : 'paper') : kind === 'line' ? (dark ? 'mist' : 'deep') : colors[index % colors.length];
        set(obj, 'fillToken', token, loc, 'Default palette token for unstyled geometry');
      }
    }
    // A shape cannot be an SVG group. Preserve a contiguous, untransformed
    // root shape and its immediate children as siblings in an explicit group.
    // Never repair dangling references, cycles, animated parents or ambiguous order.
    const ids = new Set(objects.map(o => id.parse(o.id)));
    if (ids.size !== objects.length) throw Error('Duplicate visual object IDs');
    const composition = record.safeParse(scene.composition);
    const beats = composition.success && Array.isArray(composition.data.beats) ? composition.data.beats : [];
    const result: JsonObject[] = [];
    for (const [index, obj] of objects.entries()) {
      if (obj.kind === 'group') { result.push(obj); continue; }
      const children = objects.filter(o => o.parentId === obj.id);
      const plane = obj.plane;
      if (!children.length && plane === undefined) { result.push(obj); continue; }
      const loc = at + '.' + index;
      if (obj.parentId !== undefined || obj.transform !== undefined || obj.opacity !== undefined ||
          beats.some(b => record.safeParse(b).data?.targetId === obj.id) ||
          children.some((child, n) => objects[index + n + 1] !== child || child.kind === 'group' || objects.some(o => o.parentId === child.id)))
        throw Error('Ambiguous non-group hierarchy at ' + loc);
      const groupId = id.parse(String(obj.id) + '-group');
      if (ids.has(groupId)) throw Error('Group ID collision at ' + loc);
      ids.add(groupId);
      const group = vectorObject.parse({ id: groupId, kind: 'group', ...(plane === undefined ? {} : { plane }) });
      changes.push({ path: loc, operation: 'add', after: group, reason: 'Insert explicit group before shape to retain layer order and depth plane' });
      result.push(group);
      if (plane !== undefined) remove(obj, 'plane', loc, 'Depth plane belongs to inserted group');
      set(obj, 'parentId', groupId, loc, 'Place shape in explicit group');
      for (const child of children) set(child, 'parentId', groupId, at + '.' + objects.indexOf(child), 'Preserve adjacent child in explicit group');
      result.push(obj);
    }
    visual.objects = result;
    scene.visual = visual;
    draft.scenes[sceneIndex] = scene;
  }
  return { draft, changes };
}
