import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Relative base works on any GitHub Pages repo URL (e.g. /<repo-name>/) and locally
  base: './',
  plugins: [react(), tailwindcss()],
});
