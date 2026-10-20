import type { ModalName } from './shared';

export type SignalStationTab = 'discover' | 'responses' | 'mine' | 'forum';

/** Keep old Forum destinations usable without opening another dialog. */
export function resolvePanelEntry(destination: ModalName) {
  return {
    modal: destination === 'forum' ? ('socialSquare' as const) : destination,
    signalTab:
      destination === 'forum'
        ? ('forum' as const)
        : destination === 'socialSquare'
          ? ('discover' as const)
          : undefined,
  };
}
