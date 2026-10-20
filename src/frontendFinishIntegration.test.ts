import { existsSync, readFileSync } from 'node:fs';

describe('frontend finish integration contracts', () => {
  const shellSource = readFileSync(new URL('./components/GameShell.tsx', import.meta.url), 'utf8');
  const pixiGameSource = readFileSync(
    new URL('./components/PixiGame.tsx', import.meta.url),
    'utf8',
  );
  const sponsorSpriteSource = readFileSync(
    new URL('./components/SponsorBoardSprite.tsx', import.meta.url),
    'utf8',
  );
  const sponsorPanelSource = readFileSync(
    new URL('./components/game-shell/SponsorPanel.tsx', import.meta.url),
    'utf8',
  );
  const frontendFinishBrowserSource = readFileSync(
    new URL('../tests/browser/frontend-finish.spec.ts', import.meta.url),
    'utf8',
  );
  const atmosphereHookSource = readFileSync(
    new URL('./components/game-shell/useCampusAtmosphere.ts', import.meta.url),
    'utf8',
  );

  test('keeps the map atmosphere isolated to the canvas and exposes real settings', () => {
    expect(shellSource).toContain('useCampusAtmosphere(import.meta.env.VITE_TTOWN_MAP_ATMOSPHERE)');
    expect(shellSource).toContain('className="webgame-map-canvas');
    expect(shellSource).toContain('filter: `brightness(');
    // Day/night now switches directly for everyone; browser/night-map.spec.ts
    // verifies schedule boundaries, manual overrides, preloading and fallback.
    expect(shellSource).toContain(
      '<AtmosphereControls mode={atmosphereMode} onChange={setAtmosphereMode} />',
    );
    expect(shellSource).toContain('campusTime={atmosphere.clock.label}');
    expect(atmosphereHookSource).not.toContain('if (!enabled) return');
  });

  test('depth-sorts the supporter board with moving characters above the static map', () => {
    const staticMapIndex = pixiGameSource.indexOf('<PixiStaticMap');
    const entitiesIndex = pixiGameSource.indexOf(
      '<Container name="campus-entities" sortableChildren>',
    );
    const sponsorBoardIndex = pixiGameSource.indexOf('<SponsorBoardSprite');
    const playerIndex = pixiGameSource.indexOf('<Player');

    expect(
      existsSync(
        new URL(
          '../public/assets/sponsor-board/campus-supporters-board-garden-v3.webp',
          import.meta.url,
        ),
      ),
    ).toBe(true);
    expect(staticMapIndex).toBeGreaterThan(-1);
    expect(sponsorBoardIndex).toBeGreaterThan(staticMapIndex);
    expect(sponsorBoardIndex).toBeGreaterThan(entitiesIndex);
    expect(playerIndex).toBeGreaterThan(sponsorBoardIndex);
    expect(sponsorSpriteSource).toContain('zIndex={placement.y * tileDim}');
    expect(sponsorSpriteSource).not.toContain('const boardTexture = PIXI.Texture.from');
    expect(sponsorSpriteSource).toContain('const boardTexture = useMemo(');
    expect(sponsorSpriteSource).toContain('event.stopPropagation()');
    // Actual displayed-ID click dispatch is covered by blackboard-rotation.spec.ts.
  });

  test('keeps the supporter panel entry in the map rather than the dock', () => {
    expect(shellSource).toContain("modal === 'sponsors'");
    expect(shellSource).not.toContain('webgame-menu-sponsors');
    expect(shellSource).toContain('onOpenSponsorBoard: openSponsorBoard');
  });

  test('browser QA hides a failed supporter logo while retaining readable supporter content', () => {
    expect(sponsorPanelSource).toContain("t('gameShell.sponsors.emptyBody')");
    expect(sponsorPanelSource).not.toContain('INITIAL_SUPPORTERS');
    expect(sponsorPanelSource).toContain('onError={() => setFailed(true)}');
    expect(sponsorPanelSource).toContain('url && !failed');
    expect(sponsorPanelSource).toContain('partner-poster-fallback');
    expect(frontendFinishBrowserSource).toContain("image.dispatchEvent(new Event('error'))");
    expect(frontendFinishBrowserSource).toContain('expect(artwork).toBeHidden()');
    expect(frontendFinishBrowserSource).toContain(
      "expect(supporterLink).toContainText('A more open campus')",
    );
    expect(frontendFinishBrowserSource).toContain(
      'Thank you for supporting the open T-Town campus experiment.',
    );
    expect(frontendFinishBrowserSource).not.toContain('/Artwork unavailable|图片不可用/');
  });

  test('preserves the core dock entries and the supporter map entrance', () => {
    for (const modal of ['contacts', 'socialSquare']) {
      expect(shellSource).toContain(`modal: '${modal}'`);
    }
    expect(shellSource).not.toContain("modal: 'sponsors',");
    expect(shellSource).toContain('onOpenSponsorBoard: openSponsorBoard');
  });
});
