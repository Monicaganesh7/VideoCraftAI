import { parseArgs } from 'node:util';
import { configuration, preflight } from '../config/environment.ts';
import { planFixture, approve } from '../pipeline/fixture.ts';
import { ZodError } from 'zod';

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const { root } = configuration();
  switch (command) {
    case 'preflight':
      parseArgs({ args, options: { fixture: { type: 'boolean' } } });
      return preflight(root);
    case 'plan': {
      const { values } = parseArgs({ args, options: { fixture: { type: 'string', default: 'api-flow' } } });
      return planFixture(root, values.fixture);
    }
    case 'approve': {
      const { values } = parseArgs({ args, options: { run: { type: 'string' }, 'plan-hash': { type: 'string' }, actor: { type: 'string' } } });
      if (!values.run || !values['plan-hash']) throw new Error('Approval requires --run and --plan-hash');
      return approve(root, values.run, values['plan-hash'], values.actor);
    }
    default: throw new Error('Choose preflight, plan or approve');
  }
}
try { console.log(JSON.stringify(await main(), null, 2)); }
catch (e) {
  // Only application diagnostics and validated issue paths are suitable for the terminal.
  const error = e as NodeJS.ErrnoException;
  const message = e instanceof ZodError ? 'Invalid data at ' + e.issues.map(i => i.path.map(k => typeof k === 'number' ? k : String(k).replace(/[^a-zA-Z0-9_-]/g, '')).join('.')).join(', ') :
    error.code ? 'Command failed (' + error.code + ')' : e instanceof SyntaxError ? 'Invalid JSON document' : error.message;
  console.error(message); process.exitCode = 1;
}
