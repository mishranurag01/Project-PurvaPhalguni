import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccountMenu } from '../../studio/src/AccountMenu';
import { AccessibleSwitch } from '../../studio/src/AccessibleSwitch';
import { resolveStudioAppearance, setStudioDraftPending, hasStudioDraftsPending } from '../../studio/src/appearance';
import { StudioNavigation } from '../../studio/src/Navigation';
import { studioRoute } from '../../studio/src/routes';
import { PracticeStore } from '../services/store';

test('dark, light, and system appearance resolve deterministically', () => {
  assert.equal(resolveStudioAppearance('dark', false), 'dark');
  assert.equal(resolveStudioAppearance('light', true), 'light');
  assert.equal(resolveStudioAppearance('system', true), 'dark');
  assert.equal(resolveStudioAppearance('system', false), 'light');
});

test('appearance selector, account controls, and Settings route preserve accessible semantics', () => {
  const markup = renderToStaticMarkup(<AccountMenu user={{ uid: 'admin-1', name: 'Asha Admin', email: 'asha@example.test' }} onSignOut={async () => {}} />);
  assert.match(markup, /aria-label="Account menu"/);
  assert.match(markup, />A<\/span>/);
  assert.match(markup, /aria-expanded="false"/);
  assert.equal(studioRoute('#/settings').screen, 'settings');
});

test('desktop and mobile primary navigation omit Settings while preserving Admin access', () => {
  const desktop = renderToStaticMarkup(<StudioNavigation active="home" desktop />);
  assert.match(desktop, /Notification inbox/);
  assert.doesNotMatch(desktop, /href="#\/settings"|>Settings</);
  const mobile = renderToStaticMarkup(<StudioNavigation active="home" />);
  assert.match(mobile, /aria-label="Open administration"/);
  assert.doesNotMatch(mobile, /href="#\/settings"|>Settings</);
});

test('service switches expose state and label to assistive technology', () => {
  const markup = renderToStaticMarkup(<AccessibleSwitch checked label="Available for new bookings" onChange={() => {}} />);
  assert.match(markup, /role="switch"/);
  assert.match(markup, /aria-checked="true"/);
  assert.match(markup, /aria-label="Available for new bookings"/);
  assert.match(markup, />On</);
});

test('unsaved Studio service drafts are registered for route and reload protection', () => {
  const id = 'phase4-service-regression';
  setStudioDraftPending(id, false);
  assert.equal(hasStudioDraftsPending(), false);
  setStudioDraftPending(id, true);
  assert.equal(hasStudioDraftsPending(), true);
  setStudioDraftPending(id, false);
  assert.equal(hasStudioDraftsPending(), false);
});

test('service publication reuses audit history with the authenticated administrator and writes no booking records', () => {
  const writes: string[] = [];
  PracticeStore.resetStore();
  const disconnect = PracticeStore.connectAdministration(key => writes.push(key), { version: () => 'v1', flush: async () => {} });
  try {
    const services = PracticeStore.getServices();
    PracticeStore.saveServices(services, 'v1', { id: 'phase4-admin', name: 'Phase Four Admin' });
    const event = PracticeStore.getAuditLogs().find(log => log.action === 'SERVICES_CHANGED');
    assert.equal(event?.actorId, 'phase4-admin');
    assert.equal(event?.actorName, 'Phase Four Admin');
    assert.deepEqual(writes, ['services', 'audit_logs']);
  } finally {
    disconnect();
    PracticeStore.resetStore();
  }
});
