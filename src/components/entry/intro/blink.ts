// One centered, horizontal elliptical opening. Coordinates are normalized so
// the same shape works on landscape and portrait viewports.
export function eyeOpeningPath(closed: number): string {
  const amount = Math.min(1, Math.max(0, closed));
  const outer = 'M0 0H1000V1000H0Z';
  if (amount === 1) return outer;
  const rx = 800 - 330 * amount;
  const ry = 800 * (1 - amount);
  return `${outer}M${500 - rx} 500A${rx} ${ry} 0 1 0 ${500 + rx} 500A${rx} ${ry} 0 1 0 ${500 - rx} 500Z`;
}
