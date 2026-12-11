// REL-0 step 3: put the plain-English install note next to the installer (dist/ is wiped by every vite build).
// Also fills in the installer's SHA-256 (replaces @@SHA256@@ in the note).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
let text = fs.readFileSync(path.join(root, 'scripts', 'INSTALL.txt'), 'utf8');

const installer = fs.existsSync(dist)
  ? fs.readdirSync(dist).find((f) => /^Shuuchuu-Setup-.*\.exe$/.test(f))
  : null;
if (installer) {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(dist, installer))).digest('hex').toUpperCase();
  text = text.replace('@@SHA256@@', hash);
  console.log(`SHA-256 of ${installer}: ${hash}`);
} else {
  console.warn('No Shuuchuu-Setup-*.exe found in dist/; checksum line left as a placeholder.');
}

fs.writeFileSync(path.join(dist, 'INSTALL.txt'), text);
console.log('dist/INSTALL.txt written');
