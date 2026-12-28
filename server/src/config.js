import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENV_FILE = fileURLToPath(new URL('../../.env', import.meta.url));

export function loadConfig() {
  if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);
  const { MONGODB_URI, JWT_SECRET, PUBLIC_URL = '', PORT = '4000' } = process.env;
  if (!MONGODB_URI || !JWT_SECRET) {
    throw new Error('Missing MONGODB_URI or JWT_SECRET. Run "npm run setup" first.');
  }
  return {
    mongoUri: MONGODB_URI,
    jwtSecret: JWT_SECRET,
    publicUrl: PUBLIC_URL.replace(/\/+$/, ''),
    port: Number(PORT),
  };
}
