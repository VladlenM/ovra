// npm run connect -- <path to your app> [--url <Ovra address>] [--key <ov_ key>] [--env <file>]
//
// Connects an app built with the Vercel AI SDK 7 to Ovra:
//   1. installs the `ovra-ai-sdk` package into your app (from npm, or as a file inside your app, so deploys work too),
//   2. checks that the address and key really work,
//   3. writes OVRA_URL and OVRA_API_KEY into your app's .env (or the file you name).
//
// Local Ovra: just the path; the key is read from the running Ovra.
// Ovra on a server: add --url https://ovra.example.com --key ov_... (copy the key from Connect & keys).
import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const say = (s = '') => console.log(`  ${s}`);
const stop = (s) => (console.error(`\n  ✖ ${s}\n`), process.exit(1));

// ---- arguments ----
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  if (i === -1) return undefined;
  const v = args[i + 1];
  if (!v || v.startsWith('--')) stop(`--${name} needs a value.`);
  args.splice(i, 2);
  return v;
};
const urlArg = flag('url');
const keyArg = flag('key');
const envName = flag('env') ?? '.env';
const target = args[0];
if (!target) stop('Say which app to connect, for example:  npm run connect -- ../my-app');

const app = resolve(process.cwd(), target);
const pkgFile = join(app, 'package.json');
if (!existsSync(pkgFile)) stop(`No package.json in ${app}. Point to the folder of your app (where its package.json is).`);
if (app === ROOT || app.startsWith(ROOT + '/')) stop('That is the Ovra folder itself. Point to your own app instead.');
const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));

if (existsSync(join(ROOT, '.env'))) process.loadEnvFile(join(ROOT, '.env'));
const url = (urlArg ?? `http://localhost:${process.env.PORT || 4600}`).replace(/\/$/, '');
if (!/^https?:\/\/[^/]+/.test(url)) stop(`--url must look like https://ovra.example.com (got "${url}").`);
const remote = !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(url);

console.log('\n  Connecting your app to Ovra\n');

// ---- 1. the key ----
let key = keyArg;
if (!key) {
  let res;
  try {
    res = await fetch(`${url}/api/overview`);
  } catch {
    stop(remote
      ? `Cannot reach Ovra at ${url}. Check the address, then run this again.`
      : `Ovra is not running at ${url}. Start it first (npm run dev in the Ovra folder), then run this again.`);
  }
  if (res.status === 401) stop(`Ovra at ${url} has a password. Add the key yourself: --key ov_... (copy it from Connect & keys).`);
  key = res.ok ? (await res.json()).firstKey : null;
  if (!key) stop(`Could not read a key from ${url}. Add it yourself: --key ov_... (copy it from Connect & keys).`);
}
if (!/^ov_[A-Za-z0-9_-]{16,}$/.test(key)) stop('The key must start with "ov_". Copy it from the Connect & keys page in Ovra.');

// ---- 2. does it work? An empty batch of spans: 200 means address and key are right. ----
try {
  const res = await fetch(`${url}/v1/traces`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ resourceSpans: [] }),
  });
  if (res.status === 401) stop(`Ovra at ${url} does not accept this key. Copy it again from Connect & keys.`);
  if (!res.ok) stop(`Ovra at ${url} answered ${res.status}. Is this the right address?`);
} catch {
  stop(`Cannot reach Ovra at ${url}. Check the address, then run this again.`);
}
say(`✓ Ovra at ${url} accepts the key (${key.slice(0, 6)}…)`);

// ---- 3. install the package ----
const sdkDir = join(ROOT, 'packages/ai-sdk');
const sdkVersion = JSON.parse(readFileSync(join(sdkDir, 'package.json'), 'utf8')).version;
const manager = existsSync(join(app, 'pnpm-lock.yaml')) ? 'pnpm add' : existsSync(join(app, 'yarn.lock')) ? 'yarn add' : existsSync(join(app, 'bun.lock')) || existsSync(join(app, 'bun.lockb')) ? 'bun add' : 'npm install';
const run = (cmd) => execSync(cmd, { cwd: app, stdio: ['ignore', 'ignore', 'inherit'] });

// Any published version with the same major.minor has the same API: use npm when there is one.
const [major, minor] = sdkVersion.split('.');
const range = `~${major}.${minor}.0`;
let onNpm = null;
try {
  const out = JSON.parse(execSync(`npm view "ovra-ai-sdk@${range}" version --json`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString() || 'null');
  onNpm = Array.isArray(out) ? out.at(-1) : out;
} catch {}

try {
  if (onNpm) {
    run(`${manager} ovra-ai-sdk@${range}`);
    say(`✓ Installed ovra-ai-sdk ${onNpm} from npm`);
  } else {
    // Not on npm (yet): pack it into the app as a file, so it works on any machine and in deploys.
    execSync('npm run -s build -w packages/ai-sdk', { cwd: ROOT, stdio: 'inherit' });
    const vendor = join(app, 'vendor');
    mkdirSync(vendor, { recursive: true });
    const out = execSync(`npm pack --silent --pack-destination "${vendor}"`, { cwd: sdkDir }).toString().trim().split('\n').pop();
    const file = join(vendor, out);
    run(`${manager} "file:./${relative(app, file)}"`);
    say(`✓ Installed ovra-ai-sdk into your app from ${relative(app, file)}`);
    say(`  Commit this file with your app: your server installs ovra-ai-sdk from it.`);
  }
} catch {
  stop(`Could not install the package. Inside your app, try:  ${manager} ovra-ai-sdk`);
}

// ---- 4. .env ----
const envFile = join(app, envName);
let env = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const put = (name, value) => {
  const line = `${name}=${value}`;
  const re = new RegExp(`^${name}=.*$`, 'm');
  env = re.test(env) ? env.replace(re, line) : `${env}${env && !env.endsWith('\n') ? '\n' : ''}${line}\n`;
};
put('OVRA_URL', url);
put('OVRA_API_KEY', key);
writeFileSync(envFile, env);
say(`✓ Wrote OVRA_URL and OVRA_API_KEY to ${envName} in your app`);

// ---- warnings ----
const gitignore = join(app, '.gitignore');
const ignored = existsSync(gitignore) && new RegExp(`^/?${envName.replace('.', '\\.')}$|^\\.env\\*?$|^\\.env\\.\\*$`, 'm').test(readFileSync(gitignore, 'utf8'));
if (existsSync(join(app, '.git')) && !ignored) say(`! ${envName} is not in .gitignore. Add a line "${envName}" there so the key is never committed.`);
const aiVersion = pkg.dependencies?.ai ?? pkg.devDependencies?.ai;
if (!aiVersion) say('! Your app does not list "ai" in package.json. Ovra traces the Vercel AI SDK 7: npm install ai@7');
else if (!/(^|[^\d])7\.|latest|\*/.test(aiVersion)) say(`! Your app uses ai@${aiVersion}. Ovra needs AI SDK 7: npm install ai@7`);

console.log(`
  One step left: call register() once when your app starts, before any AI call.

      import { register } from 'ovra-ai-sdk';
      register();
${remote ? `
  Deploying? Set the same two variables in your hosting (Vercel, Railway, Render, your server):
      OVRA_URL=${url}
      OVRA_API_KEY=(the key from Connect & keys)
` : ''}
  Then use your app as usual. Traces appear in Ovra within a few seconds:
  ${url}/traces
`);
