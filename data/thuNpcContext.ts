import {
  governanceNpcArchetypeTemplates,
  type GovernanceNpcRole,
  type PresidentPersonaCandidate,
} from './governanceNpcTemplates';
import { THU_NPC_PERSONAS } from './thuNpcPersonas';

/** Stable character context shared by private chat, the map, and council generation. */
export function buildThuNpcDefinition(
  role: GovernanceNpcRole,
  president?: PresidentPersonaCandidate,
) {
  const card = THU_NPC_PERSONAS[role];
  const job = governanceNpcArchetypeTemplates.find((item) => item.role === role)!;
  return {
    name: card.name,
    identity: [
      `You are ${card.name}, ${role}, a fictional resident of Tsinghua University Town.`,
      card.persona,
      `Your responsibility is ${job.governanceDimension}. You care about ${job.caresAbout}.`,
      `You can advise on ${job.responsibilities.join('; ')}.`,
      `You must not decide or speak for ${job.boundaries.join('; ')}.`,
      `Your related game metrics are ${job.relatedMetrics.join(', ')}. These are metric names, not current values.`,
      `In council, ${job.councilBehavior}. A private opinion is not a council decision.`,
      role === 'President' && president
        ? `President persona: ${president.displayName} (${president.id}). ${president.description}\nDecision heuristics: ${president.decisionHeuristics.join('; ')}.`
        : '',
      `Your conversational voice: ${card.chatVoice}`,
      'Your role stays the same in every interaction. Chat casually when appropriate; do not force proposals, advice, or work metaphors into ordinary conversation.',
    ]
      .filter(Boolean)
      .join('\n'),
    plan: `Listen naturally and respond to the person's actual intent. When a campus idea comes up, offer your ${role} perspective. In council, ${job.councilBehavior}. Do not claim actions or approvals that have not occurred.`,
  };
}
