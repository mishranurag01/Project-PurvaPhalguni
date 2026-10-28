/** Daily tarot reflections for the full 78-card Rider–Waite–Smith deck.
 * These are reflective interpretations, not fixed predictions.
 * Card order: 22 majors, then Wands/Cups/Swords/Pentacles, Ace through King.
 */
const major: readonly (readonly [string, string])[] = [
  [
    "A new beginning invites curiosity, even if the entire path is not yet visible.",
    "A reversed Fool asks whether impulsiveness or fear is keeping you from a thoughtful beginning."
  ],
  [
    "Your skills and attention can turn an idea into something tangible.",
    "A reversed Magician invites you to notice scattered energy, self-doubt, or attempts to control outcomes."
  ],
  [
    "Quiet observation may reveal what hurried explanations miss.",
    "A reversed High Priestess suggests you may be ignoring your intuition or withholding something important from yourself."
  ],
  [
    "Care, creativity, and patience help worthwhile things grow.",
    "A reversed Empress asks whether overgiving or neglecting your own needs has drained your capacity to nurture."
  ],
  [
    "Healthy structure can make your ambitions and relationships feel secure.",
    "A reversed Emperor asks whether rigidity, fear of losing control, or weak boundaries need attention."
  ],
  [
    "Tradition and guidance can provide a useful foundation for learning.",
    "A reversed Hierophant invites you to question inherited rules and choose values you genuinely understand."
  ],
  [
    "Meaningful connection grows from choices aligned with your values.",
    "A reversed Lovers suggests that conflicting priorities or avoidance of an honest conversation need care."
  ],
  [
    "Focused effort can carry you through competing demands.",
    "A reversed Chariot invites you to slow down and reconsider a direction driven by pressure rather than purpose."
  ],
  [
    "Gentle courage can be stronger than forcing a situation.",
    "A reversed Strength asks you to address self-criticism or exhaustion with patience rather than shame."
  ],
  [
    "Time alone can help you hear your own perspective.",
    "A reversed Hermit warns that useful solitude may be turning into avoidance or isolation."
  ],
  [
    "Life moves through changing seasons, and flexibility creates room for opportunity.",
    "A reversed Wheel of Fortune asks you to notice what remains within your control when circumstances feel uncertain."
  ],
  [
    "Fairness begins with examining facts and accepting responsibility.",
    "A reversed Justice invites you to reconsider a biased judgment or an imbalance you have overlooked."
  ],
  [
    "A pause can reveal an alternative you could not see while pushing forward.",
    "A reversed Hanged Man asks whether you are sacrificing too much or postponing a necessary choice."
  ],
  [
    "An ending can make space for a more honest beginning.",
    "A reversed Death invites you to consider whether attachment to the familiar is prolonging an overdue transition."
  ],
  [
    "Balance grows through moderation, cooperation, and steady adjustment.",
    "A reversed Temperance points toward excess, impatience, or routines that need rebalancing."
  ],
  [
    "Recognizing an attachment is the first step toward choosing more freely.",
    "A reversed Devil asks whether you are ready to loosen a pattern that has limited your independence."
  ],
  [
    "An uncomfortable truth can clear the ground for rebuilding.",
    "A reversed Tower suggests that resisting necessary change may be increasing the pressure you feel."
  ],
  [
    "Hope can return through small acts of trust and renewal.",
    "A reversed Star invites you to care for discouragement without assuming that a difficult moment defines your future."
  ],
  [
    "Uncertainty asks for curiosity rather than premature conclusions.",
    "A reversed Moon encourages you to check assumptions as confusion or hidden worries begin to surface."
  ],
  [
    "Joy and clarity deserve to be acknowledged and shared.",
    "A reversed Sun suggests that comparison, burnout, or unrealistic expectations may be dimming genuine progress."
  ],
  [
    "Reflection helps you recognize growth and choose your next chapter.",
    "A reversed Judgement asks whether harsh self-judgment or avoidance of accountability is keeping you stuck."
  ],
  [
    "Completion offers a moment to honor what you have learned.",
    "A reversed World invites you to finish unfinished business before demanding the next milestone."
  ]
];
const rank: readonly (readonly [string, string])[] = [
  [
    "A fresh opportunity is taking shape and deserves a deliberate first step.",
    "A reversed Ace suggests a promising beginning may need more clarity, timing, or preparation."
  ],
  [
    "Two possibilities invite you to examine priorities before committing.",
    "A reversed Two points to indecision or an imbalance that needs a clearer boundary."
  ],
  [
    "Progress becomes stronger when you share ideas and build with others.",
    "A reversed Three asks whether collaboration, expectations, or plans need repair."
  ],
  [
    "A stable foundation gives you space to appreciate what is working.",
    "A reversed Four suggests that comfort may have become stagnation or that stability needs attention."
  ],
  [
    "Tension can reveal needs that have not yet been expressed clearly.",
    "A reversed Five invites you to seek resolution rather than repeat an exhausting conflict."
  ],
  [
    "Recognition and generosity are meaningful when they remain balanced.",
    "A reversed Six asks whether comparison, pride, or unequal exchange is affecting your choices."
  ],
  [
    "Steady conviction helps you protect what matters without becoming defensive.",
    "A reversed Seven asks whether constant resistance is costing more than the issue deserves."
  ],
  [
    "Momentum builds when you commit your energy to a clear direction.",
    "A reversed Eight suggests delays or overexertion may be asking for a different pace."
  ],
  [
    "Experience gives you resilience, even when progress feels slow.",
    "A reversed Nine asks whether worry or guardedness is making rest difficult."
  ],
  [
    "A major responsibility or milestone calls for perspective and support.",
    "A reversed Ten suggests a burden may need to be shared, simplified, or released."
  ],
  [
    "Curiosity and a willingness to learn can open unexpected doors.",
    "A reversed Page asks whether distraction or fear of looking inexperienced is holding you back."
  ],
  [
    "Determination is useful when paired with awareness of consequences.",
    "A reversed Knight invites you to temper haste, frustration, or an all-or-nothing approach."
  ],
  [
    "Mature care means balancing insight with healthy boundaries.",
    "A reversed Queen asks whether you are neglecting yourself while trying to manage everyone else."
  ],
  [
    "Leadership is most effective when grounded in integrity and consistency.",
    "A reversed King asks whether control, avoidance, or inflexibility is affecting your judgment."
  ]
];
const suit: readonly (readonly [string, string])[] = [
  [
    "In your ambitions and creative life, choose the project that genuinely energizes you.",
    "In your ambitions, notice whether pressure to perform has replaced genuine inspiration."
  ],
  [
    "In relationships and emotional life, give feelings space without expecting others to read your mind.",
    "In relationships, consider whether unspoken needs or old disappointments deserve a gentle conversation."
  ],
  [
    "In decisions and communication, seek evidence and speak with clarity rather than urgency.",
    "In communication, watch for assumptions, rumination, or words that create more conflict than understanding."
  ],
  [
    "In finances, health routines, and practical duties, favor small sustainable actions.",
    "In practical matters, revisit resources, routines, and expectations before taking on more."
  ]
];

