import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appHref, stripAppBase } from '../shared/appNavigation';
import { resolveAppRoute } from '../shared/appRoutes';
import { githubPagesFallback } from '../../scripts/githubPagesFallback';

test('root and repository bases resolve the same routes without double prefixes', () => {
  for (const base of ['/', '/Project-PurvaPhalguni/']) {
    for (const route of ['/', '/about', '/feedback', '/client', '/ram-shalaka', '/ayurveda/kapha', '/ayurveda/pitta', '/ayurveda/vata', '/abracadabra']) {
      const href = appHref(route, base);
      assert.equal(appHref(href, base), href);
      assert.equal(stripAppBase(href, base), route);
      assert.equal(resolveAppRoute(href, base), route === '/abracadabra' ? '/404' : route);
    }
    assert.equal(appHref('/policy?document=privacy#details', base), (base === '/' ? '' : '/Project-PurvaPhalguni') + '/policy?document=privacy#details');
    for (const external of ['https://example.com/page', 'mailto:a@example.com', 'tel:+123', '//example.com/page', '#closing', '/api/messages', '/api?query=1']) assert.equal(appHref(external, base), external);
  }
  assert.equal(appHref('/about//', '/Project-PurvaPhalguni/'), '/Project-PurvaPhalguni/about');
  assert.equal(appHref('/Project-PurvaPhalguni-wrong/about', '/Project-PurvaPhalguni/'), '/Project-PurvaPhalguni/Project-PurvaPhalguni-wrong/about');
});
test('GitHub fallback boots the built app without changing the URL and keeps a static return link', () => {
  const result = githubPagesFallback('<head></head><div id="root"></div><script src="/Project-PurvaPhalguni/assets/main.js"></script>', '<body><main>Lost among the stars <a href="/">Home</a></main></body>', '/Project-PurvaPhalguni/');
  assert.match(result,/href="\/Project-PurvaPhalguni\/"/);
  assert.match(result,/assets\/main.js/);
  assert.match(result,/noindex/);
  assert.doesNotMatch(result,/location\.|http-equiv/);
});
