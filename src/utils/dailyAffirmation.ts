const affirmations = [
  'I can take one thoughtful step today.',
  'I make room for curiosity and a fresh perspective.',
  'I can pause before choosing my next step.',
  'My pace can reflect what matters to me.',
  'I can meet this day with patience.',
  'Small acts of care are worth my attention.',
  'I can ask for help and offer kindness.',
  'I give myself room to learn.',
  'I can appreciate something ordinary today.',
  'I choose words that reflect care and respect.',
  'I can begin again with what I have learned.',
  'I make space for rest and reflection.',
  'I can listen with openness and choose with care.',
  'Today offers another opportunity to act on my values.',
];
/** Shared calendar: 04:00 Asia/Kolkata (UTC+05:30), independent of visitor timezone. */
export function dailyAffirmation(date = new Date()) {
  const day = Math.floor((date.getTime() + 90 * 60000) / 86400000);
  return affirmations[((day % affirmations.length) + affirmations.length) % affirmations.length];
}
