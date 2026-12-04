// Build: compile the TypeScript UI, then copy static files. Run with `npm run build`.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'renderer'), { recursive: true });

// Prefer the project's own TypeScript; fall back to one on PATH.
const exe = process.platform === 'win32' ? 'tsc.cmd' : 'tsc';
const local = join(root, 'node_modules', '.bin', exe);
// On Windows the .cmd file needs a shell, which splits paths at spaces (for example "C:\\My Projects\\holdsight"): quote everything then.
const win = process.platform === 'win32';
const q = (x) => (win ? `"${x}"` : x);
execFileSync(q(existsSync(local) ? local : exe), ['-p', q(join(root, 'tsconfig.renderer.json'))], {
  stdio: 'inherit',
  cwd: root,
  shell: win,
});

cpSync(join(root, 'src', 'renderer', 'static'), join(dist, 'renderer'), { recursive: true });
// Mark the output as ES modules for Node (used by the unit tests).
writeFileSync(join(dist, 'renderer', 'package.json'), JSON.stringify({ type: 'module' }) + '\n');

// Load the whole module graph in parallel instead of discovering it file by file: the window opens sooner.
const seen = new Set();
const order = [];
(function walk(rel) {
  if (seen.has(rel)) return;
  seen.add(rel);
  let code = '';
  try {
    code = readFileSync(join(dist, 'renderer', rel), 'utf8');
  } catch {
    return;
  }
  // Static imports only: `import x from './a.js'`, `export ... from './a.js'`, `import './a.js'` (dynamic import() is loaded on demand)
  for (const m of code.matchAll(/(?:^|[\n;])\s*(?:import|export)\s[^'"`;]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|(?:^|[\n;])\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const spec = m[1] ?? m[2];
    const next = join(dirname(rel), spec).replace(/\\/g, '/');
    walk(next);
  }
  order.push(rel);
})('main.js');
const indexFile = join(dist, 'renderer', 'index.html');
const html = readFileSync(indexFile, 'utf8');
const links = order.map((f) => `    <link rel="modulepreload" href="${f}" />`).join('\n');
writeFileSync(indexFile, html.replace('    <link rel="stylesheet" href="styles.css" />', `${links}\n    <link rel="stylesheet" href="styles.css" />`));
console.log(`Build complete (${order.length} modules preloaded).`);
