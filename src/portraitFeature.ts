export function resolveTtownPortraitsV1(value: string | undefined) {
  if (value === undefined || value === 'true') return true;
  return false;
}

export const ttownPortraitsV1Enabled = resolveTtownPortraitsV1(
  import.meta.env?.VITE_TTOWN_PORTRAITS_V1,
);
