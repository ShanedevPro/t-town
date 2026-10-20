import { COMMUNITY_QR, localCommunityContact } from './communityQr';
test('both languages use one real QR and never extend its expiry', () => {
  const before = COMMUNITY_QR.expiresAt - 1;
  expect(localCommunityContact('en', before).wechat?.qrUrl).toBe(
    localCommunityContact('zh', before).wechat?.qrUrl,
  );
  expect(localCommunityContact('en', COMMUNITY_QR.expiresAt)).toEqual({
    email: 'support@example.invalid',
    wechat: undefined,
  });
  expect(localCommunityContact('zh', before)?.email).toBe('support@example.invalid');
});
