import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { buildCampusMetricRows, calculateCampusPrestigeIndex } from '../campusMetrics';

export default function CampusMetricsPanel({ className = 'mt-8' }: { className?: string }) {
  const campusTown = useQuery(api.campus.getDefaultTown);
  const townName = campusTown?.town?.shortName ?? campusTown?.universityId ?? 'Campus';
  const prestigeScore = campusTown?.campusState
    ? calculateCampusPrestigeIndex(campusTown.campusState)
    : null;

  return (
    <section className={className} data-testid="campus-metrics-panel">
      <div className="box">
        <h2 className="bg-brown-700 p-2 font-display text-xl sm:text-3xl tracking-wider shadow-solid text-center">
          Campus Pulse
        </h2>
      </div>
      <div className="mt-2 text-sm text-brown-200">
        <p>Campus status changes when policies affect the town.</p>
        <p>Use this after council decisions to see what changed.</p>
      </div>

      <div className="mt-4 bg-brown-700 border-2 border-brown-900 p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-brown-200">{townName}</span>
          {campusTown?.campusState && (
            <span className="text-brown-300">
              Updated {new Date(campusTown.campusState.updatedAt).toLocaleDateString()}
            </span>
          )}
        </div>

        {campusTown === undefined && <p className="text-brown-200">Loading...</p>}
        {campusTown !== undefined && !campusTown.campusState && (
          <p className="text-brown-200">Campus metrics are not ready.</p>
        )}

        {campusTown?.campusState && (
          <div className="flex flex-col gap-3">
            <div className="border-2 border-brown-900 bg-brown-900 p-2">
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                <span className="text-white">Campus Prestige Index</span>
                <span className="text-brown-100">{prestigeScore}</span>
              </div>
            </div>
            {buildCampusMetricRows(campusTown.campusState).map((metric) => (
              <div key={metric.key}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 text-white">{metric.label}</span>
                  <span className="shrink-0 text-brown-100">{Math.round(metric.value)}</span>
                </div>
                <div className="h-3 border-2 border-brown-900 bg-brown-900">
                  <div className="h-full bg-clay-700" style={{ width: `${metric.value}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
