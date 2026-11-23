import React from 'react';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { SixfoldJourney } from '../components/public/SixfoldJourney';
import { ChartStatusDisplay } from '../components/public/ChartStatusDisplay';
import WishlistPage from '../components/public/WishlistPage';
import { DEMO_SERVICES } from '../services/demoData';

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
  assert.match(time, /font-serif.*text-2xl.*font-semibold.*leading-tight.*tabular-nums.*sm:text-3xl/);
  assert.match(markup, /UTC\+05:30/);
});

test('wishlist starts with eight responsive skeleton slots and no premature empty state', () => {
  const markup = renderToStaticMarkup(<WishlistPage />);
  assert.equal((markup.match(/data-wishlist-skeleton-card/g) || []).length, 8);
  assert.match(markup, /aria-label="Loading gift collection"/);
  assert.match(markup, /motion-safe:animate-pulse/);
  assert.doesNotMatch(markup, /No products to display yet|Product gallery is temporarily unavailable/);
});
