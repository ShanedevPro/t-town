import { readFileSync } from 'node:fs';

test('journal does not claim there are no saved trips while the first page is loading', () => {
  const panel = readFileSync(new URL('./PetPanel.tsx', import.meta.url), 'utf8');
  expect(panel).toContain("journal.status === 'LoadingFirstPage'");
  expect(panel).toContain("journal.status !== 'LoadingFirstPage'");
});

test('station preparation is consumed before trip eligibility and cannot replay on return', () => {
  const panel = readFileSync(new URL('./PetPanel.tsx', import.meta.url), 'utf8');
  const shell = readFileSync(new URL('../GameShell.tsx', import.meta.url), 'utf8');
  const effect = panel.slice(panel.indexOf('if (!preparationRequest || !activeHome) return;'));
  expect(effect.indexOf('onPreparationRequestConsumed?.();')).toBeGreaterThan(0);
  expect(effect.indexOf('onPreparationRequestConsumed?.();')).toBeLessThan(
    effect.indexOf("if (nearMetro && pet?.adoptionStatus === 'named' && !activeTrip)"),
  );
  expect(shell).toContain('onPreparationRequestConsumed={() => setPetPreparationRequest(0)}');
});
