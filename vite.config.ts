import websiteFirebaseConfig from './firebase-applet-config.json';
import { releaseMetadata } from './scripts/releaseMetadata.ts';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    // GitHub Pages serves this repository from a subpath; Cloudflare Pages serves
    // the project from its site root. CF_PAGES is set by Cloudflare Pages builds.
    base: process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true'
      ? '/'
      : '/Project-PurvaPhalguni/',
    plugins: [react(), tailwindcss(), releaseMetadata('website', process.env.ADMIN_RELEASE_ENV === 'production' ? 'production' : process.env.ADMIN_RELEASE_ENV === 'preview' ? 'preview' : 'local', websiteFirebaseConfig.projectId)],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
        '@src': path.resolve(import.meta.dirname, './src'),
      },
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      cors: true,
      // Permit GitHub Codespaces / GitHub Dev tunnels (*.app.github.dev)
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: '0.0.0.0',
      port: 3000,
      cors: true,
      allowedHosts: true as const,
    },
  };
});
