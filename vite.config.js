import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Builds everything (JS + CSS) into one self-contained dist/index.html.
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile()],
  base: './', // relative paths, so it works from a file, a sub-folder, or GitHub Pages
  build: { chunkSizeWarningLimit: 2000 },
});
