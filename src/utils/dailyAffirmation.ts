const affirmations = [
'You are becoming everything you once dreamed of becoming.',
'What is meant for you is finding its way to you effortlessly.',
'You attract beautiful opportunities, meaningful connections, and endless abundance.',
'The universe is aligning beautiful possibilities in your favour.',
'You are releasing what no longer serves you and welcoming everything that helps you bloom.',
'Every day, you are growing closer to the life your heart has always envisioned.',
'You hold the power to change your life in ways you have yet to imagine.',
'You are capable of creating a future more beautiful than your past.',
'You carry within you everything you need to become extraordinary.',
'You are not defined by where you have been, but by where you choose to go.',
'You have the strength to turn your deepest dreams into reality.',
'You are worthy of every beautiful thing life has to offer.',
'You possess the courage to rewrite the story of your life.',
'You are becoming someone your younger self would be proud of.',
'You have the power to transform your struggles into wisdom and your dreams into purpose.',
'You are allowed to outgrow the life you once thought was meant for you.',
'You are attracting opportunities that align with your highest potential.',
'You have the ability to create light even during your darkest moments.',
'You are more powerful than the doubts that try to hold you back.',
'You deserve a life filled with peace, purpose, love, and abundance.',
'You are growing into the person you were always capable of becoming.',
'You have the power to begin again, no matter how many times life has challenged you.',
'You are not behind in life; your journey is unfolding at its own beautiful pace.',
'You carry a universe of possibilities within your heart.',
'You are capable of turning ordinary moments into extraordinary beginnings.',
'You have the freedom to choose a different path whenever your soul calls for change.',
'You are worthy of the same kindness and compassion you offer to others.',
'You are becoming stronger, wiser, and more confident with every passing day.',
'You have the power to build a life that feels as beautiful as it looks.',
'You are not waiting for a miracle; you are becoming the reason one happens.',
'You are destined to discover possibilities beyond what you can currently see.',
'The universe is quietly arranging beautiful things in your favour.',
'Even when you cannot see the path, the universe is finding a way for you.',
'You are supported by forces greater than the obstacles standing before you.',
'The stars may illuminate your path, but you hold the power to shape your destiny.',
'You are capable of achieving extraordinary things when you believe in your own potential.',
'The universe is opening doors you never imagined could exist.',
'Your dreams are not too big; they are invitations to discover how far you can go.',
'You are never truly starting from nothing; you carry the wisdom of generations within you.',
'Your ancestors walked countless paths so that you could discover your own.',
'The strength of your forefathers lives within you, guiding you towards courage and purpose.',
'You carry the blessings, hopes, and unfinished dreams of those who came before you.',
'May the wisdom of your ancestors guide your decisions and the courage of your heart guide your journey.',
'The universe has countless possibilities waiting for you to discover them.',
'What appears to be a closed door may be the universe guiding you towards a better one.',
'You are being gently guided towards experiences that will help your soul grow.',
'The same universe that created the stars has given you the ability to create something beautiful.',
'You are worthy of receiving the abundance, happiness, and opportunities you seek.',
'Every step you take with faith brings you closer to the future you envision.',
'The universe is not asking you to have everything figured out; it is inviting you to keep moving.',
'You have the power to turn your intentions into actions and your actions into extraordinary achievements.',
'The prayers of generations before you echo through the courage you carry today.',
'You are the continuation of a thousand stories, and you have the freedom to write your own.',
'Even in moments of uncertainty, you can trust that new possibilities are taking shape.',
'The universe is vast, and so are the possibilities waiting within your life.',
'You are not merely waiting for destiny to unfold; you are helping create it with every choice you make.',
'You are the architect of your own destiny, creating a life filled with clarity and purpose.',
'The universe is conspiring in silent, beautiful harmony with your highest aspirations.',
'Your present challenges are only preparing you for the remarkable breakthroughs ahead.',
'You possess an inner fortitude that guarantees your growth through every experience.',
'With every breath, you welcome clarity and release every unnecessary worry.',
'Your mind is a fertile ground where small intentions bloom into life-changing realities.',
'You deserve a deep, unshakable peace that no external circumstance can disturb.',
'The story of your life is continuously expanding into something richer and more meaningful.',
'You carry the wisdom to turn every road-block into a stepping stone forward.',
'Your self-worth is absolute, whole, and independent of anyone else’s approval.',
'You are quietly aligning your energy with peace, joy, and meaningful progress.',
'The kindness and good energy you give to the world returns to you in unexpected ways.',
'You have the clarity to focus on what truly matters and let go of the rest.',
'Your heart is a constant source of strength, warmth, and quiet confidence.',
'You walk into every new chapter knowing that you belong right where you are.',
'You have the ability to turn simple daily efforts into extraordinary long-term wins.',
'You are letting go of perfectionism and embracing the beauty of steady progress.',
'Your intuition is a reliable guide, constantly leading you toward what is right for you.',
'You forgive yourself for past mistakes, knowing they were essential lessons along the way.',
'The potential of your future expands every time you trust yourself a little more.',
'You carry yourself with a natural calm that stays steady even in uncertain times.',
'Your body, mind, and spirit are aligning to create a life of balance and wellness.',
'You are cultivating an inner quiet that protects your energy and keeps you grounded.',
'Your capacity to feel joy, give love, and experience peace grows stronger every day.',
'You are standing at the edge of fresh opportunities ready to welcome your next step.',
'The strength of those who came before you flows through your actions every day.',
'You are shedding old expectations to make room for the life you truly want.',
'Your words carry power, encouragement, and the ability to bring positive change.',
'You approach life’s uncertainties with curiosity rather than fear.',
'The effort you invest in yourself today will yield blessings for years to come.',
'You are an essential part of the world around you, leaving light wherever you go.',
'Your spirit is resilient, rising with fresh grace after every difficult season.',
'You set healthy boundaries that honor your peace and protect your time.',
'The quiet work you do behind the scenes is building something genuinely great.',
'You are stepping out of self-doubt and stepping fully into your own capability.',
'Your presence brings reassurance, warmth, and stability to those around you.',
'You give yourself permission to grow at your own pace without comparing your path to others.',
'Your inner wisdom is gently steering you away from distractions and toward your true goals.',
'You are a constant creator, turning fresh ideas into meaningful results.',
'Your capacity for deep resilience is matched by your commitment to staying true to yourself.',
'You learn quickly from every setback, turning hard experiences into lasting insight.',
'The direction of your life is constantly moving toward greater understanding and peace.',
'You deserve rest and quiet moments, knowing they fuel your strength for the journey.',
'Your confidence in your future stays strong, even when the next step is not fully visible.',
'You naturally attract people who respect your journey, share your values, and lift you up.',
'The choices you make today are building a foundation of strength for your future self.',
'You are constantly evolving into a clearer, wiser, and more grounded version of yourself.',
'Your gratitude opens your eyes to the abundance already present around you.',
'You carry yourself with quiet dignity, knowing your journey has deep value.',
'The courage inside you is far greater than any doubt trying to slow you down.',
'You nourish your mind with thoughts that bring hope, focus, and renewed energy.',
'Your journey is completely unique, meant to be lived authentically on your own terms.',
'You have the courage to stay anchored in your values, even when the world is noisy.',
'Every intentional step you take is crafting a life you will be proud to look back on.',
'You are tending to your mind and spirit with patience, respect, and daily care.',
'The horizon ahead of you is wide open, full of quiet victories waiting to unfold.'  
];
/** An IST day starts at 04:00, regardless of the visitor's timezone. */
const STORAGE_KEY = 'purvaphalguni:affirmation:daily:v2';
const DAY_MS = 86400000;
const IST_OFFSET_MS = 330 * 60000;
const ROLLOVER_HOUR_MS = 4 * 3600000;
let memorySaved: { day: number; text: string } | null = null;

