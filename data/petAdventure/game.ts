export const POSTCARD_CONTENT_VERSION = 'pet-adventure-v4-postcards';
export const PET_ADVENTURE_CONTENT_VERSION = POSTCARD_CONTENT_VERSION;
export const PET_TRIP_DURATION_MS = 8 * 60 * 60 * 1000;
export const PET_TRIP_STEP_OFFSETS_MS = [0, 80, 160, 240, 320, 400].map(
  (minutes) => minutes * 60 * 1000,
);
export const PET_MIN_DEPARTURE_ENERGY = 20;
export const PET_HOME_ENERGY_PER_HOUR = 10;
export const PET_HOME_MOOD_PER_HOUR = 3;
export const PET_HOME_MOOD_TARGET = 70;
export const PET_CHAT_DAILY_LIMIT = 20;
export const PET_METRO_ANCHOR = { x: 37.5, y: 5 } as const;
export const PET_METRO_APPROACH_CELLS = [
  { x: 38, y: 6 },
  { x: 38, y: 5 },
  { x: 39, y: 5 },
] as const;

export const petSpecies = ['cat', 'dog', 'fox', 'capybara'] as const;
export type PetSpecies = (typeof petSpecies)[number];

export const petVenues = [
  'night_market',
  'cafe',
  'music_stage',
  'arcade',
  'bookshop',
  'ai_community',
] as const;
export type PetVenueId = (typeof petVenues)[number];

export type PetPreset = {
  species: PetSpecies;
  defaultName: string;
  defaultNameEn: string;
  personality: string;
  personalityEn: string;
  traits: readonly [string, string];
  traitsEn: readonly [string, string];
  stats: { knowledge: number; charm: number; creativity: number };
};

export const PET_PRESETS: Record<PetSpecies, PetPreset> = {
  cat: {
    species: 'cat',
    defaultName: '小橘',
    defaultNameEn: 'Momo',
    personality: '好奇、独立，喜欢观察新鲜事物。',
    personalityEn: 'Curious and independent, with a love for small discoveries.',
    traits: ['好奇', '独立'],
    traitsEn: ['Curious', 'Independent'],
    stats: { knowledge: 9, charm: 9, creativity: 12 },
  },
  dog: {
    species: 'dog',
    defaultName: '阿布',
    defaultNameEn: 'Abu',
    personality: '热情、直接，喜欢认识新朋友。',
    personalityEn: 'Warm and direct, always ready to make a new friend.',
    traits: ['热情', '直接'],
    traitsEn: ['Warm', 'Direct'],
    stats: { knowledge: 9, charm: 12, creativity: 9 },
  },
  fox: {
    species: 'fox',
    defaultName: '小燃',
    defaultNameEn: 'Ran',
    personality: '爱琢磨，也喜欢把新点子记下来。',
    personalityEn: 'Thoughtful and inventive, always keeping track of new ideas.',
    traits: ['爱琢磨', '喜欢新点子'],
    traitsEn: ['Thoughtful', 'Inventive'],
    stats: { knowledge: 12, charm: 9, creativity: 9 },
  },
  capybara: {
    species: 'capybara',
    defaultName: '卡皮',
    defaultNameEn: 'Kapi',
    personality: '松弛、有耐心，懂得在需要时休息。',
    personalityEn: 'Calm and patient, and wise enough to rest when needed.',
    traits: ['松弛', '耐心'],
    traitsEn: ['Calm', 'Patient'],
    stats: { knowledge: 10, charm: 10, creativity: 10 },
  },
};

export function isPetAdventureEnabled(env: Record<string, string | undefined> = process.env) {
  return env.TTOWN_PET_ADVENTURE_ENABLED === 'true';
}

export function isPetAdventureClientEnabled(value: string | boolean | undefined) {
  return value === 'true';
}

export function unicodeLength(value: string) {
  return Array.from(value).length;
}

export function normalizePetText(value: string, maxCodePoints: number) {
  return Array.from(value.trim()).slice(0, maxCodePoints).join('');
}

export function recoverPetAtHome(
  energy: number,
  mood: number,
  lastRecoveredAt: number,
  now: number,
) {
  const elapsedHours = Math.max(0, (now - lastRecoveredAt) / (60 * 60 * 1000));
  return {
    energy: Math.min(100, energy + elapsedHours * PET_HOME_ENERGY_PER_HOUR),
    mood:
      mood >= PET_HOME_MOOD_TARGET
        ? mood
        : Math.min(PET_HOME_MOOD_TARGET, mood + elapsedHours * PET_HOME_MOOD_PER_HOUR),
    recoveredAt: now,
  };
}

export function fnv1a32(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function deterministicUnit(seed: string, salt: string) {
  return fnv1a32(`${seed}:${salt}`) / 0x100000000;
}

export function deterministicIndex(seed: string, salt: string, length: number) {
  if (length <= 0) return 0;
  return Math.floor(deterministicUnit(seed, salt) * length) % length;
}

export function rollLootCount(seed: string, pityEmptyTrips: number) {
  if (pityEmptyTrips >= 1) return 1;
  const roll = deterministicUnit(seed, 'loot-count');
  if (roll < 0.05) return 0;
  if (roll < 0.8) return 1;
  if (roll < 0.98) return 2;
  return 3;
}

export function utc8DayKey(timestamp: number) {
  const date = new Date(timestamp + 8 * 60 * 60 * 1000);
  return date.toISOString().slice(0, 10);
}

export function isNearMetro(position: { x: number; y: number }, maxDistance = 2.25) {
  return Math.hypot(position.x - PET_METRO_ANCHOR.x, position.y - PET_METRO_ANCHOR.y) <= maxDistance;
}
