import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { jest } from '@jest/globals';
import { Webhook } from 'svix';
import {
  clerkDeletedUserId,
  clerkUserFingerprint,
  logEmailQuotaRejection,
  readBoundedWebhookBody,
  recipientFingerprint,
  sourceFingerprint,
  verifyClerkWebhookEvent,
  verifiedWebhookTimestampMs,
} from './clerkWebhook';
import { parseClerkEmailCreatedEvent } from './clerkEmail';

describe('Clerk account deletion webhook', () => {
  test('accepts only the user.deleted event shape', () => {
    expect(clerkDeletedUserId({ type: 'user.deleted', data: { id: 'user_abc123' } })).toBe(
      'user_abc123',
    );
    expect(clerkDeletedUserId({ type: 'user.updated', data: { id: 'user_abc123' } })).toBeNull();
    expect(clerkDeletedUserId({ type: 'user.deleted', data: { id: 123 } })).toBeNull();
  });

  test('verifies the Svix signature before accepting Clerk data', () => {
    const secret = `whsec_${Buffer.from('ttown-clerk-webhook-test-secret-32').toString('base64')}`;
    const webhook = new Webhook(secret);
    const timestamp = new Date();
    const body = JSON.stringify({ type: 'user.deleted', data: { id: 'user_abc123' } });
    const headers = {
      'svix-id': 'msg_test123',
      'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
      'svix-signature': webhook.sign('msg_test123', timestamp, body),
    };
    expect(verifyClerkWebhookEvent(body, headers, secret)).toEqual({
      type: 'user.deleted',
      data: { id: 'user_abc123' },
    });
    expect(() =>
      verifyClerkWebhookEvent(body, { ...headers, 'svix-signature': 'v1,invalid' }, secret),
    ).toThrow();
  });

  test('binds quota windows to the verified event timestamp across UTC midnight', () => {
    expect(verifiedWebhookTimestampMs('1787875199')).toBe(1_787_875_199_000);
    expect(() => verifiedWebhookTimestampMs('1787875199junk')).toThrow(
      'Invalid verified webhook timestamp.',
    );
  });

  test('parses an official email.created payload only after Svix verification', () => {
    const secret = `whsec_${Buffer.from('ttown-clerk-email-test-secret-32').toString('base64')}`;
    const webhook = new Webhook(secret);
    const timestamp = new Date();
    const payload = {
      type: 'email.created',
      object: 'event',
      event_attributes: {
        http_request: { client_ip: '203.0.113.20', user_agent: 'Clerk webhook test' },
      },
      data: {
        id: 'ema_test456',
        object: 'email',
        slug: 'verification_code',
        from_email_name: 'T-Town',
        to_email_address: 'student@mails.tsinghua.edu.cn',
        email_address_id: 'idn_test456',
        subject: 'Verify your email',
        body: '<p>Code 424242</p>',
        delivered_by_clerk: true,
      },
    };
    const body = JSON.stringify(payload);
    const headers = {
      'svix-id': 'msg_email_test456',
      'svix-timestamp': String(Math.floor(timestamp.getTime() / 1000)),
      'svix-signature': webhook.sign('msg_email_test456', timestamp, body),
    };
    const verified = verifyClerkWebhookEvent(body, headers, secret);
    expect(parseClerkEmailCreatedEvent(verified)).toMatchObject({
      messageId: 'ema_test456',
      templateId: 'verification_code',
      recipient: 'student@mails.tsinghua.edu.cn',
      sourceIp: '203.0.113.20',
    });
  });

  test('uses a non-reversible recipient HMAC and never returns the address', async () => {
    const digest = await recipientFingerprint(
      'Student@Mails.Tsinghua.Edu.Cn',
      'whsec_test-secret',
    );
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain('student');
    expect(digest).toBe(
      createHmac('sha256', 'whsec_test-secret')
        .update('ttown-email-recipient-v1\0student@mails.tsinghua.edu.cn')
        .digest('hex'),
    );
    await expect(
      recipientFingerprint('student@mails.tsinghua.edu.cn', 'whsec_test-secret'),
    ).resolves.toBe(digest);
    await expect(
      recipientFingerprint('student+quota-bypass@mails.tsinghua.edu.cn', 'whsec_test-secret'),
    ).resolves.toBe(digest);
  });

  test('derives a non-reversible source quota key from signed Clerk client_ip', async () => {
    const digest = await sourceFingerprint('2001:DB8::10', 'whsec_test-secret');
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain('2001:db8::10');
    expect(digest).toBe(
      createHmac('sha256', 'whsec_test-secret')
        .update('ttown-email-source-v1\x002001:db8::10')
        .digest('hex'),
    );
  });

  test('observes quota rejection with fixed codes and no sensitive context', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      logEmailQuotaRejection('recipient_source_template_daily_limit');
      expect(warn).toHaveBeenCalledWith(
        '[T-Town:clerk-email] email_quota_recipient_source_template_daily_limit',
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain('203.0.113.20');
      expect(JSON.stringify(warn.mock.calls)).not.toContain('student@stu.pku.edu.cn');
      expect(JSON.stringify(warn.mock.calls)).not.toContain('424242');
    } finally {
      warn.mockRestore();
    }
  });

  test('observes waitlist cap and cooldown rejections with fixed generic codes', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      logEmailQuotaRejection('waitlist_cap');
      logEmailQuotaRejection('recipient_template_cooldown');
      expect(warn).toHaveBeenNthCalledWith(
        1,
        '[T-Town:clerk-email] email_quota_waitlist_cap',
      );
      expect(warn).toHaveBeenNthCalledWith(
        2,
        '[T-Town:clerk-email] email_quota_recipient_template_cooldown',
      );
      const logged = JSON.stringify(warn.mock.calls);
      expect(logged).not.toContain('@');
      expect(logged).not.toContain('424242');
      expect(logged).not.toContain('203.0.113');
    } finally {
      warn.mockRestore();
    }
  });

  test('uses a non-reversible Clerk user HMAC for deletion replay protection', async () => {
    const digest = await clerkUserFingerprint('user_abc123', 'whsec_test-secret');
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
    expect(digest).not.toContain('user_abc123');
    expect(digest).toBe(
      createHmac('sha256', 'whsec_test-secret')
        .update('ttown-clerk-user-deletion-v1\0user_abc123')
        .digest('hex'),
    );
    await expect(clerkUserFingerprint('user_abc123', 'whsec_test-secret')).resolves.toBe(digest);
    await expect(clerkUserFingerprint(' user_abc123 ', 'whsec_test-secret')).resolves.toBe(digest);
  });

  test('reads a webhook stream only up to the byte limit without request.text()', async () => {
    const request = new Request('https://example.test/clerk-webhook', {
      method: 'POST',
      body: '清华',
    });
    await expect(readBoundedWebhookBody(request, 6)).resolves.toBe('清华');

    const source = readFileSync(new URL('./clerkWebhook.ts', import.meta.url), 'utf8');
    expect(source).not.toContain('request.text()');
  });

  test('rejects a streamed body that exceeds the byte limit without Content-Length', async () => {
    const request = new Request('https://example.test/clerk-webhook', {
      method: 'POST',
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('1234'));
          controller.enqueue(new TextEncoder().encode('5678'));
          controller.close();
        },
      }),
      // Node requires duplex for a streaming request body.
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    await expect(readBoundedWebhookBody(request, 7)).rejects.toThrow('Invalid webhook body.');
  });

  test('cancels a slow webhook body at the pre-verification read deadline', async () => {
    let canceled = false;
    const request = new Request('https://example.test/clerk-webhook', {
      method: 'POST',
      body: new ReadableStream({
        pull() {
          return new Promise(() => undefined);
        },
        cancel() {
          canceled = true;
        },
      }),
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });

    await expect(readBoundedWebhookBody(request, 64, 10)).rejects.toThrow(
      'Invalid webhook body.',
    );
    expect(canceled).toBe(true);
  });

  test.each(['-1', '+1', '1.5', 'not-a-number'])(
    'rejects malformed Content-Length %s before reading the body',
    async (contentLength) => {
      const request = new Request('https://example.test/clerk-webhook', {
        method: 'POST',
        headers: { 'content-length': contentLength },
        body: 'x',
      });
      await expect(readBoundedWebhookBody(request, 8)).rejects.toThrow('Invalid Content-Length.');
    },
  );
});
