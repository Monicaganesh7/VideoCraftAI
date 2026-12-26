import { useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import type { Scene } from '../../src/contracts/plan';
import { Button, Card, Field } from './primitives';

type Composition = NonNullable<Scene['composition']>;
type Beat = Composition['beats'][number];
type ObjectItem = Scene['visual']['objects'][number];

function motionOptions(scene: Scene) {
  return scene.visual.objects.flatMap(object => {
    const label = object.kind === 'label' ? object.text : object.kind === 'semantic'
      ? object.label ?? object.asset : object.kind === 'connector' ? object.text ?? object.id : object.id;
    const choices: { preset: 'focus' | 'activate' | 'trace'; targetId: string; label: string }[] = [];
    if (scene.visual.mode === 'vector' || object.kind === 'label')
      choices.push({ preset: 'focus', targetId: object.id, label: 'Focus · ' + label });
    if (object.kind === 'connector') choices.push({ preset: 'trace', targetId: object.id, label: 'Trace · ' + label });
    if (object.kind === 'semantic') choices.push({ preset: 'activate', targetId: object.id, label: 'Activate · ' + label });
    return choices;
  });
}

function MotionEditor({ scene, beat, index, change }: {
  scene: Scene; beat: Beat; index: number; change: (beat: Beat) => void;
}) {
  const options = motionOptions(scene);
  const active = options.findIndex(option => option.preset === beat.preset && option.targetId === beat.targetId);
  const id = 'beat-' + index;
  const cue = beat.cue;
  const block = scene.narration.find(item => item.id === cue.blockId)!;
  const unresolved = !cue.phrase.trim() || block.text.split(cue.phrase).length <= cue.occurrence;
  return <fieldset className="scene-motion">
    <legend>Motion {index + 1}</legend>
    <Field id={id} label="Action and target">
      <select id={id} className="input" value={active} onChange={event => {
        const option = options[Number(event.target.value)];
        if (option) change({ id: beat.id, cue, durationMs: beat.durationMs, preset: option.preset, targetId: option.targetId });
      }}>
        {active < 0 && <option value="-1">{beat.preset} · {beat.targetId}</option>}
        {options.map((option, n) => <option key={option.preset + option.targetId} value={n}>{option.label}</option>)}
      </select>
    </Field>
    {scene.narration.length > 1 && <Field id={id + '-block'} label="Narration block">
      <select className="input" id={id + '-block'} value={cue.blockId}
        onChange={event => change({ ...beat, cue: { ...cue, blockId: event.target.value } })}>
        {scene.narration.map((item, n) => <option key={item.id} value={item.id}>Block {n + 1}</option>)}
      </select>
    </Field>}
    <Field id={id + '-cue'} label="Cue phrase">
      <input className="input" id={id + '-cue'} maxLength={500} value={cue.phrase} aria-invalid={unresolved}
        aria-describedby={unresolved ? id + '-issue' : undefined}
        onChange={event => change({ ...beat, cue: { ...cue, phrase: event.target.value } })} />
      {unresolved && <small id={id + '-issue'} role="alert">Use an exact phrase from the narration at this occurrence.</small>}
    </Field>
    <div className="scene-pair">
      <Field id={id + '-occurrence'} label="Occurrence">
        <input className="input" id={id + '-occurrence'} type="number" min={1} max={2000} value={cue.occurrence}
          onChange={event => change({ ...beat, cue: { ...cue, occurrence: event.target.valueAsNumber || 1 } })} />
      </Field>
      <Field id={id + '-duration'} label="Duration (ms)">
        <input className="input" id={id + '-duration'} type="number" min={200} max={4000} step={50} value={beat.durationMs}
          onChange={event => change({ ...beat, durationMs: event.target.valueAsNumber || 200 })} />
      </Field>
    </div>
  </fieldset>;
}

export function SceneEditor({ scene, index, count, start, update, move, remove, disabled }: {
  scene: Scene; index: number; count: number; start: number; update: (scene: Scene) => void;
  move: (index: number) => void; remove: () => void; disabled: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const composition = scene.composition;
  const changeComposition = (changes: Partial<Composition>) => {
    if (!composition) return;
    const next = { ...composition, ...changes };
    if (!next.camera) delete next.camera;
    if (!next.transition) delete next.transition;
    update({ ...scene, composition: next });
  };
  function changeObject(item: ObjectItem) {
    const objects = scene.visual.objects.map(object => object.id === item.id ? item : object);
    update({ ...scene, visual: { ...scene.visual, objects } as Scene['visual'] });
  }
  return <Card className="storyboard-panel scene-editor">
    <fieldset disabled={disabled}>
      <div className="scene-heading">
        <div><small className="accent">Scene {index + 1} · {start}–{start + scene.estimatedSeconds}s</small>
          <h3>{scene.purpose}</h3></div>
        <Button variant="quiet" disabled={count === 1} onClick={() => setConfirm(true)}>
          <Trash2 size={16} aria-hidden="true" /> Delete
        </Button>
      </div>
      <div className="storyboard-actions">
        <Button variant="secondary" disabled={index === 0} onClick={() => move(index - 1)}>
          <ArrowUp size={16} aria-hidden="true" /> Move up</Button>
        <Button variant="secondary" disabled={index === count - 1} onClick={() => move(index + 1)}>
          <ArrowDown size={16} aria-hidden="true" /> Move down</Button>
      </div>
      {confirm && <div className="scene-confirm" role="group" aria-label="Confirm removal">
        <p>Remove this scene from the working draft?</p>
        <div className="storyboard-actions">
          <Button variant="secondary" onClick={() => setConfirm(false)}>Keep scene</Button>
          <Button onClick={remove}>Remove scene</Button>
        </div>
      </div>}
      {count === 1 && <small>Keep at least one scene.</small>}
      {scene.narration.map((block, n) => <Field key={block.id} id={'narration-' + n}
        label={scene.narration.length === 1 ? 'Narration script' : 'Narration block ' + (n + 1)}>
        <textarea id={'narration-' + n} className="input" rows={5} maxLength={2000} value={block.text}
          aria-invalid={!block.text.trim()} onChange={event => update({ ...scene, narration: scene.narration.map(item =>
            item.id === block.id ? { ...item, text: event.target.value } : item) })} />
        <small>Est. {scene.estimatedSeconds}s · {block.text.length}/2000</small>
      </Field>)}
      {composition && <Field id="scene-headline" label="On-screen text">
        <textarea className="input" rows={2} id="scene-headline" value={composition.headline.join('\n')}
          aria-invalid={composition.headline.length > 2 || composition.headline.some(line => !line.trim() || line.length > 19)}
          onChange={event => changeComposition({ headline: event.target.value.split('\n') })} />
        <small>Up to two lines, 19 characters each.</small>
      </Field>}
      {scene.visual.objects.map((object, n) => {
        const id = 'visual-' + n;
        if (object.kind === 'label') return <Field key={object.id} id={id} label={'Label ' + (n + 1)}>
          <input className="input" id={id} maxLength={scene.composition ? 24 : 160} value={object.text}
            aria-invalid={!object.text.trim()} onChange={event => changeObject({ ...object, text: event.target.value })} />
        </Field>;
        if (object.kind !== 'semantic' && object.kind !== 'connector') return null;
        const semantic = object.kind === 'semantic';
        return <Field key={object.id} id={id} label={semantic ? object.asset.replaceAll('-', ' ') + ' label' : 'Connection label'}>
          <input className="input" id={id} maxLength={semantic ? 26 : 18} value={(semantic ? object.label : object.text) ?? ''}
            onChange={event => {
              const value = event.target.value;
              if (object.kind === 'semantic') {
                const next: typeof object = { ...object, label: value };
                if (!value) delete next.label;
                changeObject(next);
              } else {
                const next: typeof object = { ...object, text: value };
                if (!value) delete next.text;
                changeObject(next);
              }
            }} />
        </Field>;
      })}
      {composition && <details>
        <summary>Appearance and motion</summary>
        <div className="scene-pair">
          <Field id="scene-tone" label="Tone">
            <select className="input" id="scene-tone" value={composition.tone ?? 'dark'}
              onChange={event => changeComposition({ tone: event.target.value === 'light' ? 'light' : 'dark' })}>
              <option value="dark">Dark</option><option value="light">Light</option>
            </select>
          </Field>
          <Field id="scene-layout" label="Layout">
            <select className="input" id="scene-layout" value={composition.layout}
              onChange={event => changeComposition({ layout: event.target.value as Composition['layout'] })}>
              <option value="hook">Hook</option><option value="split">Split</option><option value="detail">Detail</option>
            </select>
          </Field>
        </div>
        <label><input type="checkbox" checked={composition.camera === 'push'}
          onChange={event => changeComposition({ camera: event.target.checked ? 'push' : undefined })} /> Camera push</label>
        {index > 0 && <label><input type="checkbox" checked={composition.transition === 'wipe'}
          onChange={event => changeComposition({ transition: event.target.checked ? 'wipe' : undefined })} /> Wipe transition</label>}
        {composition.beats.map((beat, n) => <MotionEditor key={beat.id} scene={scene} beat={beat} index={n}
          change={value => changeComposition({ beats: composition.beats.map(item => item.id === beat.id ? value : item) })} />)}
      </details>}
    </fieldset>
  </Card>;
}
