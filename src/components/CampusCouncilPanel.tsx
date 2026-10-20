import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';
import { GameId } from '../../convex/aiTown/ids';
import { DEFAULT_UNIVERSITY_ID } from '../../convex/campus/config';
import { campusMetricLabels } from '../campusMetrics';
import { ServerGame } from '../hooks/serverGame';

export default function CampusCouncilPanel({
  worldId,
  game,
  className = 'mt-8',
}: {
  worldId: Id<'worlds'>;
  game: ServerGame;
  className?: string;
}) {
  const campusTown = useQuery(api.campus.getDefaultTown);
  const currentProfile = useQuery(api.campus.getCurrentStudentProfile, {});
  const userStatus = useQuery(api.world.userStatus, { worldId });
  const universityId =
    currentProfile?.universityId ?? campusTown?.universityId ?? DEFAULT_UNIVERSITY_ID;
  const latestCouncil = useQuery(api.campus.getLatestDailyCouncil, { universityId });
  const currentPlayerId = game.currentPlayerId ?? userStatus?.currentPlayerId ?? undefined;
  const humanPlayer = currentPlayerId
    ? game.world.players.get(currentPlayerId as GameId<'players'>)
    : undefined;
  const townName =
    latestCouncil?.town?.shortName ?? campusTown?.town?.shortName ?? campusTown?.universityId;

  return (
    <section className={className} data-testid="campus-council-panel">
      <div className="box">
        <h2 className="bg-brown-700 p-2 font-display text-xl sm:text-3xl tracking-wider shadow-solid text-center">
          Council Ledger
        </h2>
      </div>
      <div className="mt-2 text-sm text-brown-200">
        <p>Top issues become council decisions here.</p>
        <p>Council decisions can change campus status and appear in the bulletin.</p>
      </div>

      <div className="mt-4 bg-brown-700 border-2 border-brown-900 p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-brown-200">{townName ?? 'Campus'}</span>
          <span className="text-brown-200">Automatic daily run at 20:00 UTC+8</span>
        </div>

        {currentProfile === null && (
          <p className="text-sm text-brown-200">Create a profile first.</p>
        )}
        {currentProfile && !humanPlayer && (
          <p className="text-sm text-brown-200">Join the town to view council activity.</p>
        )}
        {latestCouncil === undefined && <p className="text-brown-200">Loading...</p>}
        {latestCouncil === null && <p className="text-brown-200">No council has run yet.</p>}

        {latestCouncil && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-white">{latestCouncil.council.dateKey}</span>
              <span className="uppercase text-brown-200">{latestCouncil.council.status}</span>
            </div>
            {latestCouncil.council.status === 'failed' && (
              <p className="text-sm text-red-100">Council run failed. An admin can retry it.</p>
            )}

            {latestCouncil.issues.length === 0 && (
              <p className="text-brown-200">No active issues were ready for this council.</p>
            )}

            {latestCouncil.issues.map((entry, index) => (
              <article key={entry.issue._id} className="border-2 border-brown-900 bg-brown-800 p-3">
                <div className="flex items-start justify-between gap-3">
                  <h3 className="text-lg leading-tight text-white">
                    {index + 1}. {entry.issue.title}
                  </h3>
                  <span className="shrink-0 text-xs uppercase text-brown-200">
                    {entry.issue.category}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-tight">{entry.issue.description}</p>
                {entry.issue.sponsorNpcName && (
                  <p className="mt-2 text-xs text-amber-100">
                    Sponsored by {entry.issue.sponsorNpcName} / {entry.issue.sponsorNpcRole}
                  </p>
                )}

                {entry.statements.length > 0 && (
                  <div className="mt-3 flex flex-col gap-2">
                    {entry.statements.map((statement) => (
                      <div key={statement._id} className="text-sm leading-tight">
                        <p className="text-white">
                          {statement.npcName}{' '}
                          <span className="text-brown-200">/{statement.stance}</span>
                        </p>
                        <p>{statement.statement}</p>
                      </div>
                    ))}
                  </div>
                )}

                {entry.decision && (
                  <div className="mt-3 border-t-2 border-brown-900 pt-3 text-sm leading-tight">
                    <p className="text-white">President decision: {entry.decision.adoptionType}</p>
                    <p>{entry.decision.summary}</p>
                  </div>
                )}

                {entry.policyEffect && (
                  <p className="mt-3 text-sm text-brown-200">
                    Metric change: {formatMetricDelta(entry.policyEffect.delta)}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function formatMetricDelta(delta: Record<string, number>) {
  const changes = Object.entries(delta)
    .filter(([, value]) => value !== 0)
    .map(([key, value]) => {
      const label = campusMetricLabels[key as keyof typeof campusMetricLabels] ?? key;
      return `${label} ${value > 0 ? '+' : ''}${value}`;
    });

  return changes.length > 0 ? changes.join(', ') : 'No metric change.';
}
