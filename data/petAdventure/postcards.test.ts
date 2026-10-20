import { existsSync } from 'node:fs';
import { POSTCARD_CONTENT_VERSION, petSpecies } from './game';
import { legalPetOpportunities } from './opportunities';
import {
  POSTCARD_SCENES,
  POSTCARD_RACCOON,
  resolvePostcardActivity,
  sceneDefinition,
  canMakePeace,
} from './postcardScenes';
import { POSTCARD_ASSETS, matchingPostcard, selectPostcard, postcardAsset } from './postcards';
import { fallbackHomecoming, validateHomecomingOutput } from './homecoming';

const now = Date.UTC(2026, 8, 28, 12);
const base = {
  contentVersion: POSTCARD_CONTENT_VERSION,
  now,
  seed: 'test',
  step: 0,
  energy: 100,
  budget: 20,
  coinPaid: false,
  chapters: {},
  previousActions: [],
  owned: [],
};
const ordinary = (id: string) => legalPetOpportunities(base).find((c) => c.id === id)!;
const outcome = (id: string, seed: string, options = {}) =>
  resolvePostcardActivity(ordinary(id), {
    contentVersion: POSTCARD_CONTENT_VERSION,
    seed,
    step: 0,
    history: [],
    ...options,
  });
const eventFor = (sceneKey: string) => {
  const scene = sceneDefinition(sceneKey)!;
  return {
    _id: sceneKey,
    sceneKey,
    venue: scene.venue,
    actionId: scene.actions[0],
    outcome: scene.mishap ? 'failed' : 'success',
    participants: scene.npc ? [POSTCARD_RACCOON] : [],
    occurredAt: now,
    grantedItemIds: [] as string[],
  };
};

