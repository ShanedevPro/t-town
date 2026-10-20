import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { Id } from '../../convex/_generated/dataModel';
import closeImg from '../../assets/close.svg';
import { CampusIssueDraftInput } from '../campusIssueDraft';
import { SelectElement } from './Player';
import { Messages } from './Messages';
import { toastOnError } from '../toasts';
import { useSendInput } from '../hooks/sendInput';
import { GameId } from '../../convex/aiTown/ids';
import { ServerGame } from '../hooks/serverGame';
import { useTranslation } from 'react-i18next';
import { getResidentDisplayName } from '../../data/campusResidents';

export default function PlayerDetails({
  worldId,
  engineId,
  game,
  playerId,
  setSelectedElement,
  scrollViewRef,
  showCloseButton = true,
}: {
  worldId: Id<'worlds'>;
  engineId: Id<'engines'>;
  game: ServerGame;
  playerId?: GameId<'players'>;
  setSelectedElement: SelectElement;
  scrollViewRef: React.RefObject<HTMLDivElement>;
  showCloseButton?: boolean;
  onIssueDraftCreated?: (draft: CampusIssueDraftInput) => void;
}) {
  const { t, i18n } = useTranslation();
  const userStatus = useQuery(api.world.userStatus, { worldId });

  const players = [...game.world.players.values()];
  const humanPlayer = userStatus?.currentPlayerId
    ? players.find((player) => player.id === userStatus.currentPlayerId)
    : undefined;
  const humanConversation = humanPlayer ? game.world.playerConversation(humanPlayer) : undefined;
  // Always select the other player if we're in a conversation with them.
  if (humanPlayer && humanConversation) {
    const otherPlayerIds = [...humanConversation.participants.keys()].filter(
      (p) => p !== humanPlayer.id,
    );
    playerId = otherPlayerIds[0];
  }

  const player = playerId && game.world.players.get(playerId);
  const playerConversation = player && game.world.playerConversation(player);

  const previousConversation = useQuery(
    api.world.previousConversation,
    playerId ? { worldId, playerId } : 'skip',
  );

  const playerDescription = playerId && game.playerDescriptions.get(playerId);
  const isMe = !!humanPlayer && !!player && player.id === humanPlayer.id;
  const campusTown = useQuery(api.campus.getDefaultTown);
  const studentProfile = useQuery(api.campus.getCurrentStudentProfile, isMe ? {} : 'skip');

  const startConversation = useSendInput(engineId, 'startConversation');
  const acceptInvite = useSendInput(engineId, 'acceptInvite');
  const rejectInvite = useSendInput(engineId, 'rejectInvite');
  const leaveConversation = useSendInput(engineId, 'leaveConversation');

  if (!playerId) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-lg leading-tight text-brown-100">
        Click a campus leader to inspect their role, then start a conversation.
      </div>
    );
  }
  if (!player) {
    return null;
  }
  const canInvite = !isMe && !playerConversation && humanPlayer && !humanConversation;
  const sameConversation =
    !isMe &&
    humanPlayer &&
    humanConversation &&
    playerConversation &&
    humanConversation.id === playerConversation.id;
  const hasSameConversation = !!sameConversation;

  const humanStatus =
    humanPlayer && humanConversation && humanConversation.participants.get(humanPlayer.id)?.status;
  const playerStatus = playerConversation && playerConversation.participants.get(playerId)?.status;

  const haveInvite = sameConversation && humanStatus?.kind === 'invited';
  const waitingForAccept =
    sameConversation && playerConversation.participants.get(playerId)?.status.kind === 'invited';
  const waitingForNearby =
    sameConversation && playerStatus?.kind === 'walkingOver' && humanStatus?.kind === 'walkingOver';
  const showActiveConversation = !isMe && !!playerConversation && hasSameConversation;

  const inConversationWithMe =
    sameConversation &&
    playerStatus?.kind === 'participating' &&
    humanStatus?.kind === 'participating';

  const onStartConversation = async () => {
    if (!humanPlayer || !playerId) {
      return;
    }
    console.log(`Starting conversation`);
    await toastOnError(startConversation({ playerId: humanPlayer.id, invitee: playerId }), {
      fallback: t('gameShell.contacts.startFailed'),
      language: i18n.resolvedLanguage,
    });
  };
  const onAcceptInvite = async () => {
    if (!humanPlayer || !humanConversation || !playerId) {
      return;
    }
    await toastOnError(
      acceptInvite({
        playerId: humanPlayer.id,
        conversationId: humanConversation.id,
      }),
      {
        fallback: t('gameShell.contacts.conversationActionFailed'),
        language: i18n.resolvedLanguage,
      },
    );
  };
  const onRejectInvite = async () => {
    if (!humanPlayer || !humanConversation) {
      return;
    }
    await toastOnError(
      rejectInvite({
        playerId: humanPlayer.id,
        conversationId: humanConversation.id,
      }),
      {
        fallback: t('gameShell.contacts.conversationActionFailed'),
        language: i18n.resolvedLanguage,
      },
    );
  };
  const onLeaveConversation = async () => {
    if (!humanPlayer || !inConversationWithMe || !humanConversation) {
      return;
    }
    await toastOnError(
      leaveConversation({
        playerId: humanPlayer.id,
        conversationId: humanConversation.id,
      }),
      {
        fallback: t('gameShell.contacts.conversationActionFailed'),
        language: i18n.resolvedLanguage,
      },
    );
  };
  // const pendingSuffix = (inputName: string) =>
  //   [...inflightInputs.values()].find((i) => i.name === inputName) ? ' opacity-50' : '';

  const pendingSuffix = (_s: string) => '';
  const studentStageLabel =
    studentProfile &&
    campusTown?.studentStages.find((stage) => stage.id === studentProfile.studentStage)
      ?.displayName;
  const disciplineFactionLabel =
    studentProfile &&
    campusTown?.disciplineFactions.find(
      (faction) => faction.id === studentProfile.disciplineFaction,
    )?.displayName;
  const universityLabel =
    studentProfile && (campusTown?.town?.shortName ?? studentProfile.universityId);
  const activityStatus =
    !playerConversation && player.activity && player.activity.until > Date.now()
      ? player.activity.description
      : undefined;
  const formattedActivityStatus =
    activityStatus && activityStatus.length > 0
      ? activityStatus[0].toUpperCase() + activityStatus.slice(1)
      : activityStatus;

  return (
    <>
      <div className="flex gap-4">
        <div className="box mr-auto w-3/4 sm:w-full">
          <h2 className="bg-brown-700 p-2 text-center font-display text-2xl tracking-wider text-white shadow-solid sm:text-4xl">
            {playerDescription &&
              getResidentDisplayName(
                player.human ? undefined : playerDescription.governanceRole,
                playerDescription.name,
              )}
          </h2>
        </div>
        {showCloseButton && (
          <button
            type="button"
            className="button cursor-pointer text-2xl text-white shadow-solid pointer-events-auto"
            onClick={() => setSelectedElement(undefined)}
          >
            <h2 className="h-full bg-clay-700">
              <img className="h-4 w-4 sm:h-5 sm:w-5" src={closeImg} />
            </h2>
          </button>
        )}
      </div>
      {canInvite && (
        <button type="button"
          className={
            'mt-6 button text-white shadow-solid text-xl cursor-pointer pointer-events-auto' +
            pendingSuffix('startConversation')
          }
          onClick={onStartConversation}
        >
          <div className="h-full bg-clay-700 text-center">
            <span>Start conversation</span>
          </div>
        </button>
      )}
      {waitingForAccept && (
        <button type="button" className="mt-6 button text-white shadow-solid text-xl cursor-pointer pointer-events-auto opacity-50">
          <div className="h-full bg-clay-700 text-center">
            <span>Waiting for accept...</span>
          </div>
        </button>
      )}
      {waitingForNearby && (
        <>
          <button type="button" className="mt-6 button text-white shadow-solid text-xl cursor-pointer pointer-events-auto opacity-50">
            <div className="h-full bg-clay-700 text-center">
              <span>Walking over...</span>
            </div>
          </button>
          <p className="mt-2 text-sm text-brown-200">
            The conversation will unlock when both characters are nearby.
          </p>
        </>
      )}
      {inConversationWithMe && (
        <button type="button"
          className={
            'mt-6 button text-white shadow-solid text-xl cursor-pointer pointer-events-auto' +
            pendingSuffix('leaveConversation')
          }
          onClick={onLeaveConversation}
        >
          <div className="h-full bg-clay-700 text-center">
            <span>Leave conversation</span>
          </div>
        </button>
      )}
      {haveInvite && (
        <>
          <button type="button"
            className={
              'mt-6 button text-white shadow-solid text-xl cursor-pointer pointer-events-auto' +
              pendingSuffix('acceptInvite')
            }
            onClick={onAcceptInvite}
          >
            <div className="h-full bg-clay-700 text-center">
              <span>Accept</span>
            </div>
          </button>
          <button type="button"
            className={
              'mt-6 button text-white shadow-solid text-xl cursor-pointer pointer-events-auto' +
              pendingSuffix('rejectInvite')
            }
            onClick={onRejectInvite}
          >
            <div className="h-full bg-clay-700 text-center">
              <span>Reject</span>
            </div>
          </button>
        </>
      )}
      {formattedActivityStatus && (
        <div className="box mt-6 flex-grow">
          <h2 className="bg-brown-700 text-center text-base sm:text-lg">
            {formattedActivityStatus}
          </h2>
        </div>
      )}
      {isMe && studentProfile && (
        <div className="box mt-6">
          <div className="bg-brown-700 text-sm leading-tight p-2">
            <p className="text-base sm:text-lg text-white">{studentProfile.nickname}</p>
            <p>{universityLabel}</p>
            <p>
              {studentStageLabel ?? studentProfile.studentStage} / {studentProfile.entryYear}
            </p>
            <p>{disciplineFactionLabel ?? studentProfile.disciplineFaction}</p>
            {studentProfile.schoolOrDepartment && <p>{studentProfile.schoolOrDepartment}</p>}
            {studentProfile.residentialCollege && <p>{studentProfile.residentialCollege}</p>}
          </div>
        </div>
      )}
      <div className="desc my-6">
        <p className="-m-4 bg-brown-700 text-base leading-tight text-brown-100 sm:text-lg">
          {!isMe && playerDescription?.description}
          {isMe && <i>This is you!</i>}
          {!isMe && inConversationWithMe && (
            <>
              <br />
              <br />(<i>Conversing with you!</i>)
            </>
          )}
          {playerDescription?.governanceRole && (
            <>
              <br />
              <br />Role: {playerDescription.governanceRole}
            </>
          )}
        </p>
      </div>
      {showActiveConversation && (
        <Messages
          worldId={worldId}
          engineId={engineId}
          inConversationWithMe={inConversationWithMe ?? false}
          conversation={{ kind: 'active', doc: playerConversation }}
          humanPlayer={humanPlayer}
          scrollViewRef={scrollViewRef}
        />
      )}
      {!playerConversation && previousConversation && (
        <>
          <div className="box flex-grow">
            <h2 className="bg-brown-700 text-center text-lg">Previous conversation</h2>
          </div>
          <Messages
            worldId={worldId}
            engineId={engineId}
            inConversationWithMe={false}
            conversation={{ kind: 'archived', doc: previousConversation }}
            humanPlayer={humanPlayer}
            scrollViewRef={scrollViewRef}
          />
        </>
      )}
    </>
  );
}
