'use node';

import { ConvexError, v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { internalAction } from './_generated/server';
import { sendAliyunDirectMail, type AliyunDirectMailMessage } from './aliyunDirectMail';
import { readEmailRuntimeConfig, sanitizeProviderError, isSingleEmailAddress } from './clerkEmail';

export const send = internalAction({
  args: {
    recipient: v.string(),
    subject: v.string(),
    htmlBody: v.optional(v.string()),
    textBody: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const message = validateAliyunActionMessage(args);
    const allowed = await ctx.runQuery(
      makeFunctionReference<'query', { email: string }, boolean>(
        'emailDelivery:isAuthEmailRecipientAllowed',
      ),
      { email: message.recipient },
    );
    if (!allowed) throw new Error('Invalid transactional email recipient.');
    const config = readEmailRuntimeConfig();
    if (config.mode !== 'aliyun' || !config.aliyun) {
      throw new Error('Aliyun delivery is not enabled.');
    }
    try {
      return await sendAliyunDirectMail(config.aliyun, message);
    } catch (error) {
      const code = sanitizeProviderError(error);
      // Custom Error properties do not survive the cross-action boundary.
      throw new ConvexError({ code });
    }
  },
});

// Internal operator receipt: no delivery, provider requests, reservations or writes.
export const runtimeReceipt = internalAction({
  args: {},
  handler: async () => {
    let runtimeConfigurationValid = false;
    try {
      readEmailRuntimeConfig();
      runtimeConfigurationValid = true;
    } catch {
      // Never return configuration values or parser messages.
    }
    let sdkConstructorAvailable = false;
    try {
      const { createDirectMailClient } = await import('./aliyunDirectMail');
      const client = createDirectMailClient({
        accessKeyId: 'diagnostic-fixture-only',
        accessKeySecret: 'diagnostic-fixture-only',
        accountName: 'fixture@example.test',
        endpoint: 'dm.aliyuncs.com',
      });
      sdkConstructorAvailable = typeof client.singleSendMail === 'function';
    } catch {
      // Constructor availability only; no provider invocation or raw SDK errors.
    }
    return {
      marker: 'ttown-mail-node-receipt-v1' as const,
      requiredSettings: {
        ALIYUN_DM_ACCESS_KEY_ID: Boolean(process.env.ALIYUN_DM_ACCESS_KEY_ID?.trim()),
        ALIYUN_DM_ACCESS_KEY_SECRET: Boolean(process.env.ALIYUN_DM_ACCESS_KEY_SECRET?.trim()),
        ALIYUN_DM_ACCOUNT_NAME: Boolean(process.env.ALIYUN_DM_ACCOUNT_NAME?.trim()),
        ALIYUN_DM_ENDPOINT: Boolean(process.env.ALIYUN_DM_ENDPOINT?.trim()),
      },
      aliyunModeEnabled: process.env.TTOWN_EMAIL_MODE === 'aliyun',
      runtimeConfigurationValid,
      sdkConstructorAvailable,
    };
  },
});

export function validateAliyunActionMessage(args: {
  recipient: string;
  subject: string;
  htmlBody?: string;
  textBody?: string;
}): AliyunDirectMailMessage {
  const recipient = args.recipient.trim().toLowerCase();
  if (recipient !== args.recipient || !isSingleEmailAddress(recipient)) {
    throw new Error('Invalid transactional email recipient.');
  }

  const subject = args.subject.trim();
  if (!subject || subject !== args.subject || subject.length > 256 || /[\r\n]/.test(subject)) {
    throw new Error('Invalid transactional email subject.');
  }

  const hasHtml = typeof args.htmlBody === 'string';
  const hasText = typeof args.textBody === 'string';
  if (hasHtml === hasText) throw new Error('Exactly one transactional email body is required.');
  const body = hasHtml ? args.htmlBody! : args.textBody!;
  if (!body.trim() || body.length > 64 * 1024) {
    throw new Error('Invalid transactional email body.');
  }

  return {
    recipient,
    subject,
    ...(hasHtml ? { htmlBody: body } : { textBody: body }),
  };
}
