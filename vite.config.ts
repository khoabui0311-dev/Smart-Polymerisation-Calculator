/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base so the production build works from any static host or from file system subpaths.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: { port: 3000, host: '0.0.0.0' },
  test: {
    globals: true,
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
