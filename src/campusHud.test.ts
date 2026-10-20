import {
  campusHudTabs,
  defaultCampusHudPanel,
  getCampusHudViewState,
  selectCampusHudPanel,
  type CampusHudPanel,
} from './campusHud';

describe('campus HUD configuration', () => {
  test('uses no open campus panel by default', () => {
    expect(defaultCampusHudPanel).toBe('none');
  });

  test('defines the persistent dock as map-first game actions', () => {
    const ids = campusHudTabs.map((tab) => tab.id);
    const labels = campusHudTabs.map((tab) => tab.label);

    expect(ids).toEqual(['talk', 'issues', 'council', 'news', 'metrics', 'menu']);
    expect(ids).toHaveLength(new Set(ids).size);
    expect(labels).toEqual(['Talk', 'Issues', 'Council', 'Bulletin', 'Status', 'Menu']);
  });

  test('keeps campus status directly reachable for browser QA and players', () => {
    expect(campusHudTabs.map((tab) => tab.id)).toContain('metrics');
    expect(campusHudTabs.map((tab) => tab.label)).toContain('Status');
  });

  test('selecting a dock tab replaces the active panel', () => {
    expect(selectCampusHudPanel('issues', 'council')).toBe('council');
    expect(selectCampusHudPanel('metrics', 'news')).toBe('news');
    expect(selectCampusHudPanel('talk', 'menu')).toBe('menu');
  });

  test('selecting the active dock tab closes it', () => {
    expect(selectCampusHudPanel('issues', 'issues')).toBe('none');
  });

  test('talk and menu panels are valid HUD panel states', () => {
    const talkPanel: CampusHudPanel = 'talk';
    const menuPanel: CampusHudPanel = 'menu';

    expect(talkPanel).toBe('talk');
    expect(menuPanel).toBe('menu');
  });

  test('selected NPC focus forces talk into the dialogue bar', () => {
    expect(
      getCampusHudViewState({ activeHudPanel: 'issues', hasSelectedElement: true }),
    ).toEqual({
      visiblePanel: 'talk',
      isJournalPanel: false,
      isTalkPanelOpen: true,
      isMenuPanelOpen: false,
    });
  });

  test('active conversation forces talk even when a journal tab is selected', () => {
    expect(
      getCampusHudViewState({ activeHudPanel: 'metrics', hasHumanConversation: true }),
    ).toEqual({
      visiblePanel: 'talk',
      isJournalPanel: false,
      isTalkPanelOpen: true,
      isMenuPanelOpen: false,
    });
  });

  test('non-talk governance panels render as journal overlays', () => {
    expect(getCampusHudViewState({ activeHudPanel: 'council' })).toEqual({
      visiblePanel: 'council',
      isJournalPanel: true,
      isTalkPanelOpen: false,
      isMenuPanelOpen: false,
    });
  });

  test('menu renders as its own utility surface instead of a journal page', () => {
    expect(getCampusHudViewState({ activeHudPanel: 'menu' })).toEqual({
      visiblePanel: 'menu',
      isJournalPanel: false,
      isTalkPanelOpen: false,
      isMenuPanelOpen: true,
    });
  });

  test('no active panel leaves the HUD in exploration mode', () => {
    expect(getCampusHudViewState({ activeHudPanel: 'none' })).toEqual({
      visiblePanel: 'none',
      isJournalPanel: false,
      isTalkPanelOpen: false,
      isMenuPanelOpen: false,
    });
  });
});
