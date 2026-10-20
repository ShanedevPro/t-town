import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';

export default function CampusNewsPanel({ className = 'mt-8' }: { className?: string }) {
  const news = useQuery(api.campus.listCampusNews, { limit: 5 });

  return (
    <section className={className} data-testid="campus-news-panel">
      <div className="box">
        <h2 className="bg-brown-700 p-2 font-display text-xl sm:text-3xl tracking-wider shadow-solid text-center">
          Campus Bulletin
        </h2>
      </div>
      <p className="mt-2 text-sm text-brown-200">
        Campus news reports what changed after council decisions.
      </p>

      <div className="mt-4 flex flex-col gap-3">
        {news === undefined && <p className="text-brown-200">Loading...</p>}
        {news && news.length === 0 && (
          <p className="text-brown-200">
            No campus news yet. Convene council to create the first town update.
          </p>
        )}
        {news?.map((item) => (
          <article key={item._id} className="bg-brown-700 border-2 border-brown-900 p-3">
            <div className="mb-2 flex flex-wrap items-start justify-between gap-3 text-sm">
              <h3 className="text-lg leading-tight text-white">{item.title}</h3>
              <time
                className="shrink-0 text-xs text-brown-200"
                dateTime={item.createdAt.toString()}
              >
                {new Date(item.createdAt).toLocaleDateString()}
              </time>
            </div>
            <p className="text-sm leading-tight">{item.body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
