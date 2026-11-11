import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkspaceHub } from '../../studio/src/WorkspaceHub';
import { WorkspaceContext } from '../../studio/src/WorkspaceContext';
import { StudioManagementPanel } from '../components/admin/StudioManagementPanel';
import { WorkspaceState } from '../components/admin/WorkspaceState';
import { ContextTabs } from '../components/admin/ContextTabs';
import { ADMIN_FEATURES } from '../shared/adminFeatures';
import { ADMINISTRATION_GROUPS } from '../../studio/src/navigationConfig';
import { studioRoute } from '../shared/adminRoutes';
const noop = () => {};
test('Workspace collections preserve every legacy tool and every link remains routable', () => {
  const html = renderToStaticMarkup(<WorkspaceHub onNavigate={noop} />);
  assert.equal((html.match(/role="tab"/g) || []).length, 3);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 3);
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]);
  assert.equal(links.length, 7);
  for (const href of links) assert.notEqual(studioRoute(href).screen, 'home');
  const ids = [...ADMINISTRATION_GROUPS.flatMap(group => group.entries.map(entry => entry.id)), ...links.flatMap(href => studioRoute(href).adminFeature || [])];
  for (const feature of ADMIN_FEATURES) assert.ok(ids.includes(feature.id), feature.id);
});
test('contextual routes keep both booking and communication entry points', () => {
  const bookings = renderToStaticMarkup(<WorkspaceContext screen="bookings" onNavigate={noop} />);
  assert.match(bookings, /href="#\/bookings" aria-current="page"/);
  assert.match(bookings, /href="#\/admin\/bookings"/);
  const messages = renderToStaticMarkup(<WorkspaceContext screen="admin" feature="studio" onNavigate={noop} />);
  for (const href of ['#/messages', '#/notifications', '#/admin/studio']) assert.ok(messages.includes(href));
  assert.equal((messages.match(/aria-current="page"/g) || []).length, 1);
});
test('contextual communication panels stay mounted and manual sending remains disabled without an eligible booking', () => {
  const html = renderToStaticMarkup(<StudioManagementPanel contextual />);
  assert.equal((html.match(/role="tab"/g) || []).length, 3);
  assert.equal((html.match(/role="tabpanel"/g) || []).length, 3);
  assert.match(html, /Manual WhatsApp template/);
  assert.match(html, /Notification center/);
  assert.match(html, /disabled=""[^>]*>Open in WhatsApp for manual sending/);
  assert.match(html, /No message is sent automatically/);
  assert.doesNotMatch(renderToStaticMarkup(<StudioManagementPanel />), /role="tab"/);
});
test('feedback states announce loading, errors and permissions without announcing empty content as an error', () => {
  for (const kind of ['loading', 'empty', 'error', 'permission'] as const) {
    const html = renderToStaticMarkup(<WorkspaceState kind={kind} title="State title">State guidance</WorkspaceState>);
    assert.match(html, /State title/); assert.match(html, /State guidance/);
    if (kind === 'loading') assert.match(html, /role="status"/);
    if (kind === 'error' || kind === 'permission') assert.match(html, /role="alert"/);
    if (kind === 'empty') assert.doesNotMatch(html, /role="alert"/);
  }
});
test('tabs expose a single selected tab and matching focus targets', () => {
  const html = renderToStaticMarkup(<ContextTabs id="sample" label="Sample" tabs={[{id:'one',label:'One'},{id:'two',label:'Two'}]} active="two" onSelect={noop} />);
  assert.equal((html.match(/aria-selected="true"/g) || []).length, 1);
  assert.match(html, /id="sample-tab-two" aria-controls="sample-panel-two" aria-selected="true" tabindex="0"/);
});
