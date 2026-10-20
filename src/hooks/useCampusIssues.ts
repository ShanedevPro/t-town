import { useMemo } from 'react';
import { useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import type { CampusIdentityArgs } from '../../convex/campus/identity';
import { mergeCampusIssueVotes, stableCampusIssueIds } from '../campusIssueVotes';

export function useCampusIssues(
  args: { universityId?: string; includeArchived?: boolean } & CampusIdentityArgs,
) {
  const summaries = useQuery(api.campus.listCampusIssueSummaries, args);
  // Vote-count sorting must not change the private query's arguments for every student.
  const issueIds = useMemo(() => stableCampusIssueIds(summaries), [summaries]);
  const votes = useQuery(
    api.campus.listMyCampusIssueVotes,
    issueIds
      ? {
          universityId: args.universityId,
          tokenIdentifier: args.tokenIdentifier,
          simulatedEmail: args.simulatedEmail,
          issueIds: issueIds as Id<'campusIssues'>[],
        }
      : 'skip',
  );
  return useMemo(() => mergeCampusIssueVotes(summaries, votes), [summaries, votes]);
}
