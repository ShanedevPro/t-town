const THU_TOWN = 'THU-Town';
const PKU_TOWN = 'PKU-Town';
const BJFU_TOWN = 'BJFU-Town';
const USTB_TOWN = 'USTB-Town';
const BEIHANG_TOWN = 'Beihang-Town';
const CAU_TOWN = 'CAU-Town';
const BLCU_TOWN = 'BLCU-Town';
const RUC_TOWN = 'RUC-Town';
const BUPT_TOWN = 'BUPT-Town';
const CUGB_TOWN = 'CUGB-Town';
const HARVARD_TOWN = 'Harvard-Town';
const STANFORD_TOWN = 'Stanford-Town';
const MIT_TOWN = 'MIT-Town';
const OXFORD_TOWN = 'Oxford-Town';
const CAMBRIDGE_TOWN = 'Cambridge-Town';
const BNU_TOWN = 'BNU-Town';
const BIT_TOWN = 'BIT-Town';
const BJTU_TOWN = 'BJTU-Town';
const UIBE_TOWN = 'UIBE-Town';
const CUFE_TOWN = 'CUFE-Town';

const configuredBaseUrl = import.meta.env?.BASE_URL ?? '/ai-town/';
const entryAssetBaseUrl = configuredBaseUrl.endsWith('/')
  ? configuredBaseUrl
  : `${configuredBaseUrl}/`;

export const entryAssetPath = (filename: string) => `${entryAssetBaseUrl}assets/entry/${filename}`;

export type EntryPreviewGroupId = 'live' | 'beijing' | 'global';

export const ENTRY_PREVIEW_GROUPS: ReadonlyArray<{
  id: EntryPreviewGroupId;
  labelKey: string;
}> = [
  { id: 'live', labelKey: 'entry.previewGroupLive' },
  { id: 'beijing', labelKey: 'entry.previewGroupBeijing' },
  { id: 'global', labelKey: 'entry.previewGroupGlobal' },
];

export type EntryPreviewId =
  | 'ttown'
  | 'thu-town'
  | 'pku-town'
  | 'bjfu-town'
  | 'ustb-town'
  | 'beihang-town'
  | 'cau-town'
  | 'blcu-town'
  | 'ruc-town'
  | 'bupt-town'
  | 'cugb-town'
  | 'harvard-town'
  | 'stanford-town'
  | 'mit-town'
  | 'oxford-town'
  | 'cambridge-town'
  | 'bnu-town'
  | 'bit-town'
  | 'bjtu-town'
  | 'uibe-town'
  | 'cufe-town';

export type EntryPreviewStatus = 'public' | 'verified' | 'locked' | 'coming-soon';

export const DEFAULT_ENTRY_PREVIEW_ID = 'thu-town' satisfies EntryPreviewId;

// Landing scenery is independent of the campus resolved during registration.
export const FIRST_BATCH_ENTRY_PREVIEW_IDS = [
  'thu-town',
  'pku-town',
  'blcu-town',
  'bjfu-town',
  'beihang-town',
  'ustb-town',
] as const satisfies readonly EntryPreviewId[];

