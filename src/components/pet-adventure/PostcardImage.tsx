import { useState, type ReactNode } from 'react';
import {
  postcardAsset,
  postcardAlt,
  type SavedPostcard,
} from '../../../data/petAdventure/postcards';

export function PostcardImage({
  postcard,
  language,
  thumbnail = false,
  fallback,
}: {
  postcard?: SavedPostcard;
  language: 'en' | 'zh';
  thumbnail?: boolean;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  const asset = postcardAsset(postcard);
  if (!asset || !postcard || failed) return <>{fallback}</>;
  return (
    <img
      className={thumbnail ? 'pet-postcard-thumbnail' : 'pet-homecoming-photo'}
      data-postcard-id={asset.id}
      src={`${asset.base}-${thumbnail ? 256 : 512}.webp`}
      srcSet={thumbnail ? undefined : `${asset.base}-512.webp 512w, ${asset.base}-1024.webp 1024w`}
      sizes={
        thumbnail
          ? undefined
          : '(max-width: 600px) calc(100vw - 64px), (max-width: 900px) 360px, 440px'
      }
      alt={postcardAlt(postcard, language)}
      width={thumbnail ? 256 : 1024}
      height={thumbnail ? 256 : 1024}
      loading={thumbnail ? 'lazy' : 'eager'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
