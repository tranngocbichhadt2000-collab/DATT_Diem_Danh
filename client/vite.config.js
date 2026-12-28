import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Tests run far from Vietnam's time zone, so code that forgets it fails.
if (process.env.VITEST) process.env.TZ = 'America/New_York';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // Reachable from phones on the same Wi-Fi.
    host: true,
    port: 5173,
    strictPort: true,
    proxy: { '/api': 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './test/setup.js',
    css: false,
  },
});
