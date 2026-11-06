import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { githubPagesFallback } from './scripts/githubPagesFallback';
import { previewFirebaseConfig } from './studio/config.ts';
import websiteFirebaseConfig from './firebase-applet-config.json';
import { cloudflareAppRedirects, PUBLIC_APP_PATHS } from './src/shared/appRoutes.ts';
import { releaseMetadata } from './scripts/releaseMetadata.ts';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  const releaseEnvironment = process.env.ADMIN_RELEASE_ENV === 'production' ? 'production' : process.env.ADMIN_RELEASE_ENV === 'preview' ? 'preview' : (process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true') ? (process.env.CF_PAGES_BRANCH === 'main' ? 'production' : 'preview') : 'local';
  const previewConfig = previewFirebaseConfig(process.env.ADMIN_RELEASE_ENV, process.env.ADMIN_PREVIEW_FIREBASE_CONFIG_JSON, websiteFirebaseConfig.projectId);
  return {
    define: previewConfig ? { "import.meta.env.VITE_STUDIO_FIREBASE_CONFIG": JSON.stringify(JSON.stringify(previewConfig)) } : {},
    // GitHub Pages serves this repository from a subpath; Cloudflare Pages serves
    // the project from its site root. CF_PAGES is set by Cloudflare Pages builds.
    base: process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true'
      ? '/'
      : '/Project-PurvaPhalguni/',
    plugins: [react(), tailwindcss(), { name: 'github-pages-spa-fallback', writeBundle(options) {
      if (['1', 'true'].includes(process.env.CF_PAGES || '')) return;
      const output = path.resolve(options.dir || 'dist');
      const indexHtml = readFileSync(path.join(output, 'index.html'), 'utf8');
      for (const route of PUBLIC_APP_PATHS) {
        const directory = path.join(output, route.slice(1));
        mkdirSync(directory, { recursive: true });
        writeFileSync(path.join(directory, 'index.html'), indexHtml);
      }
      writeFileSync(path.join(output, '404.html'), githubPagesFallback(
        indexHtml, readFileSync('public/404.html', 'utf8'), '/Project-PurvaPhalguni/'));
    } }, { name: "cloudflare-valid-spa-routes", generateBundle() {
      if (["1", "true"].includes(process.env.CF_PAGES || "")) this.emitFile({ type: "asset", fileName: "_redirects", source: cloudflareAppRedirects() });
    } }, releaseMetadata('website', releaseEnvironment, previewConfig?.projectId || websiteFirebaseConfig.projectId)],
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
