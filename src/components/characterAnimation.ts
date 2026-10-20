/** Dedicated idle tracks let walk cycles contain only gait frames. Old sheets stay compatible. */
export function selectCharacterAnimation({
  direction,
  moving,
  reducedMotion,
  poseFrame,
  animations,
  standingFrames,
}: {
  direction: string;
  moving: boolean;
  reducedMotion: boolean;
  poseFrame?: number;
  animations?: Record<string, string[]>;
  standingFrames?: Record<string, string>;
}) {
  const playing = poseFrame === undefined && moving && !reducedMotion;
  const idle = `${direction}_idle`;
  const track =
    poseFrame === undefined && !playing && animations?.[idle]?.length ? idle : direction;
  const frame =
    poseFrame !== undefined
      ? reducedMotion
        ? 0
        : poseFrame
      : track === idle
        ? 0
        : Math.max(
            0,
            animations?.[direction]?.indexOf(standingFrames?.[direction] ?? direction) ?? 0,
          );
  return { track, frame, playing };
}
