export type PublicCampusId = 'thu_town';
export type CampusCatalogId = PublicCampusId | 'pku_town';

export type PublicVisitorPanelId = 'npcs' | 'governance' | 'example_outcome' | 'metrics';

export type PublicVisitorIntent = {
  campusId: PublicCampusId;
  next: 'beta_application';
};

export type PublicVisitorNpc = {
  id: string;
  name: string;
  role: string;
  characterKey: string;
  bio: string;
  position: Readonly<{ x: number; y: number }>;
};

export type PublicVisitorCatalog = {
  campusId: CampusCatalogId;
  displayName: string;
  shortName: string;
  themeColor: string;
  dataNotice: string;
  npcs: readonly PublicVisitorNpc[];
  governanceFlow: readonly {
    id: string;
    title: string;
    description: string;
  }[];
  example: {
    isExample: true;
    issueId: string;
    issueTitle: string;
    issueSummary: string;
    councilResult: string;
    councilReason: string;
    disclaimer: string;
  };
  metrics: readonly {
    id: string;
    label: string;
    summary: string;
  }[];
};