export const ENTRY_PREVIEWS: ReadonlyArray<{
  id: EntryPreviewId;
  label: string;
  imagePath: string;
  bodyKey: string;
  status: EntryPreviewStatus;
  group: EntryPreviewGroupId;
}> = [
  {
    id: 'ttown',
    label: 'T-Town',
    imagePath: entryAssetPath('ttown-pixel.webp'),
    bodyKey: 'entry.previewTtownBody',
    status: 'public',
    group: 'live',
  },
  {
    id: 'thu-town',
    label: THU_TOWN,
    imagePath: entryAssetPath('thu-town-pixel.webp'),
    bodyKey: 'entry.previewThuBody',
    status: 'verified',
    group: 'live',
  },
  {
    id: 'pku-town',
    label: PKU_TOWN,
    imagePath: entryAssetPath('pku-town-pixel.webp'),
    bodyKey: 'entry.previewPkuBody',
    status: 'coming-soon',
    group: 'live',
  },
  {
    id: 'bjfu-town',
    label: BJFU_TOWN,
    imagePath: entryAssetPath('bjfu-town-pixel.webp'),
    bodyKey: 'entry.previewBjfuBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'ustb-town',
    label: USTB_TOWN,
    imagePath: entryAssetPath('ustb-town-pixel.webp'),
    bodyKey: 'entry.previewUstbBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'beihang-town',
    label: BEIHANG_TOWN,
    imagePath: entryAssetPath('beihang-town-pixel.webp'),
    bodyKey: 'entry.previewBeihangBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'cau-town',
    label: CAU_TOWN,
    imagePath: entryAssetPath('cau-town-pixel.webp'),
    bodyKey: 'entry.previewCauBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'blcu-town',
    label: BLCU_TOWN,
    imagePath: entryAssetPath('blcu-town-pixel.webp'),
    bodyKey: 'entry.previewBlcuBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'ruc-town',
    label: RUC_TOWN,
    imagePath: entryAssetPath('ruc-town-pixel.webp'),
    bodyKey: 'entry.previewRucBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'bupt-town',
    label: BUPT_TOWN,
    imagePath: entryAssetPath('bupt-town-pixel.webp'),
    bodyKey: 'entry.previewBuptBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'cugb-town',
    label: CUGB_TOWN,
    imagePath: entryAssetPath('cugb-town-pixel.webp'),
    bodyKey: 'entry.previewCugbBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'harvard-town',
    label: HARVARD_TOWN,
    imagePath: entryAssetPath('harvard-town-pixel.webp'),
    bodyKey: 'entry.previewHarvardBody',
    status: 'coming-soon',
    group: 'global',
  },
  {
    id: 'stanford-town',
    label: STANFORD_TOWN,
    imagePath: entryAssetPath('stanford-town-pixel.webp'),
    bodyKey: 'entry.previewStanfordBody',
    status: 'coming-soon',
    group: 'global',
  },
  {
    id: 'mit-town',
    label: MIT_TOWN,
    imagePath: entryAssetPath('mit-town-pixel.webp'),
    bodyKey: 'entry.previewMitBody',
    status: 'coming-soon',
    group: 'global',
  },
  {
    id: 'oxford-town',
    label: OXFORD_TOWN,
    imagePath: entryAssetPath('oxford-town-pixel.webp'),
    bodyKey: 'entry.previewOxfordBody',
    status: 'coming-soon',
    group: 'global',
  },
  {
    id: 'cambridge-town',
    label: CAMBRIDGE_TOWN,
    imagePath: entryAssetPath('cambridge-town-pixel.webp'),
    bodyKey: 'entry.previewCambridgeBody',
    status: 'coming-soon',
    group: 'global',
  },
  {
    id: 'bnu-town',
    label: BNU_TOWN,
    imagePath: entryAssetPath('bnu-town-pixel.webp'),
    bodyKey: 'entry.previewBnuBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'bit-town',
    label: BIT_TOWN,
    imagePath: entryAssetPath('bit-town-pixel.webp'),
    bodyKey: 'entry.previewBitBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'bjtu-town',
    label: BJTU_TOWN,
    imagePath: entryAssetPath('bjtu-town-pixel.webp'),
    bodyKey: 'entry.previewBjtuBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'uibe-town',
    label: UIBE_TOWN,
    imagePath: entryAssetPath('uibe-town-pixel.webp'),
    bodyKey: 'entry.previewUibeBody',
    status: 'coming-soon',
    group: 'beijing',
  },
  {
    id: 'cufe-town',
    label: CUFE_TOWN,
    imagePath: entryAssetPath('cufe-town-pixel.webp'),
    bodyKey: 'entry.previewCufeBody',
    status: 'coming-soon',
    group: 'beijing',
  },
] as const;

export const VISIBLE_ENTRY_PREVIEWS = ENTRY_PREVIEWS.filter((preview) => preview.id !== 'ttown');
