import React, { type ReactNode } from 'react';
import { AbsoluteFill } from 'remotion';
import type { Scene } from '../contracts/plan.ts';
import type { compileSynthetic } from '../timing/synthetic.ts';
import { motionAt, smooth } from '../visuals/motion.ts';
import { appearance } from '../visuals/appearance.ts';

const palettes = {
  coastal: {
    ink: '#081f33', paper: '#e6f4ea', deep: '#13506b', accent: '#2ba9a0',
    secondary: '#ed895a', warm: '#ffce80', light: '#f9f4dd', mist: '#8bd6c9'
  },
  signal: {
    ink: '#17172f', paper: '#f1eaff', deep: '#3e3070', accent: '#9678f4',
    secondary: '#f38e6f', warm: '#ffc699', light: '#faf1ff', mist: '#89e0d6'
  }
};

export function editorialPalette(scene: Scene) {
  return palettes[scene.artDirection ?? 'coastal'];
}

type Track = ReturnType<typeof compileSynthetic>['scenes'][number];

const layouts = {
  hook: { headlineTop: 212, headlineLeft: 82, headlineWidth: 930, headlineSize: 135, artLeft: -54, artTop: 488, artSize: 1188 },
  split: { headlineTop: 1240, headlineLeft: 88, headlineWidth: 900, headlineSize: 105, artLeft: 27, artTop: 175, artSize: 1026 },
  detail: { headlineTop: 205, headlineLeft: 90, headlineWidth: 890, headlineSize: 116, artLeft: 8, artTop: 466, artSize: 1064 }
};

export function EditorialScene({ scene, track, frame, title, children }: {
  scene: Scene; track: Track; frame: number; title: string; children: ReactNode;
}) {
  const composition = scene.composition!;
  const palette = editorialPalette(scene);
  const layout = composition.arrangement ? {headlineTop:178,headlineLeft:78,headlineWidth:924,headlineSize:118,artLeft:25,artTop:417,artSize:1030} : layouts[composition.layout];
  const light = composition.tone === 'light';
  const progress = smooth((frame - track.start) / Math.max(1, track.end - track.start - 1));
  const camera = composition.camera === 'push' ? progress : 0;
  const serif = scene.artDirection !== 'signal';
  const titleLine = composition.headline.join(' ');
  const kicker = composition.layout === 'hook' || scene.purpose.length > 48 ? title : scene.purpose;
  // Keep the optional line inside the two-line space above the headline.
  const compact = kicker.length > 32;
  return <AbsoluteFill style={{
    overflow: 'hidden',
    background: light
      ? `linear-gradient(157deg, ${palette.paper} 18%, ${palette.mist} 176%)`
      : `linear-gradient(159deg, ${palette.ink} 24%, ${palette.deep} 144%)`,
    color: light ? palette.ink : palette.light
  }}>
    <div style={{
      position: 'absolute', left: layout.artLeft, top: layout.artTop, width: layout.artSize, height: layout.artSize,
      transform: `translateY(${-14 * camera}px) scale(${1 + .035 * camera})`,
      maskImage: composition.arrangement || composition.layout === 'split' ? undefined : 'linear-gradient(black 90%, transparent)'
    }}>{children}</div>
    {kicker !== titleLine && kicker.length <= 100 && <div style={{
      position: 'absolute', left: layout.headlineLeft, top: composition.arrangement ? 102 : 111, right: 93,
      height: 56, alignContent: 'center', font: compact ? '700 23px/1.1 Arial, sans-serif' : '700 26px/1.1 Arial, sans-serif',
      letterSpacing: compact ? 3 : 4, textTransform: 'uppercase', textWrap: 'balance', overflowWrap: 'anywhere',
      ...(kicker.length > 48 ? { fontSize: Math.min(23, 1600 / kicker.length), letterSpacing: 1 } : {})
    }}>{kicker}</div>}
    <h1 aria-label={titleLine} style={{
      position: 'absolute', top: layout.headlineTop, left: layout.headlineLeft, width: layout.headlineWidth,
      margin: 0, fontFamily: serif ? 'Georgia, serif' : 'Arial, sans-serif',
      fontWeight: 700, lineHeight: serif ? .94 : .88, letterSpacing: serif ? '-.071em' : '-.077em'
    }}>
      {composition.headline.map((line, index) => {
        const widthInEm = [...line].reduce((width, letter) =>
          width + (/[MW@%]/.test(letter) ? .92 : /[A-Zmw]/.test(letter) ? .72 : .54), 0);
        const baseSize = Math.min(layout.headlineSize, layout.headlineWidth / widthInEm);
        const offset = index ? 4 : 0;
        const entrance = composition.layout === 'hook' ? 1 : smooth((frame - track.start - offset + 7) / 21);
        return <span key={index} style={{
          display: 'block', whiteSpace: 'nowrap', fontSize: baseSize,
          color: index ? (light ? palette.deep : palette.warm) : undefined,
          opacity: .78 + .22 * entrance, transform: `translateY(${(1 - entrance) * 20}px)`
        }}>{line}</span>;
      })}
    </h1>
  </AbsoluteFill>;
}

