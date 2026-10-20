import Button from './Button';
import interactImg from '../../../assets/interact.svg';
import { useConvex, useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { Id } from '../../../convex/_generated/dataModel';
import { MouseEvent, useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { waitForInput, waitForQueryResult } from '../../hooks/sendInput';
import { useServerGame } from '../../hooks/serverGame';
import { getCampusEntryActionLabel } from '../../newUserJourney';
import { toastOnError } from '../../toasts';
import StudentProfileModal, { StudentProfileFormState } from '../StudentProfileModal';

export default function InteractButton() {
  const { t, i18n } = useTranslation();
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [joining, setJoining] = useState(false);
  const worldStatus = useQuery(api.world.defaultWorldStatus, {});
  const worldId = worldStatus?.worldId;
  const game = useServerGame(worldId);
  const userStatus = useQuery(api.world.userStatus, worldId ? { worldId } : 'skip');
  const profileOptions = useQuery(api.campus.getStudentProfileOptions);
  const currentProfile = useQuery(api.campus.getCurrentStudentProfile, {});
  const userPlayerId = game?.currentPlayerId ?? userStatus?.currentPlayerId ?? undefined;
  const join = useMutation(api.world.joinWorld);
  const leave = useMutation(api.world.leaveWorld);
  const saveProfile = useMutation(api.campus.saveStudentProfile);
  const isPlaying = !!userPlayerId;
  const actionLabel = joining
    ? 'Entering...'
    : getCampusEntryActionLabel({
        isPlaying,
        hasProfile: !!currentProfile,
        isJoining: joining,
      });

  const convex = useConvex();
  const joinInput = useCallback(
    async (worldId: Id<'worlds'>) => {
      return await toastOnError(
        (async () => {
          const inputId = await join({ worldId });
          if (inputId) {
            await waitForInput(convex, inputId);
          }
          await waitForQueryResult(
            convex.watchQuery(api.world.currentPlayer, { worldId }),
            (player) => player !== undefined && player !== null,
            10000,
          );
        })(),
        {
          fallback: t('gameShell.toasts.enterCampusFailed'),
          language: i18n.resolvedLanguage,
        },
      );
    },
    [convex, i18n.resolvedLanguage, join, t],
  );

  const saveProfileAndJoin = useCallback(
    async (profile: StudentProfileFormState) => {
      const result = await toastOnError(saveProfile(profile), {
        fallback: t('profile.saveFailed'),
        language: i18n.resolvedLanguage,
      });
      if (!result.ok) {
        return;
      }
      setProfileModalOpen(false);
      if (worldId && game !== undefined) {
        setJoining(true);
        try {
          await joinInput(worldId);
        } finally {
          setJoining(false);
        }
      }
    },
    [game, i18n.resolvedLanguage, joinInput, saveProfile, t, worldId],
  );

  const joinOrLeaveGame = async (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (joining || !worldId || game === undefined) {
      return;
    }
    if (isPlaying) {
      console.log(`Leaving game for player ${userPlayerId}`);
      await toastOnError(leave({ worldId }), {
        fallback: t('gameShell.toasts.leaveCampusFailed'),
        language: i18n.resolvedLanguage,
      });
    } else {
      if (currentProfile === undefined || !profileOptions) {
        return;
      }
      if (!currentProfile) {
        setProfileModalOpen(true);
        return;
      }
      console.log(`Joining game`);
      setJoining(true);
      try {
        await joinInput(worldId);
      } finally {
        setJoining(false);
      }
    }
  };
  return (
    <>
      <Button
        imgUrl={interactImg}
        onClick={joinOrLeaveGame}
        testId="campus-interact"
        className={joining ? 'opacity-50 cursor-not-allowed' : undefined}
      >
        {actionLabel}
      </Button>
      <StudentProfileModal
        isOpen={profileModalOpen}
        options={profileOptions}
        existingProfile={currentProfile}
        onRequestClose={() => setProfileModalOpen(false)}
        onSave={saveProfileAndJoin}
      />
    </>
  );
}
