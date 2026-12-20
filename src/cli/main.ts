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
    case 'gemini': {
      const { values } = parseArgs({ args, options: {
        'confirm-free-tier': { type: 'boolean' }, 'retry-unknown-outcome': { type: 'boolean' }, offline: { type: 'boolean' }, 'single-attempt':{type:'boolean'}, notes:{type:'string'}, topic:{type:'string'}, 'script-file':{type:'string'}, voice:{type:'string'}
      } });
      const custom=values.topic||values['script-file']?{topic:values.topic??'User supplied script',...(values.notes?{notes:values.notes}:{}),...(values['script-file']?{script:await (await import('node:fs/promises')).readFile(values['script-file'],'utf8')}:{}),...(values.voice?{voicePreset:(await import('../contracts/plan.ts')).inputSchema.shape.voicePreset.parse(values.voice)}:{})}:undefined;
      if(values.voice&&!custom)throw Error('Voice selection requires a topic or script');
      if (values.offline) {
        if (values['confirm-free-tier'] || values['retry-unknown-outcome']) throw Error('Offline replay cannot authorize requests');
        return (await import('../pipeline/gemini.ts')).planGemini(root, false, {}, async () => { throw Error('Offline replay forbids provider calls'); },false,custom,values['single-attempt']===true);
      }
      try { process.loadEnvFile('.env.gemini'); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      return (await import('../pipeline/gemini.ts')).planGemini(root, values['confirm-free-tier'] === true,
        process.env, fetch, values['retry-unknown-outcome'] === true,custom,values['single-attempt']===true);
    }
    case 'groq': {
      const {values}=parseArgs({args,options:{topic:{type:'string'},notes:{type:'string'},'confirm-free-tier':{type:'boolean'},offline:{type:'boolean'}}});
      if(!values.topic)throw Error('Groq requires a topic');
      if(values.offline&&values['confirm-free-tier'])throw Error('Offline replay cannot authorize requests');
      if(!values.offline)process.loadEnvFile('.env.groq');
      return (await import('../pipeline/groq.ts')).planGroq(root,values['confirm-free-tier']===true,{topic:values.topic,...(values.notes?{notes:values.notes}:{})},values.offline?{}:process.env);
    }
    case 'stills': {
      const {values}=parseArgs({args,options:{fixture:{type:'string'},run:{type:'string'}}});
      if(Boolean(values.fixture)===Boolean(values.run))throw Error('Choose exactly one fixture or saved run');
      const preview=await import('../pipeline/stills.ts');
      return values.run ? preview.stillsForRun(root,values.run) : preview.stills(root,values.fixture!);
    }
    case 'demo-narrated': {
      const {values}=parseArgs({args,options:{run:{type:'string'}}});
      if(!values.run)throw Error('Demo requires source run');
      return (await import('../pipeline/narrated.ts')).offlineDemo(root,values.run);
    }
    case 'premium-review': {
      const {values}=parseArgs({args,options:{run:{type:'string'},render:{type:'boolean'}}});
      if(!values.run)throw Error('Premium review requires the approved source run');
      if(values.render){try{process.loadEnvFile('.env.elevenlabs');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}}
      return (await import('../pipeline/premium-review.ts')).premiumReview(root,values.run,values.render===true);
    }
    case 'generate': {
      const {values}=parseArgs({args,options:{run:{type:'string'},'offline-test':{type:'boolean'},'confirm-free-tier':{type:'boolean'},'max-characters':{type:'string'},'cached-only':{type:'boolean'},'review-outside-target':{type:'boolean'}}});
      if(!values.run)throw Error('Generate requires an approved run');
      if(!values['offline-test']){
        try{process.loadEnvFile('.env.elevenlabs');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
      }
      return (await import('../pipeline/narrated.ts')).generateNarrated(root,values.run,{offline:values['offline-test']===true,
        confirmed:values['confirm-free-tier']===true,maxCharacters:Number(values['max-characters']??0),cachedOnly:values['cached-only']===true,reviewOutsideTarget:values['review-outside-target']===true});
    }
    case 'render': {
      const {values}=parseArgs({args,options:{run:{type:'string'},'silent-review':{type:'boolean'}}});
      if(!values.run)throw Error('Render requires --run');
      return (await import('../pipeline/render.ts')).renderFixture(root,values.run,values['silent-review']===true);
    }
    case 'approve': {
      const { values } = parseArgs({ args, options: { run: { type: 'string' }, 'plan-hash': { type: 'string' }, actor: { type: 'string' } } });
      if (!values.run || !values['plan-hash']) throw new Error('Approval requires --run and --plan-hash');
      return approve(root, values.run, values['plan-hash'], values.actor);
    }
    default: throw new Error('Choose preflight, plan, gemini, stills, approve, generate, demo-narrated or render');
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
