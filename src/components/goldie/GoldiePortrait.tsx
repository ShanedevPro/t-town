export type GoldiePose = 'neutral' | 'pointing' | 'happy' | 'thinking';
export function GoldiePortrait({
  pose = 'neutral',
  className = '',
}: {
  pose?: GoldiePose;
  className?: string;
}) {
  return (
    <img
      className={`goldie-portrait ${className}`}
      src={`${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/goldie/v2/${pose === 'happy' ? 'portrait-happy.png' : 'portrait.png'}`}
      data-pose={pose}
      width={64}
      height={64}
      alt=""
      draggable={false}
    />
  );
}
