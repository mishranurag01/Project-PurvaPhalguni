import { browserHeaders } from './scripts/browserHeaders';
import { developmentAccess } from './scripts/developmentAccess';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { githubPagesFallback } from './scripts/githubPagesFallback';
import { previewFirebaseConfig } from './studio/config.ts';
import websiteFirebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { cloudflareAppRedirects, PUBLIC_APP_PATHS } from './src/shared/appRoutes.ts';
import { releaseMetadata } from './scripts/releaseMetadata.ts';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  // The Firebase web API key is optional for local/AI Studio preview builds;
  // warn if absent instead of aborting Vite build.
  if (command === 'build' && !env.VITE_FIREBASE_API_KEY && !(websiteFirebaseConfig as { apiKey?: string }).apiKey) {
    console.warn('VITE_FIREBASE_API_KEY is not set; building with local fallback behavior.');
  }
  const isExplicitLocalPolicy =
    process.env.AI_STUDIO_DEV !== '1' &&
    (process.env.DEV_REMOTE !== undefined || process.env.DEV_BIND_HOST !== undefined);
  const access = isExplicitLocalPolicy ? developmentAccess() : undefined;
  const releaseEnvironment = process.env.ADMIN_RELEASE_ENV === 'production' ? 'production' : process.env.ADMIN_RELEASE_ENV === 'preview' ? 'preview' : (process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true') ? (process.env.CF_PAGES_BRANCH === 'main' ? 'production' : 'preview') : 'local';
  const previewConfig = previewFirebaseConfig(process.env.ADMIN_RELEASE_ENV, process.env.ADMIN_PREVIEW_FIREBASE_CONFIG_JSON, websiteFirebaseConfig.projectId);
  const isGithubPagesBuild = command === 'build' && (process.env.GITHUB_PAGES === 'true' || process.env.GITHUB_ACTIONS === 'true') && !['1', 'true'].includes(process.env.CF_PAGES || '');
  return {
    define: previewConfig ? { "import.meta.env.VITE_STUDIO_FIREBASE_CONFIG": JSON.stringify(JSON.stringify(previewConfig)) } : {},
    // Serve at '/' by default (dev, AI Studio, Cloudflare Pages); use repo subpath only for GitHub Pages builds.
    base: isGithubPagesBuild
      ? '/Project-PurvaPhalguni/'
      : '/',
    plugins: [browserHeaders({apiBaseUrl:process.env.VITE_API_BASE_URL,authDomain:previewConfig?.authDomain || websiteFirebaseConfig.authDomain}), ...(access ? [access.plugin] : []), react(), tailwindcss(), { name: 'github-pages-spa-fallback', writeBundle(options) {
      if (!isGithubPagesBuild) return;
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
        ...(command === 'build' ? { './practiceStoreDefaults': path.resolve(import.meta.dirname, './src/services/releaseStoreDefaults.ts') } : {}),
        '@': path.resolve(import.meta.dirname, '.'),
        '@src': path.resolve(import.meta.dirname, './src'),
      },
    },
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      sourcemap: false,
      modulePreload: {
        resolveDependencies: (_file, dependencies, { hostType }) =>
          hostType === 'html'
            ? dependencies.filter(dependency => !/firebase-[^/]+\.js$/.test(dependency))
            : dependencies,
      },
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{
              name: 'firebase',
              test: id =>
                /node_modules[\\/](?:@firebase|firebase)[\\/]/.test(id) &&
                !/node_modules[\\/](?:@firebase[\\/]messaging|firebase[\\/]messaging)[\\/]/.test(id),
            }],
          },
        },
      },
    },
    server: {
      host: access?.host || '0.0.0.0',
      port: 3000,
      cors: access?.cors ?? true,
      allowedHosts: access?.allowedHosts ?? true,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      ...(access ? { ws: { host: access.host } } : {}),
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: access?.host || '0.0.0.0',
      port: 3000,
      cors: access?.cors ?? true,
      allowedHosts: access?.allowedHosts ?? true,
    },
  };
});
