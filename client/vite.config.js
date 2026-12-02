import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base so the build works from GitHub Pages project paths.
// In development, /api calls go to the Node server on port 3000.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:3000' } },
});
