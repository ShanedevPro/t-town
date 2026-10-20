import { makeFunctionReference } from 'convex/server';
import type { Id, Doc } from '../../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from '../game-shell/campusIdentity';
import type { QuestId, QuestReceipt, QuestState } from '../../../shared/goldieQuests';
export type QuestArrival = { worldId: Id<'worlds'>; reportedPosition: { x: number; y: number } };
export type QuestVisit = QuestArrival & {
  kind: 'position' | 'goldie' | 'pavilion_read' | 'forum_read';
};
export const questApi = {
  acknowledge: makeFunctionReference<
    'mutation',
    CampusIdentityArgs & {
      kind: 'companion' | 'goldie';
      worldId?: Id<'worlds'>;
      reportedPosition?: { x: number; y: number };
    },
    QuestState
  >('goldieQuests:acknowledgeIntroduction'),
  getState: makeFunctionReference<'query', CampusIdentityArgs, QuestState>('goldieQuests:getState'),
  preferences: makeFunctionReference<
    'mutation',
    CampusIdentityArgs & { tracked?: QuestId; paused?: boolean },
    null
  >('goldieQuests:setPreferences'),
  visit: makeFunctionReference<'mutation', CampusIdentityArgs & QuestVisit, QuestState>(
    'goldieQuests:recordVisit',
  ),
  claim: makeFunctionReference<
    'mutation',
    CampusIdentityArgs & QuestArrival & { questIds: QuestId[]; requestId: string },
    QuestReceipt
  >('goldieQuests:claimRewards'),
  graduate: makeFunctionReference<'mutation', CampusIdentityArgs & QuestArrival, number>(
    'goldieQuests:graduate',
  ),
  plan: makeFunctionReference<'query', CampusIdentityArgs, Doc<'goldieTravelPlans'> | null>(
    'goldieQuests:getTravelPlan',
  ),
  savePlan: makeFunctionReference<
    'mutation',
    CampusIdentityArgs &
      QuestArrival & {
        requestId: string;
        expectedRevision: number;
        instruction: string;
        spendCap: number;
        publicEncounters: boolean;
        keepsakeAcquisitionId?: Id<'petItemAcquisitions'>;
      },
    Doc<'goldieTravelPlans'>
  >('goldieQuests:saveTravelPlan'),
};
