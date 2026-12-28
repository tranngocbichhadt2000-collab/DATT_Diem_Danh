import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));

if (existsSync(path('.env'))) {
  console.log('.env already exists, nothing to do.');
} else {
  const secret = randomBytes(32).toString('hex');
  const template = readFileSync(path('env.example'), 'utf8');
  writeFileSync(path('.env'), template.replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`));
  console.log('Created .env with a random JWT_SECRET.');
}