export function EditorialCaption({ text,preset='minimal',words,frame=0 }: { text?: string;preset?:'minimal'|'bold'|'highlighted';words?:import('../timing/cues.ts').FrameWord[];frame?:number }) {
  if (!text) return null;
  return <div style={{
    position: 'absolute', left: 96, right: 96, bottom: 172, display: 'flex', justifyContent: 'center',
    font: preset==='bold'?'800 52px/1.18 Arial, sans-serif':'600 54px/1.15 Arial, sans-serif', letterSpacing: '-.025em'
  }}>
    <span style={{
      color: '#fffdf8', background: '#101927', borderRadius: 12,
      padding: '18px 28px', textAlign: 'center', overflowWrap: 'anywhere',maxWidth:'100%'
    }}>{preset==='highlighted'&&words?words.map((word,i)=><React.Fragment key={i}>{i?' ':''}<span style={{color:frame>=word.start&&frame<word.end?'#ffce80':undefined}}>{word.text}</span></React.Fragment>):text}</span>
  </div>;
}

export function ProcessGraphic({ scene, track, frame }: { scene: Scene; track: Track; frame: number }) {
  if (scene.visual.mode !== 'component') return null;
  const palette = editorialPalette(scene);
  const light = scene.composition?.tone === 'light';
  const labels = scene.visual.objects.filter(o => o.kind === 'label');
  const symbols = {
    input: 'M -25 -22 L 21 -22 L 21 22 L -25 22 Z M -14 -7 L 10 -7 M -14 7 L 5 7',
    search: 'M -4 -24 A 20 20 0 1 0 -4 16 A 20 20 0 0 0 -4 -24 Z M 12 12 L 27 27',
    result: 'M -22 0 L -7 15 L 24 -17'
  };
  const nodes = new Map(labels.map((o, index) => [o.id, {
    ...o, x: index % 2 === 0 ? 260 : 700, y: 170 + 650 * index / (labels.length - 1),
    motion: motionAt(o.id, track.beats ?? [], frame),
    state: appearance(o.id, track, frame)
  }]));
  return <svg viewBox="0 0 1000 1000" width="100%" height="100%" role="img" aria-label={scene.purpose}>
    {scene.visual.objects.filter(o => o.kind === 'arrow').map(arrow => {
      const a = nodes.get(arrow.from)!, b = nodes.get(arrow.to)!;
      const state = appearance(arrow.id, track, frame);
      const mid = (a.y + b.y) / 2;
      const curve = `M ${a.x} ${a.y} C ${a.x} ${mid} ${b.x} ${mid} ${b.x} ${b.y}`;
      const focus = track.beats?.find(beat => beat.targetId === b.id && beat.preset === 'focus');
      const transit = focus ? (frame - focus.start) / Math.min(22, focus.end - focus.start - 1) : -1;
      return <g key={arrow.id} opacity={state.opacity}>
        <path d={curve} pathLength={1} strokeDasharray={state.draw < 1 ? `${state.draw} 1` : undefined}
          fill="none" stroke={state.highlight ? palette.secondary : light ? palette.deep : palette.accent} strokeWidth={17} opacity={.32}/>
        {state.draw === 1 && <>
          <path d={curve} fill="none" stroke={light ? palette.deep : palette.mist} strokeWidth={4} strokeDasharray="4 13" strokeLinecap="round"/>
          {transit > 0 && transit < 1 && <path d={curve} pathLength={1} fill="none" stroke={light ? palette.deep : palette.mist}
            strokeWidth={10} strokeLinecap="round" strokeDasharray=".12 1" strokeDashoffset={-.88 * smooth(transit)}
            opacity={smooth(transit / .2) * (1 - smooth((transit - .82) / .18))}/>}
        </>}
      </g>;
    })}
    {[...nodes.values()].map(node => {
      const radius = (76 + 12 * node.motion.emphasis) * node.state.scale;
      return <g key={node.id} opacity={node.state.opacity} transform={`translate(${node.x} ${node.y})`}>
        <circle cx={6} cy={13} r={radius + 3} fill={palette.ink} opacity={.26}/>
        <circle r={radius + 28} fill="none" stroke={light ? palette.deep : palette.mist} strokeWidth={2} opacity={.35 + .5 * node.motion.emphasis}/>
        <circle r={radius} fill={palette.deep}/>
        <circle r={radius - 10} fill="none" stroke={node.state.highlight ? palette.secondary : palette.accent} strokeWidth={3}/>
        {node.symbol
          ? <path d={symbols[node.symbol]} fill="none" stroke={palette.mist} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round"
            opacity={.69 + .31 * node.motion.emphasis}/>
          : <circle r={10} fill={palette.mist} opacity={.69 + .31 * node.motion.emphasis}/>}
        <text y={radius + 73} textAnchor="middle" fill={light ? palette.ink : palette.light}
          stroke={light ? palette.paper : palette.ink} strokeWidth={9} paintOrder="stroke"
          fontFamily="Arial, sans-serif" fontSize={Math.min(40, 570 / node.text.length)} fontWeight={700}>{node.text}</text>
      </g>;
    })}
  </svg>;
}
