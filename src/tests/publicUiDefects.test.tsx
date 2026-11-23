import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { SixfoldJourney } from '../components/public/SixfoldJourney';
import { ChartStatusDisplay } from '../components/public/ChartStatusDisplay';
import WishlistPage from '../components/public/WishlistPage';
import { DEMO_SERVICES } from '../services/demoData';
import { readFileSync } from 'node:fs';

test('locked Sixfold cards hide prices and arrows beneath the full-card overlay', () => {
  const markup = renderToStaticMarkup(<SixfoldJourney services={DEMO_SERVICES} onBookService={() => {}} reducedMotion />);
  const cards = [...markup.matchAll(/<article\b[\s\S]*?<\/article>/g)].map(match => match[0]);
  assert.equal(cards.length, 6);
  for (const card of cards) {
    if (!card.includes('Locked — coming soon')) continue;
    assert.match(card, /absolute inset-0 z-40/);
    assert.match(card, /backdrop-blur-\[5px\]/);
    assert.match(card, /Coming Soon/);
    assert.doesNotMatch(card, /Payable price:|Original price:|Discounted reference price:|data-service-action="Book|lucide-arrow-right/);
  }
  assert.ok(cards.some(card => card.includes('Locked — coming soon')));
  assert.ok(cards.some(card => card.includes('Payable price:')));
});

test('observation time, date and location share a readable serif value style', () => {
  const markup = renderToStaticMarkup(<ChartStatusDisplay
    location={{ latitude: 28.6139, longitude: 77.209, place: 'New Delhi, Delhi', timezone: 5.5, source: 'manual' }}
    timestamp={new Date('2026-11-23T12:00:00Z')}
    localTime="5:30 PM"
    onRefresh={() => {}}
    onChangeLocation={() => {}}
  />);
  const paragraphs = [...markup.matchAll(/<p class="([^"]+)"[^>]*>([^<]*)<\/p>/g)];
  const valueFor = (text: RegExp) => paragraphs.find(match => text.test(match[2]))?.[1];
  const time = valueFor(/5:30/);
  assert.ok(time);
  assert.equal(valueFor(/23 November/), time);
  assert.equal(valueFor(/New Delhi, Delhi/), time);
  assert.match(time, /text-2xl.*font-semibold.*leading-tight.*tabular-nums.*sm:text-3xl/);
  assert.equal((markup.match(/Liberation Serif/g) || []).length, 3);
  assert.match(markup, /UTC\+05:30/);
});

test('wishlist starts with eight responsive skeleton slots and no premature empty state', () => {
  const markup = renderToStaticMarkup(<WishlistPage />);
  assert.equal((markup.match(/data-wishlist-skeleton-card/g) || []).length, 8);
  assert.match(markup, /aria-label="Loading gift collection"/);
  assert.match(markup, /motion-safe:animate-pulse/);
  assert.doesNotMatch(markup, /No products to display yet|Product gallery is temporarily unavailable/);
  const message = 'A gift is never an obligation. Gifts do not affect appointment availability, priority, advice, or outcomes. No private delivery address is published on this page. Please review the delivery information provided by Amazon before ordering.';
  assert.ok(markup.endsWith(`<p class="mt-10 text-xs text-[#AFA69B]">${message}</p></main>`));
  assert.doesNotMatch(markup, /id="privacy-heading"/);
});

test('header uses a solid background and the existing testing notice is session scoped', () => {
  const header = readFileSync('src/components/public/PublicHeader.tsx', 'utf8');
  const html = readFileSync('index.html', 'utf8');
  const notice = readFileSync('src/testingNotice.ts', 'utf8');
  assert.match(header, /sticky top-0 z-40 w-full bg-\[#FAF8F5\]/);
  assert.doesNotMatch(header, /bg-gradient-to-b from-\[#FAF8F5\]/);
  assert.match(html, /Testing Phase — This website is under development\. Features and responses are for testing and may not reflect expected behaviour\./);
  assert.match(notice, /sessionStorage\.getItem\(key\)/);
  assert.match(notice, /sessionStorage\.setItem\(key, '1'\)/);
});
