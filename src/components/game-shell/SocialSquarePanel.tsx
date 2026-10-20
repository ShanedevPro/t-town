import { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from './campusIdentity';
import { SignalStationView, type SignalTarget, type SignalSafetyAction } from './SignalStationView';
import { Modal } from './shared';
import { ForumContent } from './ForumPanel';
import type { SignalStationTab } from './signalStationNavigation';

export function SocialSquarePanel({
  accountKey,
  profile,
  campusIdentityArgs,
  onClose,
  onOpenStudentChat,
  activeTab,
  onTabChange,
  forumUnread,
}: {
  accountKey: string;
  profile?: {
    nickname: string;
    avatar: string;
    universityId: string;
    homeUniversityId?: string;
    universityName?: string;
  };
  activeTab: SignalStationTab;
  onTabChange: (tab: SignalStationTab) => void;
  forumUnread: number;
  campusIdentityArgs: CampusIdentityArgs;
  onClose: () => void;
  onOpenStudentChat?: (id: Id<'campusSocialThreads'>, draft?: string) => void;
}) {
  const { i18n } = useTranslation();
  const en = i18n.resolvedLanguage?.startsWith('en') ?? false;
  const [selectedUniversities, setUniversities] = useState<string[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setRefreshKey((k) => k + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const identity = campusIdentityArgs;
  const own = useQuery(api.campusDiscovery.getMyCard, profile ? identity : 'skip');
  const allowance = useQuery(api.campusDiscovery.dailyAllowance, profile ? { ...identity, refreshKey } : 'skip');
  useEffect(() => {
    if (!allowance) return;
    const refresh = () => setRefreshKey(k => k + 1);
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = window.setTimeout(refresh, Math.max(20, allowance.resetsAt - Date.now() + 20));
    document.addEventListener('visibilitychange', visible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [allowance?.resetsAt]);
  const universities = useQuery(api.campusDiscovery.universities, profile ? identity : 'skip');
  const responses = useQuery(
    api.campusDiscovery.responses,
    profile ? { ...identity, refreshKey } : 'skip',
  );
  const feed = usePaginatedQuery(
    api.campusDiscovery.discover,
    profile ? { ...identity, universityIds: selectedUniversities, refreshKey } : 'skip',
    { initialNumItems: 30 },
  );
  const save = useMutation(api.campusDiscovery.saveCard);
  const pause = useMutation(api.campusDiscovery.setCardPaused);
  const remove = useMutation(api.campusDiscovery.deleteCard);
  const skip = useMutation(api.campusDiscovery.skipCard);
  const undo = useMutation(api.campusDiscovery.undoSkip);
  const interest = useMutation(api.campusDiscovery.sendInterest);
  const greet = useMutation(api.campusDiscovery.addGreeting);
  const resolve = useMutation(api.campusDiscovery.resolveRequest);
  const seen = useMutation(api.campusDiscovery.markResponsesSeen);
  const block = useMutation(api.campusSocial.blockSocialUser);
  const report = useMutation(api.campusSocial.reportSocialContent);
  const requestIds = useRef(new Map<string, string>());
  const loadMore = useCallback(() => {
    if (feed.status === 'CanLoadMore') feed.loadMore(30);
  }, [feed.status, feed.loadMore]);
  const onSafety = async (target: SignalTarget, action: SignalSafetyAction) => {
    if (action === 'block') await block({ ...identity, ...target });
    else await report({ ...identity, ...target, reason: action });
  };
  if (!profile)
    return (
      <Modal title={en ? 'Signal Station' : '信号台'} onClose={onClose}>
        <p>{en ? 'Complete your campus profile first.' : '请先完成校园资料。'}</p>
      </Modal>
    );
  return (
    <SignalStationView
      key={accountKey}
      accountKey={accountKey}
      activeTab={activeTab}
      onTabChange={onTabChange}
      forumUnread={forumUnread}
      renderForum={(active) => (
        <ForumContent accountKey={accountKey} identity={identity} active={active} />
      )}
      profile={{
        ...profile,
        universityName:
          profile.universityName ??
          universities?.find((u) => u.id === (profile.homeUniversityId ?? profile.universityId))
            ?.name ??
          (profile.universityId === 'thu_town' ? '清华大学' : profile.universityId),
      }}
      en={en}
      cards={feed.results}
      myCard={own}
      dailyAllowance={allowance}
      dailyAllowanceLoading={allowance === undefined}
      responses={responses}
      universities={universities ?? []}
      selectedUniversities={selectedUniversities}
      onFilter={setUniversities}
      loading={feed.status === 'LoadingFirstPage' || feed.status === 'LoadingMore'}
      hasMore={feed.status === 'CanLoadMore'}
      onMore={loadMore}
      onSave={(introduction, interestsText) => save({ ...identity, introduction, interestsText })}
      onPause={(paused) => pause({ ...identity, paused })}
      onDelete={() => remove(identity)}
      onSkip={(signalId) => skip({ ...identity, signalId })}
      onUndo={() => undo(identity)}
      onInterest={async (signalId) => {
        const requestId = requestIds.current.get(signalId) ?? crypto.randomUUID();
        requestIds.current.set(signalId, requestId);
        const result = await interest({ ...identity, signalId, requestId });
        requestIds.current.delete(signalId);
        return result;
      }}
      onGreeting={(threadId, body) => greet({ ...identity, threadId, body })}
      onResolve={(threadId, action) => resolve({ ...identity, threadId, action })}
      onSeen={(incoming, through) => seen({ ...identity, incoming, through })}
      onSafety={onSafety}
      onChat={(id, draft) => onOpenStudentChat?.(id, draft)}
      onClose={onClose}
    />
  );
}
