import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveAppRoute } from "../shared/appRoutes";
test("existing Ayurveda and Ram Shalaka routes survive direct/reload/history resolution", () => {
  for (const route of [
    "/auth/action",
    "/about",
    "/astrologers-corner",
    "/feedback",
    "/privacy-policy",
    "/refund-policy",
    "/terms-and-conditions",
    "/medical-disclaimer",
    "/ayurveda/kapha",
    "/ayurveda/pitta",
    "/ayurveda/vata",
    "/ram-shalaka",
  ]) {
    assert.equal(resolveAppRoute(route), route);
    assert.equal(resolveAppRoute(route + "/"), route);
    assert.equal(
      resolveAppRoute(
        "/Project-PurvaPhalguni" + route,
        "/Project-PurvaPhalguni/",
      ),
      route,
    );
  }
  assert.equal(resolveAppRoute("/ayurveda/unknown"), "/404");
  assert.equal(
    resolveAppRoute(
      "/Project-PurvaPhalguni-wrong/ayurveda/vata",
      "/Project-PurvaPhalguni/",
    ),
    "/404",
  );
  for (const [route, expected] of [
    ["/admin", "/admin"],
    ["/client", "/client"],
    ["/affiliate", "/affiliate"],
    ["/affiliated", "/affiliate"],
    ["/login", "/login"],
    ["/policy/privacy", "/privacy-policy"],
    ["/policy/terms", "/terms-and-conditions"],
    ["/policy", "/policy"],
    ["/", "/"],
  ])
    assert.equal(resolveAppRoute(route), expected);
});

import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { CosmicNotFound } from '../components/common/CosmicNotFound';
import { PUBLIC_APP_PATHS, cloudflareAppRedirects } from '../shared/appRoutes';
import { releaseMetadata } from '../../scripts/releaseMetadata';

test('only explicit application paths are rewritten; APIs, assets and unknown routes remain untouched', () => {
  const lines = cloudflareAppRedirects().trim().split('\n');
  assert.equal(lines.length, PUBLIC_APP_PATHS.length * 2);
  for (const route of PUBLIC_APP_PATHS) {
    assert.notEqual(resolveAppRoute(route), '/404');
    for (const suffix of ['', '/']) assert.ok(lines.includes(route + suffix + ' / 200'));
  }
  // Pages normalises a `/index.html` destination to a 308 back to `/`, which
  // used to send every nested route to the homepage. Never emit that again.
  assert.ok(!lines.some(line => line.endsWith('/index.html 200')));
  for (const route of ['/api/session', '/assets/missing.js', '/release.json', '/login-evil', '/admin-evil',
    '/client/unknown', '/policy-unknown', '/unknown', '/ayurveda/unknown']) {
    assert.equal(resolveAppRoute(route), '/404');
    assert.ok(!lines.some(line => line.split(' ')[0] === route));
  }
  assert.ok(!cloudflareAppRedirects().includes('*'));
});
test('cosmic fallback is accessible, non-redirecting and has no network or credential dependency', () => {
  const html = readFileSync('public/404.html', 'utf8');
  const component = renderToStaticMarkup(createElement(CosmicNotFound, { onReturnHome() {} }));
  for (const markup of [html, component]) {
    assert.match(markup, /Lost among the stars/);
    assert.match(markup, /Return to the sanctuary/);
    assert.doesNotMatch(markup, /sessionStorage|http-equiv|<script|location\.href/);
  }
  assert.match(html, /name="robots" content="noindex"/);
  assert.match(component, /<main/); assert.match(component, /<h1/);
});
test('release metadata is emitted by the actual build plugin with public fields only', () => {
  const emitted: any[] = [];
  const plugin = releaseMetadata('website', 'local', 'synthetic-project');
  (plugin.generateBundle as Function).call({ emitFile: (asset: any) => emitted.push(asset) });
  const metadata = JSON.parse(emitted.find(asset => asset.fileName === 'release.json').source);
  assert.deepEqual(Object.keys(metadata).sort(), ['application', 'sourceRevision', 'releaseId', 'environment', 'firebaseProject', 'adminContract'].sort());
  assert.match(metadata.sourceRevision, /^[a-f0-9]{40}$/);
  assert.equal(metadata.firebaseProject, 'synthetic-project');
  for (const headers of ['public/_headers', 'studio/public/_headers']) {
    const content = readFileSync(headers, 'utf8');
    for (const path of ['/release.json', '/RELEASE_COMMIT']) {
      assert.ok(content.includes(path + '\n  Cache-Control: no-store'), `${headers}: ${path} must not be cached`);
    }
  }
});

