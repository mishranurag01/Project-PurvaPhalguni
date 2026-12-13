import { browserHeaders } from './scripts/browserHeaders';
import { developmentAccess } from './scripts/developmentAccess';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { githubPagesFallback } from './scripts/githubPagesFallback';
import { previewFirebaseConfig } from './studio/config.ts';
import { resolvePublicFirebaseConfig, type PublicFirebaseConfig } from './src/shared/firebasePublicConfig.ts';
import websiteFirebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import { cloudflareAppRedirects, PUBLIC_APP_PATHS } from './src/shared/appRoutes.ts';
import { releaseMetadata } from './scripts/releaseMetadata.ts';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const access = developmentAccess();
  const releaseEnvironment = process.env.ADMIN_RELEASE_ENV === 'production' ? 'production' : process.env.ADMIN_RELEASE_ENV === 'preview' ? 'preview' : (process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true') ? (process.env.CF_PAGES_BRANCH === 'production' ? 'production' : 'preview') : 'local';
  const previewConfig = previewFirebaseConfig(process.env.ADMIN_RELEASE_ENV, process.env.ADMIN_PREVIEW_FIREBASE_CONFIG_JSON, websiteFirebaseConfig.projectId);
  // Releases resolve the public Firebase Web config from build-time variables;
  // a production build that still points at the development project fails closed.
  const publicFirebase = resolvePublicFirebaseConfig(websiteFirebaseConfig, env, {
    releaseEnvironment,
    allowDevelopmentProject: env.VITE_ALLOW_DEVELOPMENT_FIREBASE_PROJECT === 'true',
  });
  const clientFirebaseConfig = (previewConfig
    ? { ...previewConfig, authDomain: previewConfig.authDomain || publicFirebase.authDomain }
    : publicFirebase) as PublicFirebaseConfig;
  // The Firebase web API key lives outside version control; fail the build
  // instead of shipping a bundle whose sign-in would fail at runtime.
  if (command === 'build' && !clientFirebaseConfig.apiKey) {
    throw new Error('VITE_FIREBASE_API_KEY is required for production builds (see .env.example).');
  }
  return {
    define: {
      "import.meta.env.VITE_FIREBASE_PUBLIC_CONFIG_JSON": JSON.stringify(JSON.stringify(clientFirebaseConfig)),
      ...(previewConfig ? { "import.meta.env.VITE_STUDIO_FIREBASE_CONFIG": JSON.stringify(JSON.stringify(previewConfig)) } : {}),
    },
    // GitHub Pages serves this repository from a subpath; Cloudflare Pages serves
    // the project from its site root. CF_PAGES is set by Cloudflare Pages builds.
    base: process.env.CF_PAGES === '1' || process.env.CF_PAGES === 'true'
      ? '/'
      : '/Project-PurvaPhalguni/',
    plugins: [browserHeaders({apiBaseUrl:process.env.VITE_API_BASE_URL,authDomain:clientFirebaseConfig.authDomain}), access.plugin, react(), tailwindcss(), { name: 'github-pages-spa-fallback', writeBundle(options) {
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
    } }, releaseMetadata('website', releaseEnvironment, clientFirebaseConfig.projectId)],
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
      host: access.host,
      port: 3000,
      cors: access.cors,
      allowedHosts: access.allowedHosts,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      ws: { host: access.host },
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: access.host,
      port: 3000,
      cors: access.cors,
      allowedHosts: access.allowedHosts,
    },
  };
});
