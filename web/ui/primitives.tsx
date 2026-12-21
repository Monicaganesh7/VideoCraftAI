import Link from 'next/link';
import { Clapperboard } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

export function Brand({ onNavigate }: Pick<ComponentProps<typeof Link>, 'onNavigate'> = {}) {
  return <Link href="/" className="brand" aria-label="VideoCraft AI home" onNavigate={onNavigate}>
    <span className="brand-mark"><Clapperboard size={19} aria-hidden="true" /></span>
    <span>VideoCraft <span className="accent">AI</span></span>
  </Link>;
}

type Variant = 'primary' | 'secondary' | 'quiet';
export function Button({ variant = 'primary', className = '', type = 'button', ...props }: ComponentProps<'button'> & {variant?: Variant}) {
  return <button type={type} className={`button button-${variant} ${className}`} {...props} />;
}
export function ButtonLink({ variant = 'primary', className = '', ...props }: ComponentProps<typeof Link> & {variant?: Variant}) {
  return <Link className={`button button-${variant} ${className}`} {...props} />;
}
export function Card({ className = '', ...props }: ComponentProps<'section'>) {
  return <section className={`card ${className}`} {...props} />;
}
export function Field({ label, hint, id, children }: { label: string; hint?: string; id: string; children: ReactNode }) {
  return <div className="field">
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && <small id={id + '-hint'}>{hint}</small>}
  </div>;
}
export function PageHeading({ title, description, action }: {title: string; description: string; action?: ReactNode}) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{action}</header>;
}
export function EmptyState({ icon, title, description, action }: {icon: ReactNode; title: string; description: string; action?: ReactNode}) {
  return <Card className="empty-state">
    <span className="empty-icon">{icon}</span><h2>{title}</h2><p>{description}</p>{action}
  </Card>;
}
