/**
 * Canonical local Rider–Waite–Smith deck manifest.
 *
 * Index order is shared with tarotReflection.ts and Card of the Day:
 * 0–21 Major Arcana, then Wands, Cups, Swords and Pentacles;
 * each Minor Arcana suit runs Ace through King.
 *
 * Artwork is served from this repository's public directory. No remote
 * image service is required at runtime.
 */
export type TarotCardGroup = 'Major Arcana' | 'Wands' | 'Cups' | 'Swords' | 'Pentacles';

export interface TarotCard {
  index: number;
  name: string;
  group: TarotCardGroup;
  imagePath: string;
}

const majorCards = [
  ['The Fool', 'the-fool'],
  ['The Magician', 'the-magician'],
  ['The High Priestess', 'the-high-priestess'],
  ['The Empress', 'the-empress'],
  ['The Emperor', 'the-emperor'],
  ['The Hierophant', 'the-hierophant'],
  ['The Lovers', 'the-lovers'],
  ['The Chariot', 'the-chariot'],
  ['Strength', 'strength'],
  ['The Hermit', 'the-hermit'],
  ['Wheel of Fortune', 'wheel-of-fortune'],
  ['Justice', 'justice'],
  ['The Hanged Man', 'the-hanged-man'],
  ['Death', 'death'],
  ['Temperance', 'temperance'],
  ['The Devil', 'the-devil'],
  ['The Tower', 'the-tower'],
  ['The Star', 'the-star'],
  ['The Moon', 'the-moon'],
  ['The Sun', 'the-sun'],
  ['Judgement', 'judgement'],
  ['The World', 'the-world'],
] as const;

const suits = ['Wands', 'Cups', 'Swords', 'Pentacles'] as const;
const ranks = [
  ['Ace', 'ace'],
  ['Two', 'two'],
  ['Three', 'three'],
  ['Four', 'four'],
  ['Five', 'five'],
  ['Six', 'six'],
  ['Seven', 'seven'],
  ['Eight', 'eight'],
  ['Nine', 'nine'],
  ['Ten', 'ten'],
  ['Page', 'page'],
  ['Knight', 'knight'],
  ['Queen', 'queen'],
  ['King', 'king'],
] as const;

const major: TarotCard[] = majorCards.map(([name, slug], index) => ({
  index,
  name,
  group: 'Major Arcana',
  imagePath: encodeURI(`/Tarot Cards/Major Arcana/${slug}-480.webp`),
}));

const minor: TarotCard[] = suits.flatMap((suit, suitIndex) =>
  ranks.map(([rank, slug], rankIndex) => ({
    index: 22 + suitIndex * 14 + rankIndex,
    name: `${rank} of ${suit}`,
    group: suit,
    imagePath: encodeURI(`/Tarot Cards/Minor Arcana/${suit}/${slug}-of-${suit.toLowerCase()}-480.webp`),
  })),
);

export const tarotDeck: readonly TarotCard[] = [...major, ...minor];

export function getTarotCard(index: number): TarotCard {
  const card = tarotDeck[index];
  if (!card) throw new RangeError(`Unknown tarot card index: ${index}`);
  return card;
}
