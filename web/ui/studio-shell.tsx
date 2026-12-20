'use client';

import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { CalendarClock, Clapperboard, Camera, LayoutDashboard, Library, Menu, Plus, Settings, X } from 'lucide-react';
import { Brand, Button, ButtonLink } from './primitives';

const navigation = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { href: '/dashboard/videos', label: 'My videos', icon: Library },
  { href: '/dashboard/scheduled', label: 'Scheduled posts', icon: CalendarClock },
  { href: '/settings/instagram', label: 'Instagram connection', icon: Camera },
  { href: '/settings', label: 'Profile and settings', icon: Settings }
];

export function StudioShell({ children }: {children: ReactNode}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  return <div className="studio-shell">
    <header className="mobile-header">
      <Button ref={menuTrigger} variant="quiet" className="icon-button" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="studio-navigation" onClick={() => setOpen(!open)}>
        {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
      </Button>
      <Brand />
      <ButtonLink href="/projects/new" aria-label="Create video" className="icon-button"><Plus aria-hidden="true" /></ButtonLink>
    </header>
    <aside id="studio-navigation" className={`sidebar ${open ? 'sidebar-open' : ''}`} onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        setOpen(false);
        menuTrigger.current?.focus();
      }
    }}>
      <div className="desktop-brand"><Brand /></div>
      <ButtonLink href="/projects/new" onClick={() => setOpen(false)} className="create-link"><Plus size={18} aria-hidden="true" /> Create video</ButtonLink>
      <nav aria-label="Studio">
        {navigation.map(({href, label, icon: Icon}) => <Link key={href} href={href}
          aria-current={path === href ? 'page' : undefined} onClick={() => setOpen(false)}>
          <Icon size={19} aria-hidden="true" /><span>{label}</span>
        </Link>)}
      </nav>
      <div className="sidebar-footer"><Clapperboard size={18} aria-hidden="true" /><div><strong>Studio preview</strong><small>Application foundation</small></div></div>
    </aside>
    <main id="main-content" tabIndex={-1} className="studio-main">{children}</main>
  </div>;
}
