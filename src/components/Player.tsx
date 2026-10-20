import type { Ref } from 'react';
import type { Container } from 'pixi.js';
import { resolveCharacterKey } from '../../data/characterCatalog';
import { getResidentDisplayName } from '../../data/campusResidents';
import { reactionEmoji } from '../../data/characterReactions';
import { useDisplayClock } from '../hooks/useDisplayClock';
import { usePrivateNpcStatus } from './characterStatus';
import { Character } from './Character.tsx';
import { orientationDegrees } from '../../convex/util/geometry.ts';
import { characters } from '../../data/characters.ts';
import { toast } from 'react-toastify';
import { Player as ServerPlayer } from '../../convex/aiTown/player.ts';
import { GameId } from '../../convex/aiTown/ids.ts';
import { Location, locationFields, playerLocation } from '../../convex/aiTown/location.ts';
import { useHistoricalValue } from '../hooks/useHistoricalValue.ts';
import { ServerGame } from '../hooks/serverGame.ts';

export type SelectElement = (element?: { kind: 'player'; id: GameId<'players'> }) => void;

const logged = new Set<string>();

export const Player = ({
  displayedContainerRef,
  game,
  isViewer,
  player,
  onClick,
  historicalTime,
  worldId = '',
  showNameLabel = false,
}: {
  displayedContainerRef?: Ref<Container>;
  game: ServerGame;
  isViewer: boolean;
  player: ServerPlayer;

  onClick: SelectElement;
  historicalTime?: number;
  worldId?: string;
  showNameLabel?: boolean;
}) => {
  const description = game.playerDescriptions.get(player.id);
  const playerCharacter =
    description && resolveCharacterKey(description.character, description.governanceRole);
  const privateStatus = usePrivateNpcStatus(worldId, player.id);
  const now = useDisplayClock(player.reaction?.expiresAt);
  if (!playerCharacter) {
    throw new Error(`Player ${player.id} has no character`);
  }
  const character = characters.find((c) => c.name === playerCharacter);

  const locationBuffer = game.world.historicalLocations?.get(player.id);
  const historicalLocation = useHistoricalValue<Location>(
    locationFields,
    historicalTime,
    playerLocation(player),
    locationBuffer,
  );
  if (!character) {
    if (!logged.has(playerCharacter)) {
      logged.add(playerCharacter);
      toast.error(`Unknown character ${playerCharacter}`);
    }
    return null;
  }

  if (!historicalLocation) {
    return null;
  }

  const isSpeaking = !![...game.world.conversations.values()].find(
    (c) => c.isTyping?.playerId === player.id,
  );
  const isThinking =
    !isSpeaking &&
    !![...game.world.agents.values()].find(
      (a) => a.playerId === player.id && !!a.inProgressOperation,
    );
  const tileDim = game.worldMap.tileDim;
  const historicalFacing = { dx: historicalLocation.dx, dy: historicalLocation.dy };
  return (
    <>
      <Character
        displayedContainerRef={displayedContainerRef}
        characterKey={character.name}
        x={historicalLocation.x * tileDim + tileDim / 2}
        y={historicalLocation.y * tileDim + tileDim / 2}
        orientation={orientationDegrees(historicalFacing)}
        isMoving={historicalLocation.speed > 0}
        isThinking={privateStatus ? privateStatus === 'thinking' : isThinking}
        isSpeaking={privateStatus ? privateStatus === 'speaking' : isSpeaking}
        emoji={
          player.activity && player.activity.until > (historicalTime ?? Date.now())
            ? player.activity?.emoji
            : undefined
        }
        isViewer={isViewer}
        textureUrl={character.textureUrl}
        spritesheetData={character.spritesheetData}
        speed={character.speed}
        animationSpeeds={character.animationSpeeds}
        mirroredDirections={character.mirroredDirections}
        displaySize={character.displaySize}
        frameSize={character.frameSize}
        sampling={character.sampling}
        footBaseline={character.footBaseline}
        standingFrames={character.standingFrames}
        reaction={reactionEmoji(player.reaction, now)}
        nameLabel={
          showNameLabel && description
            ? getResidentDisplayName(
                player.human ? undefined : description.governanceRole,
                description.name,
              )
            : undefined
        }
        onClick={() => {
          onClick({ kind: 'player', id: player.id });
        }}
      />
    </>
  );
};
