// Lantern Tide species table. Depth is the lure depth band (0 surface, 1 deep)
// where the species likes to cruise; value is coins, fight is reel difficulty.
// Temperament shapes behaviour: darters bite fast and dart, fighters surge
// long and hard, shy fish need jigging, bold fish rush in, lazy fish amble.
export const SPECIES = [
  { name: 'Ember Minnow', emoji: '🐟', depth: 0.16, size: 0.55, value: 6,   fight: 0.35, rarity: 34, hue: '#ffb37a', belly: '#ffe3c2', temper: 'darter' },
  { name: 'Dusk Perch',   emoji: '🐠', depth: 0.30, size: 0.75, value: 12,  fight: 0.55, rarity: 26, hue: '#f28bb4', belly: '#ffd9e8', temper: 'bold' },
  { name: 'River Trout',  emoji: '🐟', depth: 0.45, size: 0.95, value: 22,  fight: 0.8,  rarity: 18, hue: '#7fd4c1', belly: '#e2fff4', temper: 'darter' },
  { name: 'Lantern Bass', emoji: '🐡', depth: 0.58, size: 1.15, value: 38,  fight: 1.1,  rarity: 11, hue: '#8fb7ff', belly: '#e6efff', temper: 'fighter' },
  { name: 'Mud Catfish',  emoji: '🐟', depth: 0.78, size: 1.35, value: 60,  fight: 1.35, rarity: 7,  hue: '#b79ced', belly: '#efe7ff', temper: 'lazy' },
  { name: 'Golden Carp',  emoji: '✨', depth: 0.68, size: 1.2,  value: 130, fight: 1.5,  rarity: 3,  hue: '#ffd24d', belly: '#fff3c4', temper: 'shy' },
  { name: 'Moon Koi',     emoji: '🌙', depth: 0.9,  size: 1.6,  value: 400, fight: 1.9,  rarity: 1,  hue: '#f4f7ff', belly: '#ffffff', temper: 'fighter' },
];

// Every fish in the water has a name and its own weight — land a heavier
// one than your best and the pier celebrates a new personal record.
export const FISH_NAMES = [
  'Mochi', 'Pudding', 'Sable', 'Comet', 'Biscuit', 'Willow', 'Pesto', 'Noodle',
  'Amber', 'Clover', 'Figaro', 'Miso', 'Pepper', 'Saffron', 'Taffy', 'Umbra',
  'Velvet', 'Wasabi', 'Yuzu', 'Zephyr', 'Bramble', 'Cinder', 'Dumpling', 'Ember',
];

// Quality tiers (inspired by journal-driven fishing games): every individual
// fish rolls a quality; rarer qualities glow in the water and sell for more.
export const QUALITIES = [
  { id: 'dusk', label: '', mult: 1, chance: 0.62, hue: null },
  { id: 'shimmering', label: '✦ Shimmering', mult: 1.6, chance: 0.24, hue: '#bfe9ff' },
  { id: 'gilded', label: '✦✦ Gilded', mult: 2.6, chance: 0.10, hue: '#ffd24d' },
  { id: 'prismatic', label: '✦✦✦ Prismatic', mult: 4.5, chance: 0.04, hue: '#ff9ecf' },
];

// Tonight's Special: pier customers order a species; landing it pays a bonus
// on top, then the next customer steps up. A reason for one more cast.
export const CUSTOMERS = [
  'Old Wen the noodle man', 'Auntie Pearl', 'the lighthouse keeper',
  'two hungry twins', 'a travelling poet', 'Miso the cat (again)',
  'the ferry captain', 'Grandma Sorrel',
];

// One-line story beats for each customer (visual-novel flavour): a plea when
// they order, and a thank-you when you serve them.
export const CUSTOMER_LINES = {
  'Old Wen the noodle man': ['“Broth is ready. It only lacks a hero.”', '“Ah — the soup sings tonight!”'],
  'Auntie Pearl': ['“For my granddaughter’s birthday supper, dear.”', '“She’ll remember this meal forever.”'],
  'the lighthouse keeper': ['“Forty years I’ve watched this bay. Feed an old light?”', '“The beam burns brighter tonight.”'],
  'two hungry twins': ['“We split everything. Even wishes.”', '“Best. Evening. Ever!”'],
  'a travelling poet': ['“I trade verses for supper. One fish, one poem.”', '“‘Lanterns lean to hear the tide…’ — yours.”'],
  'Miso the cat (again)': ['Miso stares. Miso has always stared.', 'Miso purrs. The pier is at peace.'],
  'the ferry captain': ['“Last crossing at moonrise. Make it a feast.”', '“Crew eats like captains tonight!”'],
  'Grandma Sorrel': ['“My late husband swore by this pier, you know.”', '“He’d have tipped his hat to you.”'],
};

