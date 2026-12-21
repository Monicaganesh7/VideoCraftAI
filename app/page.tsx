import Image from 'next/image';
import { ArrowRight, Clapperboard, Lightbulb, ListVideo, Send, Sparkles } from 'lucide-react';
import { Brand, ButtonLink, Card } from '@/ui/primitives';
import concept from '../design/stitch/homepage/images/image_1.png';

const chapters = [
  { icon: Lightbulb, title: 'Imagine it', text: 'Bring a topic, a script or a spark of curiosity.' },
  { icon: ListVideo, title: 'Shape it', text: 'Develop a storyboard with narration and scene visuals.' },
  { icon: Clapperboard, title: 'Bring it to life', text: 'Combine motion, voice and synchronized captions.' },
  { icon: Send, title: 'Share it', text: 'Review, download and prepare your video for Instagram.' }
];

export default function Home() {
  return <div className="public-shell">
    <header className="public-header"><Brand /><nav aria-label="Main navigation"><a href="#how-it-works">How it works</a><ButtonLink href="/sign-in" variant="secondary">Sign in</ButtonLink></nav></header>
    <main id="main-content" tabIndex={-1} className="public-main">
      <section className="hero">
        <div className="hero-copy"><div className="hero-kicker"><Sparkles size={17} aria-hidden="true" /> AI-powered video creation</div>
          <h1>From imagination<br /> to <span>motion.</span></h1>
          <p>Turn your ideas into captivating short-form animated videos with storytelling, motion graphics and natural voice narration.</p>
          <div className="hero-actions"><ButtonLink href="/dashboard" prefetch={false}>Open studio <ArrowRight size={19} aria-hidden="true" /></ButtonLink><ButtonLink href="#how-it-works" variant="secondary">See how it works</ButtonLink></div>
          <small>30, 60 or 90 seconds · Portrait 9:16 · English narration</small>
        </div>
        <div className="hero-visual">
          <div className="concept-frame"><Image src={concept} alt="Illustration of luminous plants in a moonlit conservatory" sizes="(max-width: 700px) 240px, 320px" priority /><div className="concept-caption"><small>CONCEPT ART · 9:16</small><strong>A world of living light</strong></div></div>
          <Card className="floating-idea"><Lightbulb size={20} aria-hidden="true" /><div><small>IDEA</small><p>Why does nature glow?</p></div></Card>
          <Card className="floating-story"><ListVideo size={20} aria-hidden="true" /><div><small>STORYBOARD</small><p>Idea to visual story</p></div></Card>
        </div>
      </section>
      <section id="how-it-works" className="how"><h2>A single creative flow</h2><p>From spark to screen.</p><div className="chapter-grid">
        {chapters.map(({icon: Icon,title,text}) => <Card key={title}><Icon size={27} aria-hidden="true" /><h3>{title}</h3><p>{text}</p></Card>)}
      </div></section>
    </main>
    <footer className="public-footer"><Brand /><span>Turn ideas into motion.</span></footer>
  </div>;
}
