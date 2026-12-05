// REL-0 step 3: put the plain-English install note next to the installer (dist/ is wiped by every vite build).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.copyFileSync(path.join(root, 'scripts', 'INSTALL.txt'), path.join(root, 'dist', 'INSTALL.txt'));
console.log('dist/INSTALL.txt written');
