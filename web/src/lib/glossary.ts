// Every trading word on the site, in plain English. The "?" bubbles and the
// Guide page both read from here, so each word is explained the same way.

export interface Term {
  word: string;
  text: string;
}

export const GLOSSARY = {
  pump: { word: "PUMP", text: "Kairos thinks the price will probably go up in the next 16 hours. It pretend-buys." },
  dump: { word: "DUMP", text: "Kairos thinks the price will probably go down. This is only a warning: Kairos never bets on prices falling." },
  skip: { word: "SKIP", text: "Kairos isn't sure which way the price will go, so the best move is to wait. This is the most common answer." },
  confidence: {
    word: "Confidence",
    text: "How sure Kairos is about its call. 60% means: in past tests, calls like this went the right way about 6 times out of 10. Never a promise.",
  },
  chance: {
    word: "Chance up / down",
    text: "The chance that the price makes a big move up, or a big move down, in the next 16 hours. Most of the time neither happens.",
  },
  buyAt: { word: "Buy at", text: "The price to buy at: the price when the call was made." },
  stopLoss: {
    word: "Stop loss",
    text: "A safety exit. If the price falls to this level, sell everything so the loss stays small. Every PUMP call has one.",
  },
  target: {
    word: "Target",
    text: "Prices where you sell a piece and keep the profit. Target 1 is the closest and easiest to reach, target 5 the farthest.",
  },
  reached: {
    word: "Reached before",
    text: "In tests on past prices, how often the price got to this target after a call like this one.",
  },
  moneyIn: {
    word: "Money to put in",
    text: "How much of your money to use, sized so that hitting the stop loss costs only your chosen risk (1% by default).",
  },
  risk: {
    word: "× risk",
    text: "Results are measured in units of risk. 1× risk is what you lose if the stop loss is hit (1% of the account by default). +2× risk means you won twice that.",
  },
  support: { word: "Support", text: "A price where the price often stopped falling and bounced back up. A floor." },
  resistance: { word: "Resistance", text: "A price where the price often stopped rising and turned back down. A ceiling." },
  candle: {
    word: "Candle (bar)",
    text: "One bar on the chart shows one period of time, like 1 hour. Green: the price went up in that time. Red: it went down. The thin lines show the highest and lowest price.",
  },
  average: {
    word: "Average line",
    text: "The average price of the last 20 or 50 bars. When the price is above it, the trend is usually up.",
  },
  rsi: {
    word: "RSI (speed meter)",
    text: "The small panel under the chart, from 0 to 100. Above 70: the price rose fast and may cool down. Below 30: it fell fast and may bounce.",
  },
  volume: { word: "Volume", text: "How much was traded. The bars at the bottom of the chart: taller means more people were buying and selling." },
  winRate: { word: "Trades that made money", text: "The share of finished trades that ended with a profit, after fees." },
  avgResult: {
    word: "Average result",
    text: "What one trade gave on average, in × risk. Above 0 means the trades made money overall. The most important number.",
  },
  likelyRange: {
    word: "Likely range",
    text: "With few trades, luck plays a big part. The real average is probably somewhere in this range. If the range includes 0, it's not proven yet.",
  },
  biggestDrop: {
    word: "Biggest drop",
    text: "The worst fall of the account from its highest point. Going from $1,100 down to $990 is a 10% drop.",
  },
  buyHold: {
    word: "Just holding",
    text: "What you would have made by simply buying the same coins on day one and never selling. Kairos should beat this to be worth using.",
  },
  moneyRatio: {
    word: "Won ÷ lost",
    text: "All money won divided by all money lost. Above 1 means more was won than lost.",
  },
  streak: { word: "Losses in a row", text: "The most losing trades that came one after another. Even good systems have long streaks." },
  dumpRight: { word: "DUMP warnings right", text: "How often the price really fell after a DUMP warning." },
  practice: {
    word: "Practice trading",
    text: "Trading with pretend money. Kairos buys and sells by itself on every scheduled PUMP call, so you can see how it would have done without risking real money.",
  },
  notProven: {
    word: "Not proven yet",
    text: "In tests on past prices, following the calls made less money than just holding the coins, after fees. Treat calls as practice.",
  },
  coolingDown: {
    word: "Taking a break",
    text: "After several losing trades in a row, Kairos stops opening new practice trades for a while. Real traders do this too, to avoid chasing losses.",
  },
  tooSmall: {
    word: "Too small",
    text: "The coin is traded less than $50M a day. Small coins jump around unpredictably, so Kairos gives no call.",
  },
  backtest: {
    word: "Test on past prices",
    text: "Kairos replays the last few years as if it had traded back then, with fees. It only uses data it could have known at that moment.",
  },
  honestChances: {
    word: "Honest chances",
    text: "When Kairos says 60%, the price should really go up about 60% of the time. This table checks that on past prices.",
  },
  reportCard: {
    word: "Report card",
    text: "16 hours after every regular check, Kairos looks at what the price really did. Up first: it rose by one step before it fell by one step. Down first: the other way round. One step is 1.5 times the coin's usual 4-hour move, the same rule as in its tests, so real life can be compared with the tests. A good PUMP goes up first more often than down first.",
  },
  btcMood: {
    word: "Bitcoin's mood",
    text: "Whether Bitcoin itself was rising, falling or flat. Most coins follow Bitcoin, so this matters a lot.",
  },
  setup: {
    word: "Situation",
    text: "Bounce: the price was near a floor (support). Breakout: the price just went above its recent high. Other: neither.",
  },
  myPractice: {
    word: "Your own practice",
    text: "Pretend money that only you trade. You pick the coin, the stop loss and the targets. Kairos never trades here, and your results are kept apart from Kairos's, so you can compare.",
  },
  sellNow: {
    word: "Sell now",
    text: "Sells everything you still hold at the price of the moment you press it. The worker records it within a few minutes.",
  },
  fees: {
    word: "Fees",
    text: "Every buy and sell pays the exchange a 0.1% fee, and the price you get is usually a little worse than the screen price. All results include both.",
  },
  buyAtPrice: {
    word: "Buy at a price",
    text: "An order that waits. You pick a price below the price now, and it buys only if the price falls to yours before the order ends. If it never gets there, nothing is bought. Your money is set aside while it waits.",
  },
  hotCoins: {
    word: "Hot coins",
    text: "Big coins that are in several news stories today and are traded much more than usual. Hot means people are paying attention, not that the price will go up.",
  },
  newsBrake: {
    word: "News brake",
    text: "A safety rule. If big bad news about a coin came out in the last day, like a hack or a ban, Kairos turns a PUMP into SKIP and waits. It counts each time whether waiting avoided a loss or missed a win.",
  },
  nextCheck: {
    word: "Next check",
    text: "Kairos reads 4-hour bars, so its answer can only change when one closes: 07:00, 11:00, 15:00, 19:00, 23:00 and 03:00 WIB. Favorites are checked a few minutes after each. Other coins are checked when you open them on the Trade it myself page or on a trade screen, or when you press Analyze now.",
  },
  replan: {
    word: "Plan for another price",
    text: "When the price has moved since Kairos's check, or when you buy at a price, the website applies Kairos's own stop loss and target rules to that price. It is not a new check: PUMP, SKIP or DUMP is still the answer from the last check.",
  },
} satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;

/** Words the worker stores, as a beginner would say them. */
export const PLAIN: Record<string, string> = {
  up: "rising",
  down: "falling",
  sideways: "flat",
  support_bounce: "bounce from a floor",
  breakout: "breakout",
  other: "other",
  high: "high",
  low: "low",
  normal: "normal",
  stop: "stop loss",
  breakeven: "sold at buy price",
  tp5: "all targets",
  time: "3-day limit",
  manual: "you sold",
  "big news": "big news",
  "no big news": "no big news",
};

export function plainWord(tag: string | null | undefined): string {
  if (!tag) return "";
  return PLAIN[tag] ?? tag.replace(/_/g, " ");
}
