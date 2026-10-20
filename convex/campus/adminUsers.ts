import { classifyVerifiedEmail } from './entry';
import type { PublicSchoolRegistry } from '../../shared/schoolRegistry';
import type { CampusInviteAccess } from './invites';

export type ClerkDirectoryUser = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  primaryEmailAddressId: string | null;
  emailAddresses: { id: string; emailAddress: string; verification: { status: string } | null }[];
  createdAt: number;
  lastSignInAt: number | null;
};
export type DirectoryIdentity = {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  createdAt: number;
  lastSignInAt: number | null;
};
export type DirectoryUser = DirectoryIdentity & {
  nickname: string | null;
  profileComplete: boolean;
  applicationStatus: 'submitted' | 'shortlisted' | 'approved' | 'not_selected' | 'withdrawn' | null;
  betaAccess: CampusInviteAccess['status'] | 'unregistered' | 'waiting' | 'activated' |
    'active' | 'unapproved' | 'deleting' | 'unverified';
};

export function projectCampusUser(
  user: ClerkDirectoryUser,
  universityId: string,
  registry?: PublicSchoolRegistry,
): DirectoryIdentity | null {
  const primary = user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId);
  if (!primary) return null;
  const classified = classifyVerifiedEmail(primary.emailAddress, registry);
  // Match the effective primary email used by campus authentication, including
  // unverified registrations, without treating verification as authorization.
  if (classified.campusId !== universityId || classified.status !== 'supported') return null;
  return {
    id: user.id,
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || '',
    email: classified.email,
    verified: primary.verification?.status === 'verified',
    createdAt: user.createdAt,
    lastSignInAt: user.lastSignInAt,
  };
}

export function decodeDirectoryCursor(cursor?: string): number {
  if (!cursor) return 0;
  if (!/^v1:\d{1,8}$/.test(cursor)) throw new Error('Invalid directory cursor.');
  return Number(cursor.slice(3));
}

export async function readDirectoryPage(
  read: (
    offset: number,
    limit: number,
  ) => Promise<{ data: ClerkDirectoryUser[]; totalCount: number }>,
  universityId: string,
  cursor?: string,
  registry?: PublicSchoolRegistry,
): Promise<{ items: DirectoryIdentity[]; nextCursor: string | null }> {
  let offset = decodeDirectoryCursor(cursor);
  const items: DirectoryIdentity[] = [];
  // Bound provider calls even when many accounts belong to another campus.
  // A partial/empty page with a cursor is not the end of the filtered directory.
  for (let batch = 0; batch < 5; batch += 1) {
    const page = await read(offset, 100);
    for (const user of page.data) {
      offset += 1;
      const projected = projectCampusUser(user, universityId, registry);
      if (projected) items.push(projected);
      if (items.length === 20)
        return { items, nextCursor: offset < page.totalCount ? `v1:${offset}` : null };
    }
    if (!page.data.length || offset >= page.totalCount) return { items, nextCursor: null };
  }
  return { items, nextCursor: `v1:${offset}` };
}
