import { assertCharacterSetupChoices } from '../shared/characterProfile';
import { INVITED_GUEST_AFFILIATION_ID } from '../shared/schoolRegistry';
import { attachPortrait } from './profilePortraitRecords';
import { accountAccess, admitAccount } from './schoolRegistry/access';
import { activationWaitingState } from './betaAccess/policy';
import { ConvexError, v } from 'convex/values';
import { isStudentAppearance } from '../data/characterCatalog';
import { type Id, type Doc } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import {
  buildCampusProfileRecord,
  disciplineFactionForAcademicField,
  type CampusProfileRecord,
} from './campus/campusProfile';
import { buildCampusEntryState, buildCampusRequestRecord } from './campus/entryState';
import { parseAdminEmails, shouldAllowSimulatedIdentity } from './campus/identity';
import { assertSimulatedIdentityBinding } from './campus/simulatedIdentity';
import { validateTtownProductionEnv } from './campus/env';
import { isPlayerPortraitId } from '../data/portraits';

type EnvLike = Record<string, string | undefined>;

const identityArgs = {
  tokenIdentifier: v.optional(v.string()),
  verifiedEmail: v.optional(v.string()),
};

const campusProfileArgs = {
  ...identityArgs,
  homeUniversityId: v.optional(v.string()),
  nickname: v.string(),
  avatar: v.string(),
  portraitId: v.optional(v.string()),
  portraitPresetId: v.optional(v.string()),
  portraitStorageId: v.optional(v.string()),
  profileRole: v.optional(v.string()),
  staffRole: v.optional(v.string()),
  gender: v.optional(v.string()),
  stage: v.string(),
  schoolOrDepartment: v.string(),
  residentialCollege: v.optional(v.string()),
  major: v.optional(v.string()),
  academicField: v.string(),
};

export const getEntryState = query({
  args: identityArgs,
  handler: async (ctx, args) => {
    const identity = await resolveEntryIdentity(ctx, args);
    const profile = identity.tokenIdentifier
      ? await ctx.db
          .query('studentProfiles')
          .withIndex('byTokenIdentifier', (q) =>
            q.eq('tokenIdentifier', identity.tokenIdentifier as string),
          )
          .first()
      : null;
    const access =
      identity.verifiedEmail && identity.tokenIdentifier
        ? await accountAccess(ctx.db, identity.tokenIdentifier, identity.verifiedEmail)
        : null;
    if (access?.revoked) throw new ConvexError('Account access has been revoked.');
    const registration = identity.tokenIdentifier ? await ctx.db.query('townRegistrations').withIndex('byAccount', q => q.eq('tokenIdentifier', identity.tokenIdentifier!)).unique() : null;
    if (access && access.classification.status === 'supported' && !access.admitted && (!registration?.codeGrant || registration.verifiedEmail !== identity.verifiedEmail)) {
      return { ...buildCampusEntryState({...identity,profile:null,classification:access.classification}), recommendedNextScreen:'waitlist' as const, accessMode:'waitlist' as const, availableDestinations:[], betaStatus: registration?.verifiedEmail === identity.verifiedEmail ? 'waiting' as const : 'registration_required' as const,
        ...await activationWaitingState(ctx.db) };
    }
    const result = buildCampusEntryState({
      ...identity,
      profile: access?.admitted ? toCampusProfileRecord(profile) : null,
      classification: access?.classification,
      waitlistScreen: false,
    });
    if (result.profile?.portraitStorageId) {
      const id=result.profile.portraitStorageId as Id<'_storage'>;
      result.profile.portraitUrl=id ? await ctx.storage.getUrl(id) ?? undefined : undefined;
    }
    return result;
  },
});

export const saveCampusProfile = mutation({
  args: campusProfileArgs,
  handler: async (ctx, args) => {
    const identity = await resolveEntryIdentity(ctx, args);
    const tokenIdentifier = requireEntryIdentity(identity.tokenIdentifier);
    const verifiedEmail = requireVerifiedEmail(identity.verifiedEmail);
    assertCharacterSetupChoices(args);
    const classification = await admitAccount(
      ctx.db,
      tokenIdentifier,
      verifiedEmail,
      args.homeUniversityId,
    );
    const now = Date.now();
    const profile = buildCampusProfileRecord({
      tokenIdentifier,
      verifiedEmail,
      input: {
        nickname: args.nickname,
        avatar: args.avatar,
        portraitId: args.portraitId,
        portraitPresetId: args.portraitPresetId,
        portraitStorageId: args.portraitStorageId,
        profileRole: args.profileRole,
        staffRole: args.staffRole,
        gender: args.gender,
        homeUniversityId: classification.homeUniversityId!,
        campusId: classification.campusId,
        affiliationType: classification.affiliationType!,
        stage: args.stage,
        schoolOrDepartment: args.schoolOrDepartment,
        residentialCollege: args.residentialCollege,
        major: args.major,
        academicField: args.academicField,
      },
      now,
    });
    if (profile.portraitStorageId) profile.portraitUrl=await ctx.storage.getUrl(profile.portraitStorageId as Id<'_storage'>) ?? undefined;
    const document = toStudentProfileDocument(profile);
    const existing = await ctx.db
      .query('studentProfiles')
      .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', tokenIdentifier))
      .first();

    await attachPortrait(ctx, tokenIdentifier, profile.portraitStorageId, existing?.portraitStorageId);
    if (existing) {
      // Preserve recorded historical routing; repair an absent legacy campus so
      // the saved profile can be read on the next login. townId controls access.
      const {
        createdAt: _createdAt,
        universityId: _universityId,
        campusId: _campusId,
        ...patch
      } = document;
      await ctx.db.patch(existing._id, {
        ...patch,
        ...(existing.campusId === undefined ? { campusId: document.campusId } : {}),
        portraitId: profile.portraitId,
        portraitPresetId: profile.portraitPresetId,
        portraitStorageId: profile.portraitStorageId,
        portraitUrl: profile.portraitUrl,
        gender: profile.gender,
        staffRole: profile.staffRole,
        updatedAt: now,
      });
      return await ctx.db.get(existing._id);
    }

    const profileId = await ctx.db.insert('studentProfiles', document);
    return await ctx.db.get(profileId);
  },
});

