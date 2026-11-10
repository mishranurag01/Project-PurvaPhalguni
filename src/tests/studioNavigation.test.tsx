import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdministrationNavigation, StudioNavigation } from '../../studio/src/Navigation';
import { ADMINISTRATION_GROUPS, WORKSPACE_FEATURES } from '../../studio/src/navigationConfig';
import { ADMIN_FEATURES } from '../shared/adminFeatures';
import { studioRoute } from '../shared/adminRoutes';

test('four administration groups render expanded with eight destinations and no toggles', () => {
  const html = renderToStaticMarkup(<AdministrationNavigation />);
  assert.equal(ADMINISTRATION_GROUPS.length, 4);
  assert.equal((html.match(/<section/g) || []).length, 4);
  assert.equal((html.match(/<a /g) || []).length, 8);
  assert.doesNotMatch(html, /<button|<details|aria-expanded| hidden(?:=|[ >])/);
  for (const group of ADMINISTRATION_GROUPS) for (const entry of group.entries) {
    assert.equal(entry.requiredRole, 'admin');
    assert.equal(studioRoute(entry.href).adminFeature, entry.id);
  }
});
test('only the selected administration destination highlights', () => {
  const html = renderToStaticMarkup(<AdministrationNavigation active="audit" />);
  assert.equal((html.match(/aria-current="page"/g) || []).length, 1);
  assert.match(html, /href="#\/admin\/audit" aria-current="page"/);
});
test('unauthorized roles receive no administration navigation', () => {
  for (const role of ['client', 'affiliate', '', 'unknown'])
    assert.equal(renderToStaticMarkup(<AdministrationNavigation role={role} />), '');
});
test('legacy administration features all remain reachable', () => {
  const covered = [...ADMINISTRATION_GROUPS.flatMap(group => group.entries.map(entry => entry.id)), ...WORKSPACE_FEATURES];
  assert.deepEqual([...covered].sort(), ADMIN_FEATURES.map(feature => feature.id).sort());
  for (const feature of ADMIN_FEATURES)
    assert.deepEqual(studioRoute(`#/admin/${feature.id}`), { screen: 'admin', adminFeature: feature.id });
  assert.deepEqual(studioRoute('#/admin'), { screen: 'admin' });
  assert.deepEqual(studioRoute('#/workspace'), { screen: 'workspace' });
  assert.deepEqual(studioRoute('#/bookings/legacy-123'), { screen: 'bookings', bookingId: 'legacy-123' });
  for (const hash of ['#/admin/unknown', '#/admin/../audit', '#/admin/%61udit']) assert.equal(studioRoute(hash).screen, 'home');
});
test('mobile Admin is a dialog trigger and Workspace is the fourth destination', () => {
  const html = renderToStaticMarkup(<StudioNavigation active="workspace" drawerOpen />);
  assert.equal((html.match(/<a |<button /g) || []).length, 5);
  assert.match(html, /href="#\/workspace" aria-current="page"/);
  assert.match(html, /aria-haspopup="dialog" aria-controls="studio-admin-drawer" aria-expanded="true"/);
});
