export type CampusHudPanel = 'none' | 'talk' | 'issues' | 'council' | 'news' | 'metrics' | 'menu';
export type CampusHudTabId = Exclude<CampusHudPanel, 'none'>;

export const defaultCampusHudPanel: CampusHudPanel = 'none';

export const campusHudTabs: { id: CampusHudTabId; label: string }[] = [
  { id: 'talk', label: 'Talk' },
  { id: 'issues', label: 'Issues' },
  { id: 'council', label: 'Council' },
  { id: 'news', label: 'Bulletin' },
  { id: 'metrics', label: 'Status' },
  { id: 'menu', label: 'Menu' },
];

export function selectCampusHudPanel(
  currentPanel: CampusHudPanel,
  selectedPanel: CampusHudTabId,
): CampusHudPanel {
  return currentPanel === selectedPanel ? defaultCampusHudPanel : selectedPanel;
}

export function getCampusHudViewState({
  activeHudPanel,
  hasSelectedElement = false,
  hasHumanConversation = false,
}: {
  activeHudPanel: CampusHudPanel;
  hasSelectedElement?: boolean;
  hasHumanConversation?: boolean;
}) {
  const visiblePanel: CampusHudPanel =
    hasSelectedElement || hasHumanConversation ? 'talk' : activeHudPanel;
  const isPanelOpen = visiblePanel !== defaultCampusHudPanel;

  return {
    visiblePanel,
    isJournalPanel: isPanelOpen && visiblePanel !== 'talk' && visiblePanel !== 'menu',
    isTalkPanelOpen: isPanelOpen && visiblePanel === 'talk',
    isMenuPanelOpen: isPanelOpen && visiblePanel === 'menu',
  };
}
