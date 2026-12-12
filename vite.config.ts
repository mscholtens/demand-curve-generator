import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Front-end only: `npm run dev` serves on http://localhost:5173.
// `base: './'` makes the production build in dist/ work from any folder.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { host: 'localhost', port: 5173 },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