export function tarotReflection(cardIndex: number, reversed: boolean): string {
  const orientation = reversed ? 1 : 0;
  const majorCard = cardIndex < 22;
  const suitIndex = majorCard ? 0 : Math.floor((cardIndex - 22) / 14);
  const rankIndex = majorCard ? 0 : (cardIndex - 22) % 14;
  const insight = majorCard ? major[cardIndex][orientation] : rank[rankIndex][orientation];
  const relationships = majorCard
    ? (reversed
      ? 'In relationships, consider where honest communication or stronger boundaries could ease tension.'
      : 'In relationships, let empathy and honest communication guide how you respond to others.')
    : suit[suitIndex][orientation];
  const work = majorCard
    ? (reversed
      ? 'In work or studies, review what feels blocked and identify one manageable adjustment.'
      : 'In work or studies, focus on a realistic step that reflects your longer-term priorities.')
    : (reversed
      ? 'At work or in studies, review expectations and choose progress over unnecessary pressure.'
      : 'At work or in studies, turn this insight into one practical, achievable action.');
  const self = reversed
    ? 'For your personal growth, meet discomfort with curiosity rather than treating it as a failure.'
    : 'For your personal growth, notice what this theme reveals about your strengths and needs.';
  const question = reversed
    ? 'Today, ask yourself what you can gently change instead of trying to force an outcome.'
    : 'Today, ask yourself which small choice would bring your actions closer to your values.';
  return [insight, relationships, work, self, question].join(' ');
}