export const requestCampus = mutation({
  args: identityArgs,
  handler: async (ctx, args) => {
    const identity = await resolveEntryIdentity(ctx, args);
    const tokenIdentifier = requireEntryIdentity(identity.tokenIdentifier);
    const verifiedEmail = requireVerifiedEmail(identity.verifiedEmail);
    // The legacy no-form request is redirected to the validated waitlist policy.
    // buildCampusRequestRecord still raises the original classification errors
    // (THU already supported, coming-soon campus), but nothing is written here: a
    // record without the waitlist answers would bypass intake and validation.
    buildCampusRequestRecord({ tokenIdentifier, verifiedEmail, now: Date.now() });
    throw new ConvexError('Submit the T-Town waitlist form to register your school.');
  },
});

export async function resolveEntryIdentity(
  ctx: {
    auth: {
      getUserIdentity: () => Promise<{
        tokenIdentifier: string;
        email?: string;
        emailVerified?: boolean;
      } | null>;
    };
  },
  args: { tokenIdentifier?: string; verifiedEmail?: string },
  env: EnvLike = process.env,
) {
  validateTtownProductionEnv(env);
  const identity = await ctx.auth.getUserIdentity();

  if (identity) {
    return {
      tokenIdentifier: identity.tokenIdentifier,
      verifiedEmail:
        identity.emailVerified && identity.email ? identity.email.trim().toLowerCase() : null,
    };
  }

  if (args.tokenIdentifier && args.verifiedEmail && shouldAllowSimulatedIdentity(env)) {
    const tokenIdentifier = args.tokenIdentifier.trim();
    const verifiedEmail = args.verifiedEmail.trim().toLowerCase();
    assertSimulatedIdentityBinding({
      tokenIdentifier,
      isAdmin: parseAdminEmails(env.TTOWN_ADMIN_EMAILS).includes(verifiedEmail),
      env,
    });
    return {
      tokenIdentifier,
      verifiedEmail,
    };
  }

  return {
    tokenIdentifier: null,
    verifiedEmail: null,
  };
}

function requireEntryIdentity(tokenIdentifier: string | null) {
  if (!tokenIdentifier) {
    throw new ConvexError('Sign in before continuing.');
  }
  return tokenIdentifier;
}

function requireVerifiedEmail(verifiedEmail: string | null) {
  if (!verifiedEmail) {
    throw new ConvexError('Verify your education email before continuing.');
  }
  return verifiedEmail;
}

function toStudentProfileDocument(profile: ReturnType<typeof buildCampusProfileRecord>) {
  return {
    ...profile,
    universityId: 'thu_town', // Compatibility namespace; affiliation lives in homeUniversityId.
    townId: 'ttown' as const,
    roleVerification: 'self_declared' as const,
    schoolVerification: profile.homeUniversityId === INVITED_GUEST_AFFILIATION_ID
      ? 'not_verified' as const : 'email_verified' as const,
    entryYear: new Date(profile.createdAt).getFullYear(),
    studentStage: profile.stage,
    residentialCollege: profile.residentialCollege ?? '',
    disciplineFaction: disciplineFactionForAcademicField(profile.academicField),
  };
}

function toCampusProfileRecord(profile: Doc<'studentProfiles'> | null): CampusProfileRecord | null {
  if (
    !profile ||
    !profile.verifiedEmail ||
    !profile.verifiedEmailDomain ||
    !profile.homeUniversityId ||
    profile.campusId === undefined ||
    !profile.affiliationType ||
    !profile.stage ||
    !profile.academicField
  ) {
    return null;
  }

  return {
    tokenIdentifier: profile.tokenIdentifier,
    verifiedEmail: profile.verifiedEmail,
    verifiedEmailDomain: profile.verifiedEmailDomain,
    nickname: profile.nickname,
    avatar: profile.avatar,
    portraitPresetId: profile.portraitPresetId,
    portraitStorageId: profile.portraitStorageId,
    profileRole: profile.profileRole as CampusProfileRecord['profileRole'],
    staffRole: profile.staffRole as CampusProfileRecord['staffRole'],
    gender: profile.gender as CampusProfileRecord['gender'],
    ...(isPlayerPortraitId(profile.portraitId) ? { portraitId: profile.portraitId } : {}),
    homeUniversityId: profile.homeUniversityId,
    campusId: profile.campusId,
    affiliationType: profile.affiliationType as CampusProfileRecord['affiliationType'],
    stage: profile.stage as CampusProfileRecord['stage'],
    schoolOrDepartment: profile.schoolOrDepartment,
    ...(profile.residentialCollege ? { residentialCollege: profile.residentialCollege } : {}),
    major: profile.major ?? '',
    academicField: profile.academicField as CampusProfileRecord['academicField'],
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}
