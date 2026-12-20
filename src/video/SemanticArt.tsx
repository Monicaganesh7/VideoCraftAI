import React from 'react';
import type {SemanticObject} from '../visuals/semantic.ts';

export type IllustrationPalette={ink:string;paper:string;deep:string;accent:string;secondary:string;warm:string;light:string;mist:string};

export function SemanticArt({object,palette,activation=0}:{object:SemanticObject;palette:IllustrationPalette;activation?:number}){
 const uid=React.useId().replace(/[^-\w]/g,'');
 const p=palette,accent=object.color?p[object.color]:p.accent;
 const active=object.state==='active'?1:activation;
 const face='url(#'+uid+'-face)',metal='url(#'+uid+'-metal)',glow='url(#'+uid+'-glow)';
 const lamp=active>.45?p.warm:p.mist;
 const shadow=(x=50,y=89,rx=39)=><ellipse cx={x} cy={y} rx={rx} ry="5" fill={p.ink} opacity=".22"/>;
 const screen=(x:number,y:number,w:number,h:number)=><>
   <rect x={x} y={y} width={w} height={h} rx="4" fill={p.ink}/>
   <rect x={x+3} y={y+3} width={w-6} height={h-6} rx="2" fill={face}/>
   <path d={`M ${x+6} ${y+7} H ${x+w-6}`} stroke={p.mist} strokeWidth="2" opacity=".8"/>
   {object.displayText&&active>.35?<text x={x+w/2} y={y+h/2+5} textAnchor="middle" fontSize={Math.min(13,(w-10)/object.displayText.length*1.6)} fontWeight="700" fontFamily="Arial, sans-serif" fill={p.light}>{object.displayText}</text>:[0,1,2].map(i=><rect key={i} x={x+8} y={y+15+i*7} width={(w-18)*(i===1?.72:1)} height="3" rx="1.5" fill={i===0?lamp:p.light} opacity={i===0?1:.65}/>)}
 </>;
 const content=()=>{
 switch(object.asset){
 case 'sun':return <>
  <circle cx="50" cy="50" r="45" fill={p.warm} opacity=".10"/>
  <circle cx="50" cy="50" r="37" fill="none" stroke={p.warm} strokeWidth=".9" opacity=".55"/>
  {Array.from({length:12},(_,i)=><line key={i} x1="50" y1="7" x2="50" y2={i%2?13:18} stroke={p.warm} strokeWidth={i%2?1.7:2.8} strokeLinecap="round" transform={`rotate(${i*30} 50 50)`}/>)}
  <circle cx="50" cy="50" r="27" fill={glow}/><path d="M 29 45 Q 40 21 61 29" fill="none" stroke={p.light} opacity=".7" strokeWidth="3" strokeLinecap="round"/>
 </>;
 case 'cloud':return <>{shadow(50,80,38)}<path d="M15 69 C-1 49 17 34 31 41 C31 15 68 12 74 39 C94 34 104 58 88 73 Z" fill={p.deep} opacity=".85"/><path d="M13 63 C1 48 17 32 31 39 C31 14 66 10 73 35 C92 29 102 54 86 67 Q 54 73 13 63 Z" fill={metal}/><path d="M29 38 Q32 18 51 19" fill="none" stroke={p.light} strokeWidth="3" strokeLinecap="round"/></>;
 case 'water':return <>{shadow()}<path d="M50 8 C62 30 86 47 86 65 C86 102 14 102 14 65 C14 47 38 30 50 8 Z" fill={face}/><path d="M30 52 Q17 74 39 81" fill="none" stroke={p.light} strokeWidth="4" strokeLinecap="round" opacity=".8"/><path d="M42 89 Q64 92 78 73" fill="none" stroke={p.deep} strokeWidth="3"/></>;
 case 'landscape':return <>
  <path d="M1 50 Q24 15 54 36 Q77 55 99 26 L99 90 H1Z" fill={p.deep}/>
  <path d="M1 66 Q28 42 54 64 Q82 73 99 52 V91H1Z" fill={face}/>
  <path d="M1 76 Q30 65 55 78 Q80 85 99 73 V96H1Z" fill={p.ink}/>
  {[0,1,2].map(i=><path key={i} d={`M ${10+i*26} ${83+i%2*6} h 18`} stroke={p.mist} strokeWidth="1.5" strokeLinecap="round"/>)}
 </>;
 case 'solar-panel':return <>{shadow(52,89,42)}
  <path d="M39 75 L33 88 H67 L61 75Z" fill={p.deep}/><path d="M40 76 V86 H60 V76" fill="none" stroke={p.mist} strokeWidth="3"/>
  <path d="M16 22 L88 17 L100 63 L25 78 Z" fill={p.ink}/><path d="M13 18 L86 12 L97 58 L23 73 Z" fill={metal} stroke={p.light} strokeWidth="1.4"/>
  <g transform="matrix(1,-.084,.24,1,18,22)">
   <rect width="64" height="43" rx="1.2" fill={p.deep}/>
   {Array.from({length:18},(_,i)=><g key={i} transform={`translate(${i%6*10.5+.8} ${Math.floor(i/6)*14+.8})`}><rect width="9" height="12" rx=".7" fill={face}/><path d="M4.5 1V11M1 6H8" stroke={p.mist} opacity=".63" strokeWidth=".45"/></g>)}
  </g><path d="M23 73 L97 58 L100 63 L25 78Z" fill={p.deep}/>
 </>;
 case 'house':return <>{shadow(50,91,43)}
  <path d="M18 48 L57 21 L90 47 V88 L57 92 L18 80Z" fill={p.deep}/><path d="M18 48 L54 24 L54 91 L18 80Z" fill={metal}/>
  <path d="M8 46 L50 10 L95 45 L85 52 L50 24 L17 54Z" fill={p.secondary}/><path d="M59 20 L91 43 L85 49 L59 28Z" fill={p.ink}/>
  <rect x="26" y="56" width="15" height="15" rx="1.5" fill={lamp} stroke={p.ink} strokeWidth="1.4"/><path d="M33.5 56V71M26 63.5H41" stroke={p.ink} strokeWidth="1"/>
  <path d="M45 91 V66 L55 68 V92Z" fill={p.ink}/><path d="M66 56 L81 51 V66 L66 71Z" fill={lamp} stroke={p.ink} strokeWidth="1.4"/>
 </>;
 case 'battery':return <>{shadow()}<rect x="39" y="5" width="22" height="9" rx="3" fill={metal}/><rect x="23" y="12" width="54" height="77" rx="9" fill={p.deep} stroke={p.mist} strokeWidth="2"/><rect x="29" y="20" width="42" height="61" rx="4" fill={p.ink}/>{[0,1,2,3].map(i=><rect key={i} x="33" y={65-i*13} width="34" height="10" rx="2" fill={i<2||active>.4?face:p.deep}/>)}<path d="M53 30 L42 48 H51 L46 59 L61 40 H52 Z" fill={p.warm}/></>;
 case 'light-bulb':return <>{shadow(50,91,21)}<circle cx="50" cy="43" r="42" fill={p.warm} opacity={.08+active*.12}/><path d="M50 10 C17 10 12 45 32 61 Q39 67 39 77 H61 Q61 66 69 60 C90 40 80 10 50 10Z" fill={glow} stroke={p.light} strokeWidth="2"/><path d="M39 75V86 Q50 94 61 86 V75Z" fill={metal}/><path d="M39 79H61M40 84H60M43 89H57" stroke={p.deep} strokeWidth="2"/><path d="M45 72 L40 39 L50 48 L60 39 L55 72" fill="none" stroke={p.deep} strokeWidth="2.3" strokeLinejoin="round"/></>;
 case 'computer':return <>{shadow(50,90,44)}<path d="M42 66 L37 83 H64 L58 66Z" fill={metal}/><rect x="26" y="82" width="49" height="5" rx="2" fill={p.deep}/><rect x="7" y="13" width="86" height="58" rx="7" fill={metal} stroke={p.light} strokeWidth="1.3"/>{screen(12,18,76,46)}<circle cx="50" cy="67" r="1.8" fill={p.warm}/></>;
 case 'smartphone':return <>{shadow(50,92,27)}<rect x="27" y="5" width="51" height="89" rx="10" fill={p.deep}/><rect x="22" y="3" width="51" height="89" rx="10" fill={metal} stroke={p.mist}/>{screen(26,9,43,76)}<rect x="39" y="8" width="18" height="3" rx="1.5" fill={p.ink}/><rect x="40" y="87" width="15" height="2" rx="1" fill={p.light}/></>;
 case 'server':return <>{shadow(52,90,39)}<path d="M77 19 L91 28 V79 L77 90Z" fill={p.deep}/><path d="M20 19 L35 10 H77 L91 28 L77 33Z" fill={metal}/><rect x="14" y="22" width="66" height="65" rx="5" fill={face} stroke={p.mist} strokeWidth="1.3"/>{[0,1,2].map(i=><g key={i}><rect x="20" y={29+i*18} width="54" height="14" rx="3" fill={p.ink}/><circle cx="27" cy={36+i*18} r="2.5" fill={i===1?lamp:p.mist}/>{[0,1,2,3].map(j=><rect key={j} x={45+j*6} y={32+i*18} width="2" height="8" rx="1" fill={p.accent}/>)}</g>)}</>;
 case 'database':return <>{shadow(50,89,36)}{[0,1,2].map(i=><g key={i} transform={`translate(0,${i*22})`}><path d="M15 20V37 C15 52 85 52 85 37 V20Z" fill={face} stroke={p.deep} strokeWidth="1.5"/><ellipse cx="50" cy="20" rx="35" ry="12" fill={metal} stroke={p.light} strokeWidth="1"/><path d="M22 37 Q50 47 78 37" stroke={p.mist} opacity=".6" fill="none"/><circle cx="72" cy="39" r="2.4" fill={lamp}/></g>)}</>;
 case 'person':return <>{shadow(50,91,26)}<path d="M17 86 Q20 53 36 49 H64 Q80 53 83 86Z" fill={face}/><path d="M30 86V72M70 86V72" stroke={p.deep} strokeWidth="3"/><path d="M42 43 V54 Q50 60 58 54 V43" fill={p.secondary}/><circle cx="50" cy="29" r="17" fill={glow}/><path d="M33 28 Q30 10 50 9 Q71 10 67 29 L59 19 Q46 26 33 28Z" fill={p.ink}/><path d="M40 44 Q50 50 60 44" fill="none" stroke={p.secondary} strokeWidth="1.5"/></>;
 case 'atom':return <>
  {[0,60,120].map(angle=><ellipse key={angle} cx="50" cy="50" rx="44" ry="21" transform={`rotate(${angle} 50 50)`} fill="none" stroke={p.mist} strokeWidth="1.8" opacity=".85"/>)}
  <circle cx="50" cy="50" r="14" fill={p.deep} stroke={p.light} strokeWidth="1"/>
  {[[45,47],[55,47],[50,56]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r="5.5" fill={i===1?p.accent:p.warm}/>)}
  {[[94,50],[28,12],[28,88]].map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r="6" fill={p.deep}/><circle cx={x} cy={y} r="4.3" fill={p.light}/></g>)}
 </>;
 case 'photon':return <><circle cx="50" cy="50" r="39" fill={p.warm} opacity=".12"/><path d="M8 50 Q22 20 36 50 T64 50 T92 50" fill="none" stroke={p.warm} strokeWidth="5" strokeLinecap="round"/><circle cx="50" cy="50" r="10" fill={glow} stroke={p.light} strokeWidth="1.5"/></>;
 case 'particle':return <><circle cx="50" cy="50" r="35" fill={accent} opacity=".16"/><circle cx="50" cy="50" r="23" fill={face} stroke={p.light} strokeWidth="2"/><path d="M40 50H60" stroke={p.light} strokeWidth="4" strokeLinecap="round"/><circle cx="42" cy="41" r="3" fill={p.warm}/></>;
 case 'inverter':return <>{shadow()}<path d="M78 15 L90 26 V78 L78 88Z" fill={p.deep}/><rect x="11" y="13" width="69" height="75" rx="7" fill={metal} stroke={p.light} strokeWidth="1.5"/><rect x="17" y="20" width="57" height="28" rx="4" fill={p.ink}/><path d="M22 34H36 Q41 22 47 34 T60 34 H70" fill="none" stroke={lamp} strokeWidth="2.6" strokeLinecap="round"/><circle cx="23" cy="57" r="3" fill={lamp}/>{[0,1,2,3].map(i=><rect key={i} x="33" y={55+i*5} width="33" height="2" rx="1" fill={p.deep}/>)}<path d="M30 88V96M61 88V96" stroke={p.accent} strokeWidth="4" strokeLinecap="round"/></>;
 case 'book':return <>{shadow(50,88,44)}<path d="M5 24 Q29 14 50 27 Q71 14 95 24 V80 Q71 72 50 87 Q29 72 5 80Z" fill={p.deep}/><path d="M10 23 Q31 14 50 29 V81 Q29 70 10 75Z" fill={metal}/><path d="M50 29 Q69 14 90 23 V75 Q71 70 50 81Z" fill={p.light}/><path d="M50 29V81" stroke={p.deep} strokeWidth="1.4"/>{[0,1,2,3].map(i=><g key={i}><path d={`M17 ${34+i*8} Q31 ${30+i*8} 43 ${37+i*8}`} stroke={p.deep} fill="none" strokeWidth="1.4" opacity=".7"/><path d={`M57 ${37+i*8} Q70 ${30+i*8} 83 ${34+i*8}`} stroke={p.deep} fill="none" strokeWidth="1.4" opacity=".7"/></g>)}<path d="M65 23 V48 L70 44 L75 48 V21" fill={p.secondary}/></>;
 case 'clock':return <>{shadow(50,93,32)}<circle cx="50" cy="50" r="42" fill={face} stroke={p.mist} strokeWidth="2"/><circle cx="50" cy="50" r="35" fill={p.paper}/>{Array.from({length:12},(_,i)=><line key={i} x1="50" y1="18" x2="50" y2={i%3?22:25} stroke={p.deep} strokeWidth={i%3?1.3:2.7} strokeLinecap="round" transform={`rotate(${i*30} 50 50)`}/>)}<path d="M50 30V50L69 60" fill="none" stroke={p.ink} strokeWidth="4" strokeLinecap="round" transform={`rotate(${active*22} 50 50)`}/><circle cx="50" cy="50" r="4" fill={p.secondary}/></>;
 case 'semiconductor':return <>{shadow(50,85,44)}<path d="M8 30 L74 15 L94 30 L27 46Z" fill={metal}/><path d="M8 30 L27 46 V75 L8 60Z" fill={p.deep}/><path d="M27 46 L94 30 V59 L27 75Z" fill={face}/><path d="M27 63 L94 47" stroke={p.light} strokeWidth="2" opacity=".9"/>{[0,1,2,3].map(i=><g key={i}><circle cx={35+i*14} cy={51-i*3.3} r="3.5" fill={p.warm}/><path d={`M${32+i*14} ${51-i*3.3}h6m-3 -3v6`} stroke={p.ink} strokeWidth="1"/><circle cx={35+i*14} cy={65-i*3.3} r="3.5" fill={p.light}/><path d={`M${32+i*14} ${65-i*3.3}h6`} stroke={p.deep} strokeWidth="1"/></g>)}<path d="M25 35 L76 23" stroke={p.light} strokeWidth="2.5" strokeDasharray="3 3"/></>;
 }
 };
 return <svg viewBox="0 0 100 100" width="100%" height="100%" aria-label={object.asset}>
  <defs>
   <linearGradient id={uid+'-face'} x2="80%" y2="100%"><stop stopColor={accent}/><stop offset="1" stopColor={p.deep}/></linearGradient>
   <linearGradient id={uid+'-metal'} x2="70%" y2="100%"><stop stopColor={p.light}/><stop offset="1" stopColor={p.mist}/></linearGradient>
   <radialGradient id={uid+'-glow'} cx="34%" cy="30%" r="75%"><stop stopColor={p.light}/><stop offset=".52" stopColor={p.warm}/><stop offset="1" stopColor={p.secondary}/></radialGradient>
  </defs>
  {content()}
 </svg>;
}
