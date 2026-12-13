// Lantern Tide species table. Depth is the lure depth band (0 surface, 1 deep)
// where the species likes to cruise; value is coins, fight is reel difficulty.
export const SPECIES = [
  { name: 'Ember Minnow', emoji: '🐟', depth: 0.16, size: 0.55, value: 6,   fight: 0.35, rarity: 34, hue: '#ffb37a', belly: '#ffe3c2' },
  { name: 'Dusk Perch',   emoji: '🐠', depth: 0.30, size: 0.75, value: 12,  fight: 0.55, rarity: 26, hue: '#f28bb4', belly: '#ffd9e8' },
  { name: 'River Trout',  emoji: '🐟', depth: 0.45, size: 0.95, value: 22,  fight: 0.8,  rarity: 18, hue: '#7fd4c1', belly: '#e2fff4' },
  { name: 'Lantern Bass', emoji: '🐡', depth: 0.58, size: 1.15, value: 38,  fight: 1.1,  rarity: 11, hue: '#8fb7ff', belly: '#e6efff' },
  { name: 'Mud Catfish',  emoji: '🐟', depth: 0.78, size: 1.35, value: 60,  fight: 1.35, rarity: 7,  hue: '#b79ced', belly: '#efe7ff' },
  { name: 'Golden Carp',  emoji: '✨', depth: 0.68, size: 1.2,  value: 130, fight: 1.5,  rarity: 3,  hue: '#ffd24d', belly: '#fff3c4' },
  { name: 'Moon Koi',     emoji: '🌙', depth: 0.9,  size: 1.6,  value: 400, fight: 1.9,  rarity: 1,  hue: '#f4f7ff', belly: '#ffffff' },
];

export const GOAL_COINS = 500;
export const SESSION_SECONDS = 180;
export const UPGRADES = {
  rod:  { cost: 60, label: 'Better rod' },
  lure: { cost: 50, label: 'Glow lure' },
  line: { cost: 50, label: 'Strong line' },
};
