# Application boundaries

The root App Router `app/` contains layouts, pages and future same-origin route handlers. `web/ui/` holds presentation and browser interaction components. Use Server Components by default and add client components for browser state only. The local preview routes have no account, project or provider access.

In subsequent milestones, place server-only application services in `src/server/` and route handlers in `app/api/`. Database connection, validation, migrations and repositories live in `src/db/`. The services will enforce session-derived ownership, call existing Zod contracts and reuse the pipeline through server-side adapters. Keep provider keys, storage, workflow orchestration, rendering and database access out of browser components. The existing `src/` engine and CLI continue to use their original Node TypeScript config.

The Stitch exports remain reference material. The application uses shared CSS tokens, reusable UI components and locally packaged Inter and Space Grotesk. No mock project records, fake job progress, voice availability or saved status are presented by the foundation. The `preview` project route is an explicit layout demonstration, with temporary fields and disabled generation.
