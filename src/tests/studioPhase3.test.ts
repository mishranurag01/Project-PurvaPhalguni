import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { studioRoute } from '../../studio/src/routes';
import { ADMIN_FEATURES } from '../shared/adminFeatures';

test('installed shell and offline fallback use the approved Studio background', () => {
  const manifest = JSON.parse(readFileSync('studio/public/manifest.webmanifest','utf8'));
  assert.equal(manifest.background_color,'#0F121C');
  assert.equal(manifest.theme_color,'#0F121C');
  assert.match(readFileSync('studio/index.html','utf8'), /name="theme-color" content="#0F121C"/);
  assert.match(readFileSync('studio/public/offline.html','utf8'), /background: #0F121C/);
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.start_url,'/');
  assert.equal(manifest.scope,'/');
});
test('all administrator deep links resolve to existing feature ids after shell integration', () => {
  for (const feature of ADMIN_FEATURES) assert.deepEqual(studioRoute(`#/admin/${feature.id}`),{screen:'admin',adminFeature:feature.id});
  assert.deepEqual(studioRoute('#/bookings/integration-123'),{screen:'bookings',bookingId:'integration-123'});
  assert.equal(studioRoute('#/admin/unknown').screen,'home');
});

test('content editor labels are explicitly associated with every persistent field', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AdminPortal } = await import('../components/admin/AdminPortal');
  const { DEMO_SETTINGS } = await import('../services/demoData');
  const html = renderToStaticMarkup(React.createElement(AdminPortal, {
    admin: { id:'qa-admin',name:'QA Admin',email:'qa@example.test',role:'admin',consentGiven:true },
    settings: DEMO_SETTINGS, onUpdateSettings:async()=>{}, onExitPortal:()=>{},
    shellNavigation: {feature:'content',onNavigate:()=>{}}, reducedMotion:true,
  }));
  for (const key of ['brandName','tagline','requiredDisclaimer','contactEmail','contactPhone','officeLocation','aboutStory','aboutPhilosophy']) {
    assert.ok(html.includes(`for="admin-content-${key}"`), key);
    assert.ok(html.includes(`id="admin-content-${key}"`), key);
  }
});
test('non-administrator portal presentation still fails closed', async () => {
  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { AdminPortal } = await import('../components/admin/AdminPortal');
  const { DEMO_SETTINGS } = await import('../services/demoData');
  const html = renderToStaticMarkup(React.createElement(AdminPortal, {
    admin: { id:'qa-client',name:'QA Client',email:'qa@example.test',role:'client',consentGiven:true },
    settings:DEMO_SETTINGS,onUpdateSettings:async()=>{},onExitPortal:()=>{},
  }));
  assert.match(html,/Access Denied/);
  assert.doesNotMatch(html,/admin-content-brandName|Save Website Content|pp-admin-workspace/);
});
