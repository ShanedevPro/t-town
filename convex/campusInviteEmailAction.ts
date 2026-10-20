'use node';

import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';
import type { Id } from './_generated/dataModel';
import { internalAction } from './_generated/server';
import { sendAliyunDirectMail } from './aliyunDirectMail';
import { validateAliyunActionMessage } from './aliyunEmailAction';
import { readEmailRuntimeConfig, sanitizeProviderError } from './clerkEmail';
import { invitationMessage } from './campus/inviteEmail';

const claimRef = makeFunctionReference<
  'mutation',
  { deliveryId: Id<'campusInviteEmailDeliveries'> },
  { email: string; expiresAt?: number; attempt: number } | null
>('campusInviteEmails:claim');
const finishRef = makeFunctionReference<
  'mutation',
  {
    deliveryId: Id<'campusInviteEmailDeliveries'>;
    attempt: number;
    status: 'accepted' | 'failed' | 'uncertain';
    providerEnvId?: string;
    errorCode?: string;
  },
  null
>('campusInviteEmails:finish');

export function isConfirmedProviderRejection(code: string) {
  return [
    'provider_throttled',
    'provider_authentication_failed',
    'provider_rejected_request',
  ].includes(code);
}

export const send = internalAction({
  args: { deliveryId: v.id('campusInviteEmailDeliveries') },
  handler: async (ctx, args) => {
    const claimed = await ctx.runMutation(claimRef, args);
    if (!claimed) return null;
    let message;
    let config;
    try {
      config = readEmailRuntimeConfig();
      if (config.mode !== 'aliyun' || !config.aliyun)
        throw new Error('Email configuration missing.');
      message = validateAliyunActionMessage(invitationMessage(claimed.email, claimed.expiresAt));
    } catch {
      await ctx.runMutation(finishRef, {
        ...args,
        attempt: claimed.attempt,
        status: 'failed',
        errorCode: 'email_configuration_missing',
      });
      return null;
    }
    let providerEnvId: string;
    try {
      providerEnvId = await sendAliyunDirectMail(config.aliyun!, message);
    } catch (error) {
      const errorCode = sanitizeProviderError(error);
      await ctx.runMutation(finishRef, {
        ...args,
        attempt: claimed.attempt,
        status: isConfirmedProviderRejection(errorCode) ? 'failed' : 'uncertain',
        errorCode,
      });
      return null;
    }
    // If persistence fails after provider acceptance, leave sending for reconciliation.
    // Never repeat the provider request to repair a database write.
    await ctx.runMutation(finishRef, {
      ...args,
      attempt: claimed.attempt,
      status: 'accepted',
      providerEnvId,
    });
    return null;
  },
});
