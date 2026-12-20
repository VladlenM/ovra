// Runs before `npm run dev` / `npm start`: checks Node and dependencies, builds what's missing.
import { execSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\n  Ovra needs Node.js 22.13 or newer (you have ${process.versions.node}).`);
  console.error('  Install it from https://nodejs.org or with `nvm install 22`, then run `npm run dev` again.');
  console.error('  Or skip Node entirely: `docker compose up -d`.\n');
  process.exit(1);
}

if (!existsSync(join(root, '.env')) && existsSync(join(root, '.env.example'))) {
  copyFileSync(join(root, '.env.example'), join(root, '.env'));
  console.log('\n  Created .env from .env.example. Edit it to change the port or pin an API key.');
}

if (!existsSync(join(root, 'node_modules', '@nestjs', 'core'))) {
  console.error('\n  Dependencies are not installed yet. Run `npm install` first, then `npm run dev`.\n');
  process.exit(1);
}
if (!existsSync(join(root, 'packages', 'ai-sdk', 'dist', 'index.js'))) run('npm run build -w packages/ai-sdk');
if (!existsSync(join(root, 'apps', 'api', 'dist', 'main.js'))) run('npm run build -w apps/api');
if (process.argv[2] === 'start' && !existsSync(join(root, 'apps', 'web', 'dist', 'index.html'))) run('npm run build -w apps/web');
