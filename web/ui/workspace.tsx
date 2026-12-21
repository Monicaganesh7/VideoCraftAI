import { Film, Lightbulb, Mic, Sparkles, ListVideo, Upload } from 'lucide-react';
import { Button, Card, EmptyState, Field } from './primitives';
import { ProjectShell, type ProjectStep } from './project-shell';
import type { ProjectView } from '../../src/projects/model';

const choices = {
  category: ['Educational', 'Interesting facts', 'Motivational', 'Storytelling'],
  duration: ['30 seconds', '60 seconds', '90 seconds'],
  theme: ['Clean', 'Dark', 'Vibrant'],
  captions: ['Minimal', 'Bold', 'Highlighted']
};

function ChoiceGroup({ name, label, options }: {name: string; label: string; options: string[]}) {
  return <fieldset className="choice-group"><legend>{label}</legend><div className="choices">
    {options.map((option, index) => <label className="choice" key={option}>
      <input type="radio" name={name} value={option} defaultChecked={index === 0} /><span>{option}</span>
    </label>)}
  </div></fieldset>;
}

function IdeaLayout() {
  return <div className="workspace-grid">
    <Card className="setup-card">
      <h2>Shape your video concept</h2><p>Define your idea, narration and visual direction.</p>
      <div className="setup-fields">
        <Field id="topic" label="Video topic or idea"><textarea id="topic" className="input" rows={3} placeholder="e.g. How coral reefs build underwater cities" /></Field>
        <Field id="notes" label="Supporting notes (optional)"><textarea id="notes" className="input" rows={2} placeholder="Details you want to include" /></Field>
        <Field id="audience" label="Target audience (optional)"><input id="audience" className="input" placeholder="General beginners" /></Field>
        <Field id="script" label="Existing script (optional)"><textarea id="script" className="input" rows={2} placeholder="Paste your script" /></Field>
        <ChoiceGroup name="category" label="Content category" options={choices.category} />
        <ChoiceGroup name="duration" label="Video duration" options={choices.duration} />
        <fieldset className="choice-group"><legend>Voice narration</legend><div className="voice-options">
          {['Indian English female', 'Indian English male'].map(voice => <div className="voice-option" key={voice}><Mic size={18} aria-hidden="true" /><span>{voice}<small>Availability pending verification</small></span></div>)}
        </div></fieldset>
        <ChoiceGroup name="theme" label="Visual theme" options={choices.theme} />
        <ChoiceGroup name="captions" label="Caption preset" options={choices.captions} />
        <div className="action-row"><small>Settings are temporary in this preview.</small><Button disabled><Sparkles size={18} aria-hidden="true" /> Generate storyboard</Button></div>
      </div>
    </Card>
    <Card className="assistant-card"><div className="section-title"><Sparkles size={20} aria-hidden="true" /><h2>Creative assistant</h2></div>
      <p>Explore hooks and creative angles for your story.</p>
      <div className="assistant-empty"><Lightbulb size={32} aria-hidden="true" /><h3>Start with an idea</h3><p>Brainstorming will be available when the planning service is connected.</p></div>
    </Card>
  </div>;
}

const futureSteps = {
  storyboard: { icon: <ListVideo aria-hidden="true" />, title: 'Storyboard', description: 'Review narration, scene visuals and timing here once a storyboard has been generated.' },
  video: { icon: <Film aria-hidden="true" />, title: 'Generate & review', description: 'Preview and review the completed video after storyboard approval and production.' },
  publish: { icon: <Upload aria-hidden="true" />, title: 'Publish', description: 'Download, publish or schedule an approved final video here.' }
};

export function Workspace({ step, project }: {step: ProjectStep; project?: ProjectView}) {
  return <ProjectShell step={step} project={project}>
    {step === 'idea' ? (project ? <EmptyState icon={<Lightbulb size={28} aria-hidden="true" />}
      title="Your project is saved" description="Idea editing will be available in the next milestone." /> : <IdeaLayout />)
      : <EmptyState {...futureSteps[step]} />}
  </ProjectShell>;
}
