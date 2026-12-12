import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { getTarotCard, tarotDeck } from '../utils/tarotDeck';

test('the local tarot manifest contains all 78 cards in canonical order', () => {
  assert.equal(tarotDeck.length, 78);
  assert.deepEqual(
    [0, 21, 22, 35, 36, 49, 50, 63, 64, 77].map(index => getTarotCard(index).name),
    [
      'The Fool',
      'The World',
      'Ace of Wands',
      'King of Wands',
      'Ace of Cups',
      'King of Cups',
      'Ace of Swords',
      'King of Swords',
      'Ace of Pentacles',
      'King of Pentacles',
    ],
  );
});

test('every tarot card maps to a unique image that exists in public assets', () => {
  const paths = tarotDeck.map(card => card.imagePath);
  assert.equal(new Set(paths).size, 78, 'card image paths must be unique');

  for (const card of tarotDeck) {
    const relativePath = decodeURI(card.imagePath).replace(/^\//, '');
    assert.ok(
      existsSync(resolve(process.cwd(), 'public', relativePath)),
      `Missing local image for ${card.name}: ${card.imagePath}`,
    );
  }
});

test('the manifest contains exactly 22 major and 14 cards per minor suit', () => {
  assert.equal(tarotDeck.filter(card => card.group === 'Major Arcana').length, 22);
  for (const suit of ['Wands', 'Cups', 'Swords', 'Pentacles']) {
    assert.equal(tarotDeck.filter(card => card.group === suit).length, 14, suit);
  }
});

test('unknown card indexes fail clearly', () => {
  assert.throws(() => getTarotCard(-1), RangeError);
  assert.throws(() => getTarotCard(78), RangeError);
});
