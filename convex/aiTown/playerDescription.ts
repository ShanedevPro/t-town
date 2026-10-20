import { ObjectType, v } from 'convex/values';
import { GameId, parseGameId, playerId } from './ids';

export const serializedPlayerDescription = {
  playerId,
  name: v.string(),
  description: v.string(),
  character: v.string(),
  governanceRole: v.optional(v.string()),
  universityId: v.optional(v.string()),
};
export type SerializedPlayerDescription = ObjectType<typeof serializedPlayerDescription>;

export class PlayerDescription {
  playerId: GameId<'players'>;
  name: string;
  description: string;
  character: string;
  governanceRole?: string;
  universityId?: string;

  constructor(serialized: SerializedPlayerDescription) {
    const { playerId, name, description, character, governanceRole, universityId } = serialized;
    this.playerId = parseGameId('players', playerId);
    this.name = name;
    this.description = description;
    this.character = character;
    this.governanceRole = governanceRole;
    this.universityId = universityId;
  }

  serialize(): SerializedPlayerDescription {
    const { playerId, name, description, character, governanceRole, universityId } = this;
    return {
      playerId,
      name,
      description,
      character,
      governanceRole,
      universityId,
    };
  }
}
