import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';
import { GameId } from '../../convex/aiTown/ids';
import { isCouncilCompletedToday } from '../campusCouncilStatus';
import { CampusIssueDraftInput } from '../campusIssueDraft';
import { ServerGame } from '../hooks/serverGame';
import { useCampusIssues } from '../hooks/useCampusIssues';
import { toastOnError } from '../toasts';
import { useTranslation } from 'react-i18next';

const issueCategories = [
  { id: 'student_life', label: 'Student Life' },
  { id: 'academic', label: 'Academic' },
  { id: 'operations', label: 'Operations' },
  { id: 'research', label: 'Research' },
  { id: 'external', label: 'External' },
  { id: 'general', label: 'General' },
];

export default function CampusIssuesPanel({
  worldId,
  game,
  className = 'mt-8',
  initialDraft,
  onDraftConsumed,
}: {
  worldId: Id<'worlds'>;
  game: ServerGame;
  className?: string;
  initialDraft?: CampusIssueDraftInput | null;
  onDraftConsumed?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const userStatus = useQuery(api.world.userStatus, { worldId });
  const currentProfile = useQuery(api.campus.getCurrentStudentProfile, {});
  const issues = useCampusIssues(
    currentProfile ? { universityId: currentProfile.universityId } : {},
  );
  const latestCouncil = useQuery(
    api.campus.getLatestDailyCouncil,
    currentProfile ? { universityId: currentProfile.universityId } : 'skip',
  );
  const createIssue = useMutation(api.campus.createCampusIssue);
  const voteOnIssue = useMutation(api.campus.voteOnCampusIssue);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(issueCategories[0].id);
  const [draftSponsor, setDraftSponsor] = useState<CampusIssueDraftInput | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [postConfirmationVisible, setPostConfirmationVisible] = useState(false);

  const currentPlayerId = game.currentPlayerId ?? userStatus?.currentPlayerId ?? undefined;
  const humanPlayer = currentPlayerId
    ? game.world.players.get(currentPlayerId as GameId<'players'>)
    : undefined;
  const postingUnavailableReason = !currentProfile
    ? 'Create your student before posting an issue.'
    : !humanPlayer
      ? 'Enter campus before posting. If you just clicked Enter Campus, wait a moment for your student to appear in town.'
      : !draftSponsor
        ? 'End an NPC conversation and organize it before posting an issue.'
        : null;
  const canPost =
    !!currentProfile && !!humanPlayer && !!draftSponsor && !!title.trim() && !!description.trim();
  const activeIssuesWaitForNextCouncil = isCouncilCompletedToday(latestCouncil);

  useEffect(() => {
    if (!initialDraft) {
      return;
    }
    setTitle(initialDraft.title);
    setDescription(initialDraft.description);
    setCategory(initialDraft.category);
    setDraftSponsor(initialDraft);
    setPostConfirmationVisible(false);
  }, [initialDraft]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!currentProfile || !canPost || !draftSponsor) {
      return;
    }

    setPostConfirmationVisible(false);
    setSubmitting(true);
    try {
      const result = await toastOnError(
        createIssue({
          universityId: currentProfile.universityId,
          title,
          description,
          category,
          sourceSessionId: draftSponsor.sourceSessionId,
        }),
        {
          fallback: t('gameShell.issues.publishFailed'),
          language: i18n.resolvedLanguage,
        },
      );
      if (!result.ok) {
        return;
      }
      setTitle('');
      setDescription('');
      setCategory(issueCategories[0].id);
      setDraftSponsor(null);
      setPostConfirmationVisible(true);
      onDraftConsumed?.();
    } finally {
      setSubmitting(false);
    }
  };

  const onVote = async (issueId: Id<'campusIssues'>, voteType: 'support' | 'oppose') => {
    await toastOnError(voteOnIssue({ issueId, voteType }), {
      fallback: t('gameShell.issues.voteFailed'),
      language: i18n.resolvedLanguage,
    });
  };

  return (
    <section className={className} data-testid="campus-issues-panel">
      <div className="box">
        <h2 className="bg-brown-700 p-2 font-display text-xl sm:text-3xl tracking-wider shadow-solid text-center">
          Issue Board
        </h2>
      </div>

      <p className="mt-2 text-sm text-brown-200">
        Issues with support can reach the council agenda.
      </p>

      <form className="mt-4 flex flex-col gap-3" onSubmit={onSubmit}>
        <input
          className="bg-brown-900 border-2 border-brown-500 p-2 text-white"
          data-testid="campus-issue-title-input"
          value={title}
          maxLength={80}
          disabled={!currentProfile || !humanPlayer || submitting}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Issue title"
        />
        <select
          className="bg-brown-900 border-2 border-brown-500 p-2 text-white"
          data-testid="campus-issue-category-select"
          value={category}
          disabled={!currentProfile || !humanPlayer || submitting}
          onChange={(event) => setCategory(event.target.value)}
        >
          {issueCategories.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <textarea
          className="min-h-[96px] bg-brown-900 border-2 border-brown-500 p-2 text-white"
          data-testid="campus-issue-description-input"
          value={description}
          maxLength={600}
          disabled={!currentProfile || !humanPlayer || submitting}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What should change?"
        />
        {draftSponsor?.sponsorNpcName && (
          <div className="border-2 border-brown-500 bg-brown-800 p-2 text-sm leading-tight text-brown-100">
            Drafted with {draftSponsor.sponsorNpcName} / {draftSponsor.sponsorNpcRole}
          </div>
        )}
        {postingUnavailableReason && (
          <p className="text-sm text-brown-200">{postingUnavailableReason}</p>
        )}
        <button
          className="bg-clay-700 border-2 border-clay-900 px-4 py-2 text-white disabled:opacity-50"
          data-testid="campus-issue-submit"
          type="submit"
          disabled={!canPost || submitting}
        >
          {submitting ? 'Posting...' : humanPlayer ? 'Post to Board' : 'Join to Post'}
        </button>
        {postConfirmationVisible && (
          <div className="border-2 border-brown-500 bg-brown-800 p-2 text-sm leading-tight text-brown-100">
            <p>Your issue is now on the board.</p>
            <p>
              {activeIssuesWaitForNextCouncil
                ? 'Today’s council is complete. This issue will wait for the next council.'
                : 'Issues with support can reach the council agenda.'}
            </p>
          </div>
        )}
      </form>

      <div className="mt-5 flex flex-col gap-4">
        {issues === undefined && <p className="text-brown-200">Loading...</p>}
        {issues && issues.length === 0 && (
          <p className="text-brown-200">
            No active issues yet. Talk with a campus leader or post the first proposal.
          </p>
        )}
        {issues?.map((issue) => (
          <article key={issue._id} className="box">
            <div className="bg-brown-700 p-3 leading-tight">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-lg text-white">{issue.title}</h3>
                <span className="shrink-0 text-xs uppercase text-brown-200">{issue.category}</span>
              </div>
              <p className="mt-2 text-sm">{issue.description}</p>
              <p className="mt-3 text-xs text-brown-200">
                {issue.authorNickname}
                {issue.authorDisciplineFaction && ` / ${issue.authorDisciplineFaction}`}
              </p>
              {issue.sponsorNpcName && (
                <p className="mt-1 text-xs text-amber-100">
                  Sponsored by {issue.sponsorNpcName} / {issue.sponsorNpcRole}
                </p>
              )}
              {activeIssuesWaitForNextCouncil && (
                <p className="mt-2 text-xs text-amber-100">Waiting for next council</p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  className="bg-clay-700 border-2 border-clay-900 px-2 py-1 text-sm text-white disabled:opacity-50"
                  data-testid="campus-issue-support"
                  type="button"
                  disabled={!!issue.currentVote}
                  onClick={() => onVote(issue._id, 'support')}
                >
                  Support {issue.supportCount}
                </button>
                <button
                  className="bg-brown-900 border-2 border-brown-500 px-2 py-1 text-sm text-white disabled:opacity-50"
                  data-testid="campus-issue-oppose"
                  type="button"
                  disabled={!!issue.currentVote}
                  onClick={() => onVote(issue._id, 'oppose')}
                >
                  Oppose {issue.opposeCount}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