// Roguelite blessings: every few catches the lantern offers a choice of
// three. Pick one; it shapes the rest of your evening.
export const BLESSINGS = [
  { id: 'time', icon: '🕯️', name: 'Longer Dusk', desc: '+20 seconds of evening light' },
  { id: 'value', icon: '🏮', name: 'Lantern’s Favour', desc: '+15% catch value, all evening' },
  { id: 'window', icon: '🎯', name: 'Patient Hands', desc: 'Bite windows last 40% longer' },
  { id: 'shield', icon: '🐱', name: 'Miso’s Guard', desc: 'Your next lost streak is forgiven' },
  { id: 'coins', icon: '🪙', name: 'Tide’s Tithe', desc: '+60 coins, right now' },
  { id: 'quality', icon: '✦', name: 'Prismatic Luck', desc: 'Rarer fish qualities, all evening' },
];

// Easter-egg fish: rare, original, and never announced. Each has its own
// look, catch card, sound and secret album slot (shown as ??? until found).
// `when` gates the shyest ones: the Sleepy Moonfish only wakes in the Deep
// Night, the Rainbow Fish only shows its colours in the Golden Hour.
export const SECRETS = [
  { id: 'lantern', name: 'Paper Lanternfish', emoji: '🏮', depth: 0.5, size: 1.0,
    value: 180, fight: 1.15, hue: '#ffb35c', belly: '#fff0d0', temper: 'shy', when: 'any',
    given: 'Pell', pun: 'It carries its own evening with it.',
    gift: 'Its light lingers: fish notice your lure twice as fast for 25s!' },
  { id: 'bell', name: 'Miso’s Bell Catfish', emoji: '🔔', depth: 0.8, size: 1.3,
    value: 150, fight: 1.25, hue: '#c9a7eb', belly: '#f3eaff', temper: 'lazy', when: 'any',
    given: 'Jingle', pun: 'Miso has been looking for that bell for years.',
    gift: 'Miso forgives everything: your streak is guarded!' },
  { id: 'bottle', name: 'Message-in-a-Bottle Fish', emoji: '🍾', depth: 0.62, size: 0.95,
    value: 95, fight: 0.9, hue: '#7fd4c1', belly: '#eafff6', temper: 'bold', when: 'any',
    given: 'Postie', pun: 'Special delivery, slightly damp.',
    gift: 'Reading the note, time politely waits: +10 seconds!' },
  { id: 'purse', name: 'Coin-Purse Fish', emoji: '🪙', depth: 0.42, size: 1.05,
    value: 70, fight: 1.0, hue: '#ffd24d', belly: '#fff3c4', temper: 'darter', when: 'any',
    given: 'Piggy', pun: 'It saved up for exactly this moment.',
    gift: 'The purse bursts open: +120 bonus coins!' },
  { id: 'moon', name: 'Sleepy Moonfish', emoji: '😴', depth: 0.88, size: 1.45,
    value: 230, fight: 1.4, hue: '#cdd9ff', belly: '#ffffff', temper: 'lazy', when: 'deep',
    given: 'Dozy', pun: 'It was dreaming of you, probably.',
    gift: 'It yawns out a pocket of moonlight: +15 seconds!' },
  { id: 'rainbow', name: 'Rainbow Fish', emoji: '🌈', depth: 0.55, size: 1.15,
    value: 280, fight: 1.55, hue: '#ff9ecf', belly: '#fff0f7', temper: 'darter', when: 'golden',
    given: 'Prisma', pun: 'Every colour, all at once, showing off.',
    gift: 'Its scales rub off: rarer qualities for the rest of the evening!' },
];

// Notes carried by the Message-in-a-Bottle Fish: jokes and tiny proverbs.
export const BOTTLE_NOTES = [
  '“Why did the fish blush? It saw the river bed.”',
  '“Patience is just fishing without the fish yet.”',
  '“The tide keeps every secret except this one.”',
  '“Dear angler: you are doing better than you think.”',
  '“A lantern shared is a lantern doubled.”',
  '“If found, please return to the moon. — T.”',
];

export const GOAL_COINS = 500;
export const SESSION_SECONDS = 180;
export const UPGRADES = {
  rod:   { cost: 60, label: 'Better rod' },
  lure:  { cost: 50, label: 'Glow lure' },
  line:  { cost: 50, label: 'Strong line' },
  oil:   { cost: 45, label: 'Lantern oil' },
  charm: { cost: 70, label: 'Lucky charm' },
};

// The evening's quest chain: finish one to reveal the next. Rewards are
// coins, and the first two also unlock pier decorations / a golden rod skin.
export const QUESTS = [
  { id: 'first-light', icon: '🏮', name: 'First Light', goal: 'Catch 3 fish',
    reward: 30, unlock: 'festival bunting on the pier' },
  { id: 'deeper', icon: '🌊', name: 'Deeper Water', goal: 'Land a fish worth 35+ coins',
    reward: 60, unlock: 'a golden rod skin' },
  { id: 'hot-streak', icon: '🔥', name: 'Hot Streak', goal: 'Reach a ×3 catch streak',
    reward: 90, unlock: '+20 seconds of dusk' },
];
