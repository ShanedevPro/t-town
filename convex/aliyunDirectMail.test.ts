import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import { resolveDmClientConstructor, sendAliyunDirectMail } from './aliyunDirectMail';

const source = readFileSync(new URL('./aliyunDirectMail.ts', import.meta.url), 'utf8');

describe('Aliyun DirectMail SingleSendMail adapter', () => {
  test('accepts direct and nested-default CommonJS client constructors', () => {
    class TestClient {}
    expect(resolveDmClientConstructor(TestClient as never)).toBe(TestClient);
    expect(resolveDmClientConstructor({ default: TestClient } as never)).toBe(TestClient);
    expect(() => resolveDmClientConstructor({} as never)).toThrow(
      'DirectMail SDK client constructor is unavailable.',
    );
  });

  const config = {
    accessKeyId: 'test-access-key-id',
    accessKeySecret: 'test-access-key-secret',
    accountName: 'noreply@example.com',
    endpoint: 'dm.aliyuncs.com',
  };

  test('uses SingleSendMail with one recipient and returns only EnvId', async () => {
    const singleSendMail = jest.fn(async (_request: unknown) => ({
      body: { envId: '6000000000000642' },
    }));
    await expect(
      sendAliyunDirectMail(
        config,
        {
          recipient: 'student@mails.tsinghua.edu.cn',
          subject: 'Verification code',
          htmlBody: '<p>424242</p>',
        },
        () => ({ singleSendMail }),
      ),
    ).resolves.toBe('6000000000000642');
    expect(singleSendMail).toHaveBeenCalledTimes(1);
    expect(singleSendMail.mock.calls[0][0]).toMatchObject({
      accountName: 'noreply@example.com',
      fromAlias: 'T-Town',
      addressType: 1,
      replyToAddress: false,
      toAddress: 'student@mails.tsinghua.edu.cn',
      subject: 'Verification code',
      htmlBody: '<p>424242</p>',
    });
  });

  test('fails closed when DirectMail omits or returns an unsafe EnvId', async () => {
    await expect(
      sendAliyunDirectMail(
        config,
        { recipient: 'a@pku.edu.cn', subject: 'Code', textBody: 'x' },
        () => ({
          singleSendMail: async () => ({ body: {} }),
        }),
      ),
    ).rejects.toMatchObject({ code: 'MISSING_ENV_ID' });
  });

  test('uses the official API SDK and never SMTP', () => {
    expect(source).toContain("from '@alicloud/dm20151123'");
    expect(source).toContain('singleSendMail(request)');
    expect(source.toLowerCase()).not.toContain('smtp');
    expect(source).not.toContain('console.');
  });
});
