'use client';

import { Lightbulb, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { DraftConfig } from '../../src/projects/draft-model';
import { narrationLabel } from '../../src/contracts/narration-voices';
import { Button, Card, Field } from './primitives';

export const ideaLabels = {
  topic: 'Video topic or idea', notes: 'Supporting notes', script: 'Existing script', audience: 'Target audience',
  category: 'Content category', targetSeconds: 'Video duration', voicePreset: 'Voice preference',
  theme: 'Visual theme', captionPreset: 'Caption preset'
} satisfies Record<keyof DraftConfig, string>;

const fields = [
  { name: 'topic', rows: 3, placeholder: 'e.g. How coral reefs build underwater cities' },
  { name: 'notes', rows: 2, placeholder: 'Details you want to include' },
  { name: 'audience', rows: 0, placeholder: 'General beginners' },
  { name: 'script', rows: 2, placeholder: 'Paste your script' }
] as const;

const categories = [
  ['educational', 'Educational'], ['interesting_facts', 'Interesting facts'], ['motivational', 'Motivational'], ['storytelling', 'Storytelling']
] as const;
const durations = [[30, '30 seconds'], [60, '60 seconds'], [90, '90 seconds']] as const;
const voices = [
  ['indian-english-female', narrationLabel('indian-english-female')],
  ['indian-english-male', narrationLabel('indian-english-male')]
] as const;
const themes = [['clean_light', 'Clean'], ['dark', 'Dark'], ['vibrant', 'Vibrant']] as const;
const captions = [['minimal', 'Minimal'], ['bold', 'Bold'], ['highlighted', 'Highlighted']] as const;

function ChoiceGroup<T extends string | number>({ name, options, value, select }: {
  name: keyof DraftConfig; options: readonly (readonly [T, string])[]; value?: T; select?: (value: T) => void;
}) {
  return <fieldset className="choice-group"><legend>{ideaLabels[name]}</legend>
    <div className={name === 'voicePreset' ? 'choices idea-voice-options' : 'choices'}>
      {options.map(([option, label], index) => <label className="choice" key={option}>
        <input type="radio" name={name} value={option} checked={select ? value === option : undefined}
          defaultChecked={select ? undefined : index === 0} onChange={select ? () => select(option) : undefined} />
        <span>{label}</span>
      </label>)}
    </div>
  </fieldset>;
}

export function IdeaForm({ config, edit, feedback, actions, errors, assistant, voicePreviews, storyboardAction }: {
  config?: DraftConfig; edit?: (changes: Partial<DraftConfig>) => void; feedback?: ReactNode; actions?: ReactNode;
  errors?: Partial<Record<keyof DraftConfig, string>>;
  assistant?: ReactNode; voicePreviews?: ReactNode; storyboardAction?: ReactNode;
}) {
  const [panel, setPanel] = useState<'setup' | 'assistant'>('setup');
  return <div className={`workspace-grid ${assistant ? 'interactive-workspace panel-' + panel : ''}`}>
    {assistant && <div className="workspace-mobile-switch" aria-label="Workspace panels"><Button variant={panel === 'setup' ? 'primary' : 'quiet'} aria-pressed={panel === 'setup'} onClick={() => setPanel('setup')}>Video setup</Button><Button variant={panel === 'assistant' ? 'primary' : 'quiet'} aria-pressed={panel === 'assistant'} onClick={() => setPanel('assistant')}>AI assistant</Button></div>}
    <Card className="setup-card">
      <h2>Shape your video concept</h2><p>Define your idea, narration and visual direction.</p>
      {feedback}
      <div className="setup-fields">
        {fields.map(field => {
          const { name, placeholder, rows } = field;
          const input = {
            id: name, className: 'input', placeholder, value: config?.[name],
            'aria-invalid': errors?.[name] ? true : undefined,
            'aria-describedby': errors?.[name] ? name + '-hint' : undefined,
            onChange: edit ? (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              edit({ [name]: event.currentTarget.value }) : undefined
          };
          return <Field key={name} id={name} label={ideaLabels[name] + (name === 'topic' ? '' : ' (optional)')}
            hint={errors?.[name]}>
            {rows ? <textarea {...input} rows={rows} /> : <input {...input} />}
          </Field>;
        })}
        <ChoiceGroup<DraftConfig['category']> name="category" options={categories} value={config?.category} select={edit && (category => edit({ category }))} />
        <ChoiceGroup<DraftConfig['targetSeconds']> name="targetSeconds" options={durations} value={config?.targetSeconds} select={edit && (targetSeconds => edit({ targetSeconds }))} />
        <ChoiceGroup<DraftConfig['voicePreset']> name="voicePreset" options={voices} value={config?.voicePreset} select={edit && (voicePreset => edit({ voicePreset }))} />
        {voicePreviews}
        <ChoiceGroup<DraftConfig['theme']> name="theme" options={themes} value={config?.theme} select={edit && (theme => edit({ theme }))} />
        <ChoiceGroup<DraftConfig['captionPreset']> name="captionPreset" options={captions} value={config?.captionPreset} select={edit && (captionPreset => edit({ captionPreset }))} />
        <div className="action-row">
          {actions ?? <small>Settings are temporary in this preview.</small>}
          {storyboardAction ?? <Button disabled><Sparkles size={18} aria-hidden="true" /> Generate storyboard</Button>}
        </div>
      </div>
    </Card>
    {assistant ?? <Card className="assistant-card"><div className="section-title"><Sparkles size={20} aria-hidden="true" /><h2>Creative assistant</h2></div>
      <p>Explore hooks and creative angles for your story.</p>
      <div className="assistant-empty"><Lightbulb size={32} aria-hidden="true" /><h3>Start with an idea</h3><p>Brainstorming will be available when the planning service is connected.</p></div>
    </Card>}
  </div>;
}
