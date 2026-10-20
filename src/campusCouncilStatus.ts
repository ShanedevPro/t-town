export type LatestCouncilStatus = {
  council: {
    dateKey: string;
    status: string;
  };
} | null | undefined;

export type CouncilRunState = {
  canRunCouncil: boolean;
  completedToday: boolean;
  buttonLabel: string;
  notice: string | null;
};

export type CouncilRunLabels = {
  running: string;
  completedToday: string;
  completedNotice: string;
  convene: string;
  joinToRun: string;
};

const defaultCouncilRunLabels: CouncilRunLabels = {
  running: 'Running...',
  completedToday: 'Council Completed Today',
  completedNotice: 'Today’s council is complete. New active issues will be reviewed in the next council.',
  convene: 'Convene Council',
  joinToRun: 'Join to Run',
};

export function getCampusCouncilDateKey(now = new Date()) {
  return new Date(now.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function isCouncilCompletedToday(latestCouncil: LatestCouncilStatus, now = new Date()) {
  return (
    latestCouncil?.council.status === 'completed' &&
    latestCouncil.council.dateKey === getCampusCouncilDateKey(now)
  );
}

export function getCouncilRunState({
  hasCurrentProfile,
  hasHumanPlayer,
  latestCouncil,
  labels = defaultCouncilRunLabels,
  now = new Date(),
  running,
}: {
  hasCurrentProfile: boolean;
  hasHumanPlayer: boolean;
  latestCouncil: LatestCouncilStatus;
  labels?: CouncilRunLabels;
  now?: Date;
  running: boolean;
}): CouncilRunState {
  const completedToday = isCouncilCompletedToday(latestCouncil, now);
  const canRunCouncil = hasCurrentProfile && hasHumanPlayer && !running && !completedToday;

  if (running) {
    return {
      canRunCouncil,
      completedToday,
      buttonLabel: labels.running,
      notice: null,
    };
  }

  if (completedToday) {
    return {
      canRunCouncil,
      completedToday,
      buttonLabel: labels.completedToday,
      notice: labels.completedNotice,
    };
  }

  return {
    canRunCouncil,
    completedToday,
    buttonLabel: hasHumanPlayer ? labels.convene : labels.joinToRun,
    notice: null,
  };
}