test('60 selected assets have exact species/scene coverage, immutable paths and all three derivatives', () => {
  expect(POSTCARD_ASSETS.filter((a) => a.active)).toHaveLength(60);
  for (const species of petSpecies) {
    const entries = POSTCARD_ASSETS.filter((a) => a.active && a.species === species);
    expect(entries).toHaveLength(15);
    expect(new Set(entries.map((a) => a.sceneKey)).size).toBe(15);
    for (const asset of entries) {
      expect(matchingPostcard(species, eventFor(asset.sceneKey))).toEqual(asset);
      expect(
        postcardAsset(
          selectPostcard({
            species,
            seed: 'one',
            events: [eventFor(asset.sceneKey)],
            recentAssetIds: [],
          }),
        ),
      ).toEqual(asset);
      expect(asset.base).toContain(asset.version);
      for (const size of [256, 512, 1024])
        expect(existsSync(`public${asset.base.replace('/ai-town', '')}-${size}.webp`)).toBe(true);
    }
  }
});
test.each(Object.keys(POSTCARD_SCENES))('strict matching rejects wrong facts for %s', (key) => {
  const event = eventFor(key);
  expect(matchingPostcard('cat', { ...event, actionId: 'invented' })).toBeUndefined();
  expect(
    matchingPostcard('cat', {
      ...event,
      outcome: event.outcome === 'failed' ? 'success' : 'failed',
    }),
  ).toBeUndefined();
  expect(matchingPostcard('cat', { ...event, participants: ['another-player'] })).toBeUndefined();
  if (sceneDefinition(key)!.nightOnly)
    expect(matchingPostcard('cat', { ...event, occurredAt: now - 8 * 3600_000 })).toBeUndefined();
});
test('all fifteen scenes are reachable from legal activities, not prose matching', () => {
  const reached = new Set<string>();
  for (let n = 0; n < 300; n++)
    for (const action of legalPetOpportunities({
      ...base,
      seed: `coverage-${n}`,
      previousScenes: [{ sceneKey: 'nightclub-argument' }],
    })) {
      const result = resolvePostcardActivity(action, {
        contentVersion: POSTCARD_CONTENT_VERSION,
        seed: `coverage-${n}`,
        step: 0,
        history:
          action.id === 'postcard:nightclub-making-peace'
            ? [{ sceneKey: 'nightclub-argument' }]
            : [],
      });
      if (result.sceneKey) reached.add(result.sceneKey);
    }
  expect([...reached].sort()).toEqual(Object.keys(POSTCARD_SCENES).sort());
});
test('seeded cohort has gentle 30% mishaps, evenly split computer failures and 25% positive variants', () => {
  let mishaps = 0,
    crashes = 0,
    pauses = 0;
  const computer = ordinary('try_arcade_challenge'),
    cafe = ordinary('rest_in_cafe_corner');
  for (let i = 0; i < 10000; i++) {
    const input = {
      contentVersion: POSTCARD_CONTENT_VERSION,
      seed: `cohort:${i}`,
      step: 0,
      history: [],
    };
    const result = resolvePostcardActivity(computer, input);
    if (result.smallMishap) {
      mishaps++;
      if (result.sceneKey === 'internet-cafe-crash') crashes++;
      expect(result.moodDelta).toBe(-3);
      expect(result.coinCost).toBe(computer.coinCost);
      expect(result.energyDelta).toBe(computer.energyDelta);
      expect(result.items).toEqual([]);
    }
    if (resolvePostcardActivity(cafe, input).sceneKey === 'cafe-peaceful-pause') pauses++;
  }
  expect(mishaps / 10000).toBeGreaterThan(0.27);
  expect(mishaps / 10000).toBeLessThan(0.33);
  expect(crashes / mishaps).toBeGreaterThan(0.46);
  expect(crashes / mishaps).toBeLessThan(0.54);
  expect(pauses / 10000).toBeGreaterThan(0.22);
  expect(pauses / 10000).toBeLessThan(0.28);
});
test('mishaps cannot stack, alter guaranteed rewards, affect fallback, or change legacy rules', () => {
  const seed = Array.from({ length: 100 }, (_, n) => `m${n}`).find(
    (s) => outcome('try_arcade_challenge', s).smallMishap,
  )!;
  expect(seed).toBeTruthy();
  expect(
    outcome('try_arcade_challenge', seed, { history: [{ smallMishap: true }] }).smallMishap,
  ).toBe(false);
  expect(outcome('try_arcade_challenge', seed, { safeFallback: true }).smallMishap).toBe(false);
  expect(outcome('taste_small_sample', seed)).toMatchObject({
    sceneKey: 'night-market-sold-out',
    coinCost: 0,
    moodDelta: -3,
  });
  const reward = {
    ...ordinary('try_arcade_challenge'),
    items: ['wdk-paper-crown'],
    guaranteedItem: 'wdk-paper-crown',
  };
  expect(resolvePostcardActivity(reward, { ...base, seed, history: [] })).toBe(reward);
  const old = ordinary('try_arcade_challenge');
  expect(
    resolvePostcardActivity(old, {
      ...base,
      seed,
      history: [],
      contentVersion: 'pet-adventure-v3-homecoming',
    }),
  ).toBe(old);
});
test('making peace requires an earlier argument and can only happen once', () => {
  expect(canMakePeace([])).toBe(false);
  expect(legalPetOpportunities(base).some((c) => c.id === 'postcard:nightclub-making-peace')).toBe(
    false,
  );
  const history = [{ sceneKey: 'nightclub-argument', smallMishap: true }];
  const action = legalPetOpportunities({ ...base, previousScenes: history }).find(
    (c) => c.id === 'postcard:nightclub-making-peace',
  )!;
  expect(action).toBeTruthy();
  const resolved = resolvePostcardActivity(action, { ...base, history });
  expect(resolved.participants).toEqual([POSTCARD_RACCOON]);
  expect(canMakePeace([...history, resolved])).toBe(false);
});
test('selection is stable, prefers non-recent pictures softly, and never substitutes a false scene', () => {
  const events = [eventFor('nightclub-dance'), eventFor('internet-cafe-game')];
  const recent = matchingPostcard('capybara', events[0])!;
  let oldCount = 0;
  for (let i = 0; i < 2000; i++) {
    const input = {
      species: 'capybara' as const,
      seed: `repeat-${i}`,
      events,
      recentAssetIds: [recent.id],
    };
    const saved = selectPostcard(input);
    expect(saved).toEqual(selectPostcard({ ...input, events: [...events].reverse() }));
    if (saved.assetId === recent.id) oldCount++;
  }
  expect(oldCount / 2000).toBeGreaterThan(0.16);
  expect(oldCount / 2000).toBeLessThan(0.24);
  expect(
    selectPostcard({ species: 'dog', seed: 'x', events: [events[0]], recentAssetIds: [recent.id] })
      .mode,
  ).toBe('illustration');
  expect(
    selectPostcard({
      species: 'cat',
      seed: 'x',
      events: [{ ...events[0], sceneKey: undefined }],
      recentAssetIds: [],
    }).mode,
  ).toBe('map');
  expect(selectPostcard({ species: 'cat', seed: 'x', events: [], recentAssetIds: [] }).mode).toBe(
    'none',
  );
  expect(
    postcardAsset({
      mode: 'illustration',
      species: 'fox',
      selectionVersion: 'v1',
      assetId: recent.id,
      assetVersion: recent.version,
      sceneKey: recent.sceneKey,
    }),
  ).toBeUndefined();
});
test('report and fallback focus the saved event, not the first event or a new highlight', () => {
  const events = [
    { ...eventFor('nightclub-dance'), description: 'Danced.' },
    { ...eventFor('internet-cafe-game'), description: 'Played.' },
  ];
  expect(fallbackHomecoming(events, 'en', events[1]._id).text).toBe('Played.');
  const response = { title: 'Home', text: 'Played.', eventIds: [events[0]._id] };
  expect(
    validateHomecomingOutput(
      response,
      events.map((e) => e._id),
      undefined,
      events[1]._id,
    ),
  ).toBeNull();
  expect(
    validateHomecomingOutput(
      { ...response, eventIds: [events[1]._id] },
      events.map((e) => e._id),
      undefined,
      events[1]._id,
    ),
  ).not.toBeNull();
});

test('a saved image still resolves after a newer catalogue version replaces its active entry', () => {
  const event = eventFor('ai-community-idea-sketch');
  const saved = selectPostcard({species: 'capybara', seed: 'version', events: [event], recentAssetIds: []});
  const original = postcardAsset(saved)!;
  const replacement = {...original, version: 'future-test-version', base: '/future-version', active: true};
  original.active = false;
  POSTCARD_ASSETS.push(replacement);
  try {
    expect(postcardAsset(saved)).toBe(original);
    expect(matchingPostcard('capybara', event)).toBe(replacement);
    expect(saved.assetVersion).toBe(original.version);
  } finally {
    POSTCARD_ASSETS.pop();
    original.active = true;
  }
});

test('approved exact souvenir activities attach pictures without changing any saved outcome or reward', () => {
  for (const choice of legalPetOpportunities(base).filter((c) => c.id.startsWith('activity:'))) {
    const result = resolvePostcardActivity(choice, { ...base, history: [] });
    const { sceneKey, ...unchanged } = result;
    expect(unchanged).toEqual(choice);
    if (sceneKey) {
      expect(choice.outcome).toBe('success');
      expect(sceneDefinition(sceneKey)?.actions).toContain(choice.id);
      expect(
        matchingPostcard('fox', {
          ...eventFor(sceneKey),
          actionId: choice.id,
          outcome: choice.outcome,
          participants: choice.participants,
        }),
      ).toBeTruthy();
    }
  }
});
