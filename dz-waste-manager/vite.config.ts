import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build:single` → one self-contained HTML file in dist-single/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'singlefile' ? [viteSingleFile()] : [])],
  server: { port: 5173, host: true },
  build: {
    chunkSizeWarningLimit: 1600,
    ...(mode === 'singlefile' ? { outDir: 'dist-single', assetsInlineLimit: 100_000_000 } : {}),
  },
}));
