// Approved artwork catalog. This is not a public campaign fallback or an automatic seed.
// Historical catalog keys remain for save compatibility; all contents are fictional.
export const PARTNER_POSTERS = {
  "alibaba-cloud": {
    "name": "示例项目 1",
    "nameEn": "Example project 1",
    "headline": "虚构示例",
    "introduction": "替换为自己的社区项目。",
    "introductionEn": "Replace with your own community project.",
    "website": "https://example.invalid/project-1"
  },
  "tsinghua-xlab": {
    "name": "示例项目 2",
    "nameEn": "Example project 2",
    "headline": "虚构示例",
    "introduction": "替换为自己的社区项目。",
    "introductionEn": "Replace with your own community project.",
    "website": "https://example.invalid/project-2"
  },
  "wjark": {
    "name": "示例项目 3",
    "nameEn": "Example project 3",
    "headline": "虚构示例",
    "introduction": "替换为自己的社区项目。",
    "introductionEn": "Replace with your own community project.",
    "website": "https://example.invalid/project-3"
  },
  "ai-lanjinghui": {
    "name": "示例项目 4",
    "nameEn": "Example project 4",
    "headline": "虚构示例",
    "introduction": "替换为自己的社区项目。",
    "introductionEn": "Replace with your own community project.",
    "website": "https://example.invalid/project-4"
  },
  "atox": {
    "name": "示例项目 5",
    "nameEn": "Example project 5",
    "headline": "虚构示例",
    "introduction": "替换为自己的社区项目。",
    "introductionEn": "Replace with your own community project.",
    "website": "https://example.invalid/project-5"
  }
} as const;
export type PartnerPosterKey = keyof typeof PARTNER_POSTERS;
export function partnerPosterContent(key?: string) {
  return key && Object.prototype.hasOwnProperty.call(PARTNER_POSTERS, key)
    ? PARTNER_POSTERS[key as PartnerPosterKey]
    : undefined;
}
export const NEW_PARTNER_ORDER: readonly PartnerPosterKey[] = ['ai-lanjinghui', 'atox'];
export function partnerPosterUrl(key?: string): string | undefined {
  return key && Object.prototype.hasOwnProperty.call(PARTNER_POSTERS, key)
    ? '/ai-town/assets/examples/partner.svg'
    : undefined;
}

/** Owner review: Watcha is not a partner. Keep historical records out of public displays. */
export function isExcludedPartner(campaign: {
  seedKey?: string;
  builtinLogo?: string;
  posterKey?: string;
  sponsorName?: string;
  sponsorNameEn?: string;
  ctaUrl?: string;
}) {
  return (
    [campaign.seedKey, campaign.builtinLogo, campaign.posterKey].includes('watcha') ||
    campaign.sponsorName?.trim() === '观猹' ||
    campaign.sponsorNameEn?.trim().toLowerCase() === 'watcha' ||
    /^https:\/\/(?:www\.)?watcha\.cn(?:[/?#]|$)/i.test(campaign.ctaUrl ?? '')
  );
}