export function affirmationDay(date = new Date()): number {
  return Math.floor((date.getTime() + IST_OFFSET_MS - ROLLOVER_HOUR_MS) / DAY_MS);
}

export function millisecondsUntilNextAffirmation(date = new Date()): number {
  const shifted = date.getTime() + IST_OFFSET_MS - ROLLOVER_HOUR_MS;
  return DAY_MS - ((shifted % DAY_MS + DAY_MS) % DAY_MS);
}

export function dailyAffirmation(date = new Date()): string {
  const day = affirmationDay(date);
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (parsed && typeof parsed === 'object' && 'day' in parsed && 'text' in parsed &&
            parsed.day === day && typeof parsed.text === 'string' && affirmations.includes(parsed.text)) {
          memorySaved = { day, text: parsed.text };
          return parsed.text;
        }
      }
    } catch {
      // Invalid or blocked storage must not prevent an affirmation.
    }
  }
  if (memorySaved?.day === day) return memorySaved.text;

  const random = typeof globalThis.crypto?.getRandomValues === 'function'
    ? globalThis.crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000
    : Math.random();
  const selected = affirmations[Math.floor(random * affirmations.length)];
  memorySaved = { day, text: selected };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ day, text: selected }));
    } catch {
      // Storage may be unavailable in restricted browsing contexts.
    }
  }
  return selected;
}
