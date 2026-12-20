// npm run connect -- <path to your app>
//
// Connects an app built with the Vercel AI SDK 7 to this Ovra, in one go:
//   1. builds the @ovra/ai-sdk package from this folder,
//   2. installs it into your app,
//   3. writes OVRA_URL and OVRA_API_KEY into your app's .env.
// Ovra must be running (npm run dev, npm start or Docker) so the key can be read from it.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const say = (s = '') => console.log(`  ${s}`);
const stop = (s) => (console.error(`\n  ✖ ${s}\n`), process.exit(1));

const target = process.argv[2];
if (!target) stop('Say which app to connect, for example:  npm run connect -- ../my-app');
const app = resolve(process.cwd(), target);
const pkgFile = join(app, 'package.json');
if (!existsSync(pkgFile)) stop(`No package.json in ${app}. Point to the folder of your app (where its package.json is).`);
if (app === ROOT || app.startsWith(ROOT + '/')) stop('That is the Ovra folder itself. Point to your own app instead.');

const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
const aiVersion = pkg.dependencies?.ai ?? pkg.devDependencies?.ai;

if (existsSync(join(ROOT, '.env'))) process.loadEnvFile(join(ROOT, '.env'));
const url = process.env.OVRA_PUBLIC_URL ?? `http://localhost:${process.env.PORT || 4600}`;

console.log('\n  Connecting your app to Ovra\n');

// The key comes from the running Ovra, so it is always the one Ovra accepts.
let key;
try {
  const res = await fetch(`${url}/api/overview`);
  key = (await res.json()).firstKey;
} catch {
  stop(`Ovra is not running at ${url}. Start it first (npm run dev in the Ovra folder), then run this again.`);
}
if (!key) stop('Ovra is running but has no API key yet. Open it in the browser once, then run this again.');
say(`✓ Ovra is running at ${url}`);

execSync('npm run -s build -w packages/ai-sdk', { cwd: ROOT, stdio: 'inherit' });
say('✓ Built the @ovra/ai-sdk package');

const sdkDir = join(ROOT, 'packages/ai-sdk');
const manager = existsSync(join(app, 'pnpm-lock.yaml')) ? 'pnpm add' : existsSync(join(app, 'yarn.lock')) ? 'yarn add' : existsSync(join(app, 'bun.lock')) || existsSync(join(app, 'bun.lockb')) ? 'bun add' : 'npm install';
try {
  execSync(`${manager} "file:${sdkDir}"`, { cwd: app, stdio: ['ignore', 'ignore', 'inherit'] });
} catch {
  stop(`Could not install the package. Try it yourself inside your app:  ${manager} "file:${sdkDir}"`);
}
say(`✓ Installed @ovra/ai-sdk into ${pkg.name ?? app} (${manager.split(' ')[0]})`);

// .env: replace our two lines if they are there, otherwise add them. Nothing else is touched.
const envFile = join(app, '.env');
let env = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const put = (name, value) => {
  const line = `${name}=${value}`;
  const re = new RegExp(`^${name}=.*$`, 'm');
  env = re.test(env) ? env.replace(re, line) : `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`;
};
put('OVRA_URL', url);
put('OVRA_API_KEY', key);
writeFileSync(envFile, env);
say(`✓ Wrote OVRA_URL and OVRA_API_KEY (${key.slice(0, 6)}…) to ${envFile}`);

const gitignore = join(app, '.gitignore');
if (existsSync(join(app, '.git')) && !(existsSync(gitignore) && /^\.env$/m.test(readFileSync(gitignore, 'utf8')))) {
  say('! Your .env is not in .gitignore. Add a line ".env" there so the key is never committed.');
}
if (!aiVersion) say('! Your app does not list "ai" in package.json. Ovra traces the Vercel AI SDK 7: npm install ai@7');
else if (!/(^|[^\d])7\.|latest|\*/.test(aiVersion)) say(`! Your app uses ai@${aiVersion}. Ovra needs AI SDK 7: npm install ai@7`);

console.log(`
  One step left: call register() once when your app starts, before any AI call.

      import { register } from '@ovra/ai-sdk';
      register();

  Then use your app as usual. Traces appear in Ovra within a few seconds:
  ${url}/traces
`);
