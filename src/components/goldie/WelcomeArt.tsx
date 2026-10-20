import { useEffect, useRef, useState } from 'react';
import { petHeroPath } from '../../../data/petAdventure/catalog';
import { GoldiePortrait } from './GoldiePortrait';
import './welcome.css';

/** Artwork is decorative; failed images never remove instructions or controls. */
export function WelcomeArt({ species }: { species?: string }) {
  const [failed, setFailed] = useState(false);
  const [petFailed, setPetFailed] = useState(false);
  const base = `${import.meta.env.BASE_URL.replace(/\/?$/, '/')}assets/goldie/welcome/v1/`;
  return (
    <div className={`gq-welcome-art ${species ? 'gq-welcome-art--pet' : ''}`} aria-hidden="true">
      {!failed ? (
        <img
          className="gq-welcome-setting"
          src={`${base}${species ? 'companion-setting' : 'goldie-journal'}.png`}
          alt=""
          onError={() => setFailed(true)}
        />
      ) : !species ? (
        <GoldiePortrait pose="happy" />
      ) : null}
      {species &&
        (!petFailed ? (
          <img
            className="gq-welcome-pet"
            src={petHeroPath(species)}
            alt=""
            onError={() => setPetFailed(true)}
          />
        ) : (
          <GoldiePortrait pose="happy" />
        ))}
    </div>
  );
}
export function CompanionWelcome({
  name,
  species,
  english,
  busy,
  error,
  onContinue,
}: {
  name: string;
  species: string;
  english: boolean;
  busy: boolean;
  error: string;
  onContinue: () => void;
}) {
  const continueRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!busy) continueRef.current?.focus({ preventScroll: true });
  }, [busy]);
  return (
    <section className="gq-welcome" data-testid="companion-welcome" aria-busy={busy}>
      <WelcomeArt species={species} />
      <div className="gq-welcome-copy">
        <span className="gq-welcome-eyebrow">
          {english ? 'Your first discovery' : '第一份相遇'}
        </span>
        <h2>{english ? `${name} is your new companion!` : `「${name}」成为你的伙伴啦！`}</h2>
        <p>
          {english
            ? 'Your companion can walk around campus with you, or travel on its own and bring back stories.'
            : '它会陪你在校园散步，也可以独自旅行，带回见闻。'}
        </p>
        <p>
          {english
            ? 'You can always find your companion using “Pets” at the bottom of the screen.'
            : '想找它时，点底部的「宠物」。'}
        </p>
        <p>
          {english
            ? 'Goldie is waiting on campus. Bring your new friend and say hello!'
            : '小金正在校园里等你，带上新伙伴去打个招呼吧。'}
        </p>
        {error && (
          <p role="alert" className="gq-error">
            {error}
          </p>
        )}
        <button ref={continueRef} className="gq-primary" disabled={busy} onClick={onContinue}>
          {busy
            ? english
              ? 'Saving…'
              : '正在保存…'
            : english
              ? 'Meet Goldie together'
              : '带它认识小金'}
        </button>
      </div>
    </section>
  );
}
