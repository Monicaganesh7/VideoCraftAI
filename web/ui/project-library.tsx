'use client';

import { Film, MoreHorizontal, Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { projectQuery, type ProjectFilter, type ProjectView } from '../../src/projects/model';
import { listResponse, mergeProjects, ProjectRequestError, projectErrorMessage, redirectProjectAccess, requestProject } from '../projects/client';
import { Button, ButtonLink, EmptyState } from './primitives';
import { ProjectCard, statusFilters } from './project-card';
import { ProjectDialog, type ProjectAction } from './project-dialog';

export function ProjectLibrary({ recent = false }: { recent?: boolean }) {
  const [criteria, setCriteria] = useState<{ filter: ProjectFilter; query: string }>({ filter: 'all', query: '' });
  const [search, setSearch] = useState('');
  const [searchError, setSearchError] = useState('');
  const [items, setItems] = useState<ProjectView[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState<'first' | 'more' | null>('first');
  const [error, setError] = useState<ProjectRequestError>();
  const [notice, setNotice] = useState('');
  const [action, setAction] = useState<ProjectAction>();
  const active = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const deletionKeys = useRef(new Map<string, string>());

  const load = useCallback(async (next?: string) => {
    if (next && active.current) return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    setError(undefined);
    setLoading(next ? 'more' : 'first');
    if (!next) {
      setItems([]);
      setCursor(null);
    }
    const params = new URLSearchParams({ limit: recent ? '6' : '12', filter: criteria.filter });
    if (criteria.query) params.set('q', criteria.query);
    if (next) params.set('cursor', next);
    try {
      const result = await requestProject('/api/projects?' + params, listResponse, { signal: request.signal });
      if (request.signal.aborted) return;
      setItems(previous => next ? mergeProjects(previous, result.data) : result.data);
      setCursor(result.page.nextCursor);
    } catch (cause) {
      if (request.signal.aborted || redirectProjectAccess(cause)) return;
      setError(cause instanceof ProjectRequestError ? cause : new ProjectRequestError('CONNECTION', true));
    } finally {
      if (active.current === request) {
        active.current = null;
        if (!request.signal.aborted) setLoading(null);
      }
    }
  }, [criteria, recent]);

  useEffect(() => {
    void load();
    return () => { active.current?.abort(); };
  }, [load]);

  function searchProjects(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = projectQuery.safeParse(search);
    if (!query.success) {
      setSearchError('Search using up to 100 characters of plain text.');
      return;
    }
    setSearchError('');
    setNotice('');
    if (query.data !== criteria.query) setCriteria({ ...criteria, query: query.data });
  }

  function reset() {
    setSearch('');
    setSearchError('');
    setCriteria({ filter: 'all', query: '' });
  }

  function open(value: ProjectAction, menu: HTMLDetailsElement | null) {
    opener.current = menu?.querySelector('summary') ?? null;
    if (menu) menu.open = false;
    setNotice('');
    setAction(value);
  }

  function close() {
    setAction(undefined);
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : heading.current)?.focus());
  }

  function complete(message: string) {
    setAction(undefined);
    setNotice(message);
    void load();
    requestAnimationFrame(() => heading.current?.focus());
  }

  function deletionKey(project: ProjectView) {
    const scope = project.id + ':' + project.revision;
    const key = deletionKeys.current.get(scope) ?? crypto.randomUUID();
    deletionKeys.current.set(scope, key);
    return key;
  }

  const filtered = criteria.filter !== 'all' || criteria.query !== '';
  return <section className="project-library" aria-labelledby="library-heading">
    <div className="section-heading library-heading">
      <h2 id="library-heading" tabIndex={-1} ref={heading}>{recent ? 'Recent projects' : 'Your projects'}</h2>
      {recent && <ButtonLink href="/dashboard/videos" variant="quiet">View all videos</ButtonLink>}
      {!recent && <form className="library-search" role="search" onSubmit={searchProjects}>
        <label htmlFor="project-search" className="visually-hidden">Search project titles</label>
        <Search size={18} aria-hidden="true" />
        <input id="project-search" className="input" type="search" placeholder="Search projects" value={search}
          onChange={event => { setSearch(event.target.value); setSearchError(''); }}
          aria-invalid={Boolean(searchError) || undefined} aria-describedby={searchError ? 'project-search-error' : undefined} />
        <Button type="submit" variant="secondary">Search</Button>
      </form>}
    </div>
    {searchError && <p id="project-search-error" role="alert" className="project-feedback">{searchError}</p>}
    {!recent && <div className="library-filters" role="group" aria-label="Filter projects by status">
      {statusFilters.map(([filter, name]) => <Button key={filter} variant="secondary" aria-pressed={criteria.filter === filter}
        onClick={() => { if (filter !== criteria.filter) { setNotice(''); setCriteria({ ...criteria, filter }); } }}>{name}</Button>)}
    </div>}
    <p className="library-notice" role="status">{notice || (loading ? 'Loading projects…' : '')}</p>
    {error && <div className="library-error" role="alert">
      <div><strong>Couldn’t load projects</strong><p>{projectErrorMessage(error)}</p></div>
      <Button variant="secondary" onClick={() => void load(error.code === 'INVALID_CURSOR' ? undefined : cursor ?? undefined)}>
        {error.code === 'INVALID_CURSOR' ? 'Refresh projects' : 'Try again'}
      </Button>
    </div>}
    {loading === 'first' && <div className="library-grid" aria-hidden="true">
      {[0, 1, 2].map(index => <div className="card project-skeleton" key={index}><span /><span /><span /></div>)}
    </div>}
    {items.length > 0 && <div className="library-grid" aria-busy={Boolean(loading)}>
      {items.map(project => <ProjectCard key={project.id} project={project} actions={
        <details className="project-menu" onKeyDown={event => {
          if (event.key === 'Escape' && event.currentTarget.open) {
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary')?.focus();
          }
        }}>
          <summary aria-label={'Actions for ' + project.title}><MoreHorizontal size={20} aria-hidden="true" /></summary>
          <div className="project-menu-options">
            <Button variant="quiet" onClick={event => open({ kind: 'rename', project }, event.currentTarget.closest('details'))}>Rename</Button>
            <Button variant="quiet" onClick={event => open({ kind: 'delete', project }, event.currentTarget.closest('details'))}>Delete</Button>
          </div>
        </details>
      } />)}
    </div>}
    {!items.length && !loading && !error && <EmptyState icon={<Film size={28} aria-hidden="true" />}
      title={filtered ? 'No projects match' : 'Your first video starts here'}
      description={filtered ? 'Clear the search or try a different status.' : 'Create a project to start shaping your next video.'}
      action={filtered ? <Button onClick={reset} variant="secondary">Clear filters</Button>
        : <ButtonLink href="/projects/new" variant="secondary"><Plus size={18} aria-hidden="true" /> Create video</ButtonLink>} />}
    {!recent && items.length > 0 && <div className="library-pagination">
      <small>{items.length} {items.length === 1 ? 'project' : 'projects'} shown</small>
      {cursor && !error && <Button variant="secondary" disabled={Boolean(loading)} onClick={() => void load(cursor)}>
        {loading === 'more' ? 'Loading…' : 'Load more'}
      </Button>}
    </div>}
    {action && <ProjectDialog action={action} close={close} complete={complete} deletionKey={deletionKey} />}
  </section>;
}
