/** Neutral public sample. Configure your own contact artwork when self-hosting. */
export const COMMUNITY_QR = {
  path: '/ai-town/assets/examples/project.svg',
  // No operator QR is distributed.
  expiresAt: 0,
  // Preserves the optional contact-artwork shape for self-hosted configurations.
  preview: { sourceWidth: 1031, sourceHeight: 1440, x: 128, y: 448, size: 776 },
};
export function localCommunityContact(locale: 'zh' | 'en', now: number) {
  return {
    email: 'support@example.invalid',
    wechat: now < COMMUNITY_QR.expiresAt ? {
      title: locale === 'en' ? 'T-Town community' : 'T-Town 交流群',
      qrUrl: COMMUNITY_QR.path,
      expiresAt: COMMUNITY_QR.expiresAt,
    } : undefined,
  };
}
