import { useState } from 'react';
import { useGoldie } from './GoldieContext';
import { GoldiePortrait } from './GoldiePortrait';

/** Separate from tour progress: old graduates are never sent through onboarding again. */
export function PetFeatureNudge() {
  const guide = useGoldie()!;
  const key = `ttown.pet-introduction.v1:${import.meta.env.VITE_CONVEX_URL}:${guide.accountKey}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(key) === 'seen';
    } catch {
      return false;
    }
  });
  if (dismissed || !guide.accountKey) return null;
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(key, 'seen');
    } catch {
      /* Dismiss for this visit. */
    }
  };
  return (
    <aside
      className="goldie-pet-nudge"
      aria-label={guide.english ? 'A note from Goldie' : '小金的小提示'}
    >
      <GoldiePortrait />
      <div>
        <strong>{guide.english ? 'A companion is waiting!' : '一位新朋友在等你！'}</strong>
        <p>
          {guide.english
            ? 'Meet your pet, pack a bag, and discover Wudaokou together.'
            : '认识宠物，收拾行囊，一起发现五道口的小故事。'}
        </p>
        <button
          type="button"
          onClick={() => {
            dismiss();
            guide.navigate('pet');
          }}
        >
          {guide.english ? 'Meet my pet' : '认识我的宠物'}
        </button>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={guide.english ? 'Dismiss pet introduction' : '关闭宠物提示'}
      >
        ×
      </button>
    </aside>
  );
}