test('public application cannot mount Studio administration or send administrators there', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const context = readFileSync('src/context/PracticeContext.tsx', 'utf8');
  assert.doesNotMatch(app, /WebsiteAdmin|AdminAccessGate|AdminPortal|DevRolePreview/);
  assert.doesNotMatch(app + context, /navigateTo\(['"]\/admin['"]\)/);
  assert.match(app, /history\.replaceState\(null, '', appHref\('\/'\)\)/);
  const studio = readFileSync('studio/src/AuthGate.tsx', 'utf8');
  assert.match(studio, /AdminAccessGate/);
});

test('refund policy sources, route and generated PDF wiring remain connected', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const reader = readFileSync('src/components/public/RefundPolicyPage.tsx', 'utf8');
  const footer = readFileSync('src/components/public/PublicFooter.tsx', 'utf8');
  const markdown = readFileSync('src/content/legal/refund-policy.md', 'utf8');
  assert.match(markdown, /# 12\. Legal rights and policy changes/);
  assert.match(app, /<RefundPolicyPage\s*\/>/);
  assert.match(reader, /refund-policy\.md\?raw/);
  assert.ok(reader.includes("openPolicyPdf(policyMarkdown, 'Refund Policy')"));
  assert.ok(reader.includes("downloadPolicyPdf(policyMarkdown, 'Refund Policy')"));
  assert.doesNotMatch(reader, /window\.print\(\)/);
  assert.doesNotMatch(reader, /legal\/refund-policy\.pdf/);
  assert.doesNotMatch(reader, /dangerouslySetInnerHTML/);
  for (const route of ['/privacy-policy', '/refund-policy', '/terms-and-conditions']) {
    assert.ok(footer.includes("'" + route + "'"), 'Footer retains ' + route);
    assert.match(footer, /target\.startsWith\('\/'\)\s*\?\s*\(/);
    assert.match(footer, /href=\{appHref\(target\)\}/);
    assert.doesNotMatch(footer, /window\.location\.assign\(appHref\(target\)\)/);
    assert.equal(resolveAppRoute(route), route);
    assert.ok(PUBLIC_APP_PATHS.includes(route as typeof PUBLIC_APP_PATHS[number]));
  }
});
test('all legal policies are composed from Markdown over the published letterhead PDF', () => {
  const helper = readFileSync('src/shared/legalPolicyPdf.ts', 'utf8');
  assert.ok(helper.includes("PurvaPhalguni%20Letterhead.pdf"));
  assert.ok(helper.includes("copyPages(template, [0])"));
  assert.ok(helper.includes("parsePolicyMarkdown"));
  for (const [file, source, title] of [
    ['src/components/public/PrivacyPolicyPage.tsx', 'privacyMarkdown', 'Privacy Policy'],
    ['src/components/public/TermsAndConditionsPage.tsx', 'termsMarkdown', 'Terms and Conditions'],
    ['src/components/public/RefundPolicyPage.tsx', 'policyMarkdown', 'Refund Policy'],
  ]) {
    const component = readFileSync(file, 'utf8');
    assert.ok(component.includes("openPolicyPdf(" + source + ", '" + title + "')"), file + ' must open the generated PDF');
    assert.doesNotMatch(component, /window\.print\(\)/);
  }
  const refund = readFileSync('src/components/public/RefundPolicyPage.tsx', 'utf8');
  assert.ok(refund.includes("downloadPolicyPdf(policyMarkdown, 'Refund Policy')"));
});

test('Pages Functions stay scoped to the homepage and the API, and the build ships that config', () => {
  const routes = JSON.parse(readFileSync('public/_routes.json', 'utf8'));
  assert.equal(routes.version, 1);
  const include = [...routes.include].sort();
  assert.deepEqual(include, ['/', '/api', '/api/*', '/index.html']);
  assert.deepEqual(routes.exclude, []);
  // Every Pages Function must be reachable: the homepage metadata middleware and
  // the /api handlers. Narrowing include further disables them on the deployment.
  for (const file of ['functions/_middleware.js', 'functions/api/wake.ts', 'functions/api/studio/[[path]].ts']) {
    assert.ok(readFileSync(file, 'utf8').length > 0);
  }
  assert.ok(include.some(rule => rule === '/' || rule === '/*'), '_routes.json must route the homepage');
  assert.ok(include.some(rule => rule.startsWith('/api')), '_routes.json must route the API functions');
});
test('every public application path is resolvable and covered by a Cloudflare rewrite', () => {
  const redirects = cloudflareAppRedirects();
  // Policy subroutes render inside the /policy page and /affiliated is the
  // documented alias for /affiliate.
  const page: Record<string, string> = { '/policy/privacy': '/privacy-policy', '/policy/terms': '/terms-and-conditions', '/affiliated': '/affiliate' };
  for (const route of PUBLIC_APP_PATHS) {
    const expected = page[route] ?? route;
    assert.equal(resolveAppRoute(route), expected);
    assert.equal(resolveAppRoute(route + '/'), expected);
    assert.ok(redirects.includes(`${route} / 200\n`), `missing rewrite for ${route}`);
    assert.ok(redirects.includes(`${route}/ / 200\n`), `missing trailing-slash rewrite for ${route}`);
  }
});

test('published disclaimer policies are reachable from footer and legacy cookie/legal links', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const footer = readFileSync('src/components/public/PublicFooter.tsx', 'utf8');
  const banner = readFileSync('src/components/common/CookieConsentBanner.tsx', 'utf8');
  const settings = readFileSync('src/components/common/CookieSettingsPanel.tsx', 'utf8');
  const general = readFileSync('src/components/public/GeneralContentDisclaimerPage.tsx', 'utf8');
  const medical = readFileSync('src/components/public/MedicalDisclaimerPage.tsx', 'utf8');
  assert.match(app, /GeneralContentDisclaimerPage/);
  assert.match(app, /MedicalDisclaimerPage/);
  assert.match(app, /policyDocument === 'cookies'/);
  assert.match(footer, /General Content Disclaimer/);
  assert.match(footer, /Medical Disclaimer/);
  assert.match(footer, /Consent Information/);
  assert.match(general, /general-content-policy\.md\?raw/);
  assert.match(medical, /medical-disclaimer\.md\?raw/);
  assert.match(banner, /appHref\('\/privacy-policy'\)/);
  assert.match(settings, /appHref\('\/privacy-policy'\)/);
  assert.doesNotMatch(app, /Policy placeholder|Our privacy policy and terms are being prepared/);
});

test('Firebase email action route is served by the SPA and handled before the account application shell', () => {
  assert.equal(resolveAppRoute('/auth/action'), '/auth/action');
  assert.ok(PUBLIC_APP_PATHS.includes('/auth/action'));
  const app = readFileSync('src/App.tsx', 'utf8');
  const handler = readFileSync('src/components/auth/AuthActionPage.tsx', 'utf8');
  assert.match(app, /actionPath === '\/auth\/action'/);
  assert.match(app, /<AuthActionPage \/>/);
  assert.match(app, /Firebase Email Action/);
  assert.match(handler, /applyActionCode\(auth, code\)/);
  assert.match(handler, /isActionMode\(mode\)/);
  assert.match(handler, /verifyAndChangeEmail/);
  assert.match(handler, /recoverEmail/);
  assert.match(handler, /resetPassword/);
  assert.match(handler, /verifyPasswordResetCode\(auth, code\)/);
  assert.match(handler, /confirmPasswordReset\(auth, code, password\)/);
  assert.match(handler, /applyActionCode\(auth, code\)/);
  assert.match(handler, /safeContinueUrl/);
  assert.match(handler, /target\.protocol !== 'https:'/);
  assert.match(handler, /target\.hostname/);
  assert.match(handler, /onClick=\{\(\) => void completeAction\(\)\}/);
  assert.match(handler, /expired-action-code/);
  assert.match(handler, /invalid-action-code/);
});

test("Astrologers Corner route, entry points and embedded engine are wired", () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const routes = readFileSync('src/shared/appRoutes.ts', 'utf8');
  const footer = readFileSync('src/components/public/PublicFooter.tsx', 'utf8');
  const observatory = readFileSync('src/components/public/ObservatorySystemSection.tsx', 'utf8');
  const page = readFileSync('src/components/public/AstrologersCornerPage.tsx', 'utf8');
  const engine = readFileSync('src/components/public/astrologers-corner/CelestialQueryEngine.html', 'utf8');
  const engineScript = readFileSync('public/astrologers-corner/CelestialQueryEngine.js', 'utf8');
  assert.equal(resolveAppRoute('/astrologers-corner'), '/astrologers-corner');
  assert.match(routes, /"\/astrologers-corner"/);
  assert.match(app, /currentRoute === '\/astrologers-corner'/);
  assert.match(app, /AstrologersCornerPage \/>/);
  assert.ok(footer.includes("/astrologers-corner"));
  assert.match(observatory, /href=\{appHref\('\/astrologers-corner'\)\}/);
  assert.match(observatory, /<ArrowRight/);
  assert.doesNotMatch(observatory, /Celestial pattern finder|Coming soon/);
  assert.match(observatory, /Astrologer's Corner/);
  assert.match(observatory, /Discover when planetary combinations have occurred/);
  assert.match(page, /CelestialQueryEngine\.html\?raw/);
  assert.match(page, /BASE_URL}astrologers-corner\//);
  assert.match(page, /srcDoc=\{engineDocument\}/);
  assert.match(page, /sandbox="allow-scripts allow-forms allow-downloads"/);
  assert.match(page, /purvaphalguni:engine-height/);
  assert.doesNotMatch(page, /Back to Observatory/);
  assert.match(engine, /<h1 class="brand-title">Astrologer's Corner<\/h1>/);
  assert.doesNotMatch(engine, /<span class="brand-mark">Purvaphalguni<\/span>/);
  assert.doesNotMatch(engine, /position: sticky; top: 0; z-index: 30;/);
  assert.match(engine, /<script src="\.\/CelestialQueryEngine\.js" defer><\/script>/);
  assert.match(engine, /fonts\/public-fonts\.css/);
  assert.doesNotMatch(engine, /fonts\.(googleapis|gstatic)\.com/);
  assert.doesNotMatch(engine, /<script>([\s\S]*?)<\/script>/i);
  assert.doesNotMatch(engine, /id="pmName"/);
  assert.doesNotThrow(() => new Function(engineScript), 'external engine must parse');
  assert.match(engineScript, /document\.readyState === "loading"/);
  assert.match(engineScript, /DOMContentLoaded/);
  assert.match(engineScript, /REQUIRED_DOM_IDS/);
  assert.match(engineScript, /timezoneSelect"\)\?\.addEventListener/);
  assert.match(engineScript, /themeToggleBtn"\)\?\.addEventListener/);
  assert.match(engineScript, /if \(headerReadout\)/);
  assert.match(engineScript, /if \(icon\)/);
  assert.match(engineScript, /if \(label\)/);
  assert.doesNotMatch(engine, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(engineScript, /\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/);
  assert.doesNotMatch(engineScript, /\beval\s*\(/);
  assert.match(engineScript, /Uranus:120, Neptune:168, Pluto:240/);
  assert.match(engineScript, /transitRenderToken/);
  assert.match(engineScript, /function cancelActiveSearch/);
  assert.match(engineScript, /resultsMeta"\)\.textContent = "Showing today's live transit above"/);
  assert.match(engineScript, /maxSteps/);
  assert.match(engineScript, /Non-finite ephemeris result/);
  assert.match(engineScript, /function computePanchang/);
  assert.match(engineScript, /function findPlanetEvents/);
  assert.match(engineScript, /function findUpcomingTransits/);
  assert.match(engineScript, /function chooseCoarseStepMs/);
  assert.match(engineScript, /function getVargaData/);
  assert.match(engineScript, /Nakshatra Affinity/);
  assert.match(engineScript, /No official Vimshottari Dasha lordship/);
  assert.match(engine, /transform: translateY\(100%\)/);
  assert.match(engine, /transform: translateX\(100%\)/);
  const staticIds = [...engine.matchAll(/\bid=["']([^"']+)["']/g)].map(match => match[1]);
  assert.equal(new Set(staticIds).size, staticIds.length, 'static markup IDs must be unique');
  const optionalIds = new Set(['headerAyanamshaReadout', 'timezoneSelect', 'themeToggleBtn', 'themeIcon', 'themeLabel']);
  const referencedIds = [...engineScript.matchAll(/\bel\(["']([^"']+)["']\)/g)].map(match => match[1]);
  for (const id of new Set(referencedIds)) {
    if (!optionalIds.has(id)) assert.ok(staticIds.includes(id), 'missing required engine DOM id: ' + id);
  }
  assert.match(engine, /<title>Astrologer's Corner<\/title>/);
  assert.match(engine, /id="searchBtn"/);
  assert.match(engineScript, /Find Future Dates/);
  assert.match(engineScript, /Find Past Dates/);
  assert.match(engineScript, /function executeSearch/);
  assert.ok(PUBLIC_APP_PATHS.includes('/astrologers-corner'));
});


test('public header sticks to the viewport top without reserving the retired testing-banner gap', () => {
  const header = readFileSync('src/components/public/PublicHeader.tsx', 'utf8');
  assert.match(header, /className="sticky top-0 z-40 w-full bg-\[#FAF8F5\]"/);
  assert.doesNotMatch(header, /sticky top-\[32px\]/);
});


test('public header stays in normal document flow and planet detail uses page scrolling', () => {
  const header = readFileSync('src/components/public/PublicHeader.tsx', 'utf8');
  const engine = readFileSync('src/components/public/astrologers-corner/CelestialQueryEngine.html', 'utf8');
  const engineScript = readFileSync('public/astrologers-corner/CelestialQueryEngine.js', 'utf8');
  assert.match(header, /className="relative z-40 w-full shrink-0 bg-\[#FAF8F5\]"/);
  assert.doesNotMatch(header, /className="sticky top-/);
  assert.match(engine, /\.modal-backdrop\s*\{\s*position: absolute;/);
  assert.match(engine, /\.planet-modal\s*\{[^}]*max-height: none; overflow: visible;/s);
  assert.doesNotMatch(engineScript, /document\.body\.style\.overflow\s*=\s*["']hidden["']/);
});
