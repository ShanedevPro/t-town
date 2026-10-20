import { useEffect, useRef, useState } from 'react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import type { PetSpecies, PetVenueId } from '../../../data/petAdventure/game';
import { PET_ITEM_BY_ID, petHeroPath, petItemAssetPath } from '../../../data/petAdventure/catalog';
import { WUDAOKOU_MAP } from '../../../data/petAdventure/wudaokouMap';
import { petVenueLabel } from '../../../data/petAdventure/simulation';
import { petActionSummary, petMomentTitle } from '../../../data/petAdventure/copy';

type Home = Extract<FunctionReturnType<typeof api.petAdventure.getHome>, { enabled: true }>;
export function PetArtIcon({ name }: { name: string }) {
  return (
    <img
      className={`pet-art-icon pet-art-icon--${name}`}
      src={`/ai-town/assets/pet-adventure/ui/${name}.png`}
      alt=""
      aria-hidden="true"
    />
  );
}

export function PetHomeScene({
  pet,
  away,
  nearMetro,
  language,
  onPrimary,
  onChat,
  onSettings,
  onSupplies,
}: {
  pet: NonNullable<Home['pet']>;
  away: boolean;
  nearMetro: boolean;
  language: 'en' | 'zh';
  copy: unknown;
  onPrimary: () => void;
  onChat: () => void;
  onSettings: () => void;
  onSupplies: () => void;
}) {
  const zh = language === 'zh';
  const [levelOpen, setLevelOpen] = useState(false);
  return (
    <section
      className={`pet-home-scene${Array.from(pet.name).length > 10 ? ' pet-home-scene--long-name' : ''}`}
    >
      <div className="pet-home-portrait">
        <PetArtIcon name="sun" />
        <img className="pet-home-ground" src="/ai-town/assets/pet-adventure/ui/ground.png" alt="" />
        <img className="pet-home-hero" src={petHeroPath(pet.species)} alt={pet.name} />
        <span className="pet-location-badge">
          <span aria-hidden="true" />
          {away ? (zh ? '旅行中' : 'Away') : zh ? '在家' : 'At home'}
        </span>
      </div>
      <div className="pet-home-vitals">
        <header className="pet-name-row">
          <h2 title={pet.name}>{pet.name}</h2>
          <button
            type="button"
            className="pet-square-button"
            onClick={onSettings}
            aria-label={zh ? '编辑名字与性格' : 'Edit name and personality'}
          >
            <PetArtIcon name="edit" />
          </button>
          <button
            className="pet-level-badge"
            type="button"
            aria-expanded={levelOpen}
            onClick={() => setLevelOpen(!levelOpen)}
          >
            Lv. {pet.level}
          </button>
        </header>
        {levelOpen && (
          <p className="pet-level-explanation" role="status">
            {pet.level >= 10
              ? zh
                ? '已达到最高等级。'
                : 'Maximum level reached.'
              : zh
                ? `旅行成长 ${pet.growthPoints % 10}/10，下一级还需 ${10 - (pet.growthPoints % 10)} 点。`
                : `Travel growth ${pet.growthPoints % 10}/10 · ${10 - (pet.growthPoints % 10)} points to the next level.`}
          </p>
        )}
        {(['energy', 'mood'] as const).map((stat) => (
          <div className="pet-reference-meter" key={stat}>
            <PetArtIcon name={stat} />
            <div>
              <label htmlFor={`pet-${stat}`}>
                {stat === 'energy' ? (zh ? '精力' : 'Energy') : zh ? '心情' : 'Mood'}
                <b>{Math.round(pet[stat])}</b>
              </label>
              <div
                id={`pet-${stat}`}
                role="meter"
                aria-label={stat === 'energy' ? (zh ? '精力' : 'Energy') : zh ? '心情' : 'Mood'}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pet[stat]}
                className={`pet-native-meter pet-native-meter--${stat}`}
              >
                <span style={{ width: `${Math.max(0, Math.min(100, pet[stat]))}%` }} />
              </div>
            </div>
          </div>
        ))}
        <dl className="pet-reference-abilities">
          {(['knowledge', 'charm', 'creativity'] as const).map((stat, index) => (
            <div key={stat}>
              <dt>
                <PetArtIcon name={stat} />
                {(zh ? ['知识', '魅力', '创意'] : ['Knowledge', 'Charm', 'Creativity'])[index]}
              </dt>
              <dd>{pet[stat]}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="pet-home-actions">
        <button type="button" className="pet-button" onClick={onPrimary}>
          <PetArtIcon name="train" />
          {away
            ? zh
              ? '看看旅程'
              : 'Watch the trip'
            : nearMetro
              ? zh
                ? '准备出发'
                : 'Prepare trip'
              : zh
                ? '走到地铁站'
                : 'Walk to metro'}
        </button>
        <button type="button" className="pet-button pet-button--secondary" onClick={onChat}>
          {zh ? '聊天' : 'Chat'}
        </button>
        {!away && pet.energy < 20 && (
          <p className="pet-low-energy">
            {zh ? '出发需要 20 精力。' : 'Trips need 20 energy.'}{' '}
            <button type="button" className="pet-back-link" onClick={onSupplies}>
              {zh ? '使用补给' : 'Use a supply'}
            </button>
          </p>
        )}
      </div>
    </section>
  );
}

/** Crop the shipped map around a recorded venue; never synthesize an event illustration. */
export function MomentScene({ venue, species }: { venue: PetVenueId; species: PetSpecies }) {
  const holder = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 700, height: 260 });
  useEffect(() => {
    if (!holder.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    );
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, []);
  const point = WUDAOKOU_MAP.venueAnchors[venue];
  const scale = Math.max(size.width / 560, size.height / 330);
  const width = 1536 * scale,
    height = 1024 * scale;
  const x = Math.min(width - size.width, Math.max(0, point.x * 32 * scale - size.width * 0.38));
  const y = Math.min(height - size.height, Math.max(0, point.y * 32 * scale - size.height * 0.78));
  return (
    <div className="pet-moment-scene" ref={holder}>
      <div style={{ position: 'absolute', width, height, left: -x, top: -y }}>
        <img className="pet-moment-map" src={WUDAOKOU_MAP.image} alt="" />
        <div
          className="pet-moment-pet"
          style={{ left: point.x * 32 * scale, top: point.y * 32 * scale, width: 88 * scale }}
        >
          <img className="pet-foot-ring" src="/ai-town/assets/pet-adventure/ui/ring.png" alt="" />
          <img
            className="pet-moment-sprite"
            src={`/ai-town/assets/pet-adventure/pets/${species}/idle/front/0.png`}
            alt=""
          />
        </div>
      </div>
    </div>
  );
}

export function MomentJournal({
  report,
  species,
  petName,
  language,
  onBack,
  onPrepare,
  onAsk,
  onItems,
}: {
  report: FunctionReturnType<typeof api.petAdventure.getReport> | undefined;
  species: PetSpecies;
  petName: string;
  language: 'en' | 'zh';
  onBack: () => void;
  onPrepare: () => void;
  onAsk: (eventId?: Id<'petTripEvents'>) => void;
  onItems: (id?: string) => void;
}) {
  const zh = language === 'zh';
  const [index, setIndex] = useState(0);
  const startTouch = useRef<number>();
  if (!report)
    return (
      <p className="pet-loading" role="status">
        {zh ? '正在读取旅程…' : 'Opening your memories…'}
      </p>
    );
  const event = report.events[Math.min(index, report.events.length - 1)];
  const date = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Shanghai',
  }).format(report.trip.startedAt);
  const previous = () => setIndex((value) => Math.max(0, value - 1));
  const next = () => setIndex((value) => Math.min(report.events.length - 1, value + 1));
  const counts = new Map<string, number>();
  report.trip.lootGrantedItemIds.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
  return (
    <section className="pet-moments-journal">
      <header className="pet-moments-heading">
        <h2>
          {zh ? '五道口' : 'Wudaokou'} · {date}
        </h2>
        <span className="pet-location-badge">
          <span aria-hidden="true" />
          {zh ? `${petName} 已归来` : `${petName} is home`}
        </span>
      </header>
      {event ? (
        <>
          <div
            className="pet-moments-carousel"
            aria-roledescription={zh ? '轮播' : 'carousel'}
            aria-label={zh ? '旅途时刻' : 'Trip moments'}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') {
                e.preventDefault();
                previous();
              }
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                next();
              }
            }}
            onTouchStart={(e) => {
              startTouch.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              if (startTouch.current !== undefined) {
                const dx = e.changedTouches[0].clientX - startTouch.current;
                if (dx > 45) previous();
                if (dx < -45) next();
              }
              startTouch.current = undefined;
            }}
          >
            <MomentScene venue={event.venue} species={species} />
            <button
              className="pet-carousel-arrow pet-carousel-arrow--previous"
              type="button"
              disabled={index === 0}
              aria-label={zh ? '上一刻' : 'Previous moment'}
              onClick={previous}
            >
              ‹
            </button>
            <button
              className="pet-carousel-arrow pet-carousel-arrow--next"
              type="button"
              disabled={index >= report.events.length - 1}
              aria-label={zh ? '下一刻' : 'Next moment'}
              onClick={next}
            >
              ›
            </button>
            <span className="pet-moment-count" aria-live="polite">
              {index + 1} / {report.events.length}
            </span>
          </div>
          <div className="pet-moment-caption">
            <div>
              <small>
                {petVenueLabel(event.venue, language)} ·{' '}
                {new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', {
                  hour: '2-digit',
                  minute: '2-digit',
                  timeZone: 'Asia/Shanghai',
                }).format(event.occurredAt)}
              </small>
              <h3>{petMomentTitle(event.actionId, event.venue, language)}</h3>
              <p>
                {(zh ? event.descriptionZh : event.description) ||
                  petActionSummary(event.actionId, language)}
              </p>
            </div>
            <button className="pet-button" type="button" onClick={() => onAsk(event._id)}>
              <PetArtIcon name="chat" />
              {zh ? '聊聊今晚' : 'Talk about tonight'}
            </button>
          </div>
        </>
      ) : (
        <div className="pet-empty">
          <p>{zh ? '这次没有记录到时刻。' : 'No moments were recorded on this trip.'}</p>
          <button className="pet-button" onClick={() => onAsk()}>
            {zh ? '聊聊旅程' : 'Talk about this trip'}
          </button>
        </div>
      )}
      <div className="pet-moment-finds">
        <h3>{zh ? '发现' : 'Finds'}</h3>
        {[...counts].map(([id, count]) => (
          <button type="button" key={id} onClick={() => onItems(id)}>
            <img src={petItemAssetPath(id, 64)} alt="" />
            <span>
              {zh ? PET_ITEM_BY_ID.get(id)?.nameZh : PET_ITEM_BY_ID.get(id)?.nameEn}
              <small>×{count}</small>
            </span>
          </button>
        ))}
        {!counts.size && <span>{zh ? '这次没有带回道具。' : 'No finds this time.'}</span>}
        <div className="pet-moment-growth">
          {(['knowledge', 'charm', 'creativity'] as const)
            .filter((stat) => report.trip.growth?.[stat])
            .map((stat) => (
              <span key={stat}>
                <PetArtIcon name={stat} />
                {zh
                  ? { knowledge: '知识', charm: '魅力', creativity: '创造力' }[stat]
                  : { knowledge: 'Knowledge', charm: 'Charm', creativity: 'Creativity' }[stat]}{' '}
                +{report.trip.growth![stat]}
              </span>
            ))}
        </div>
      </div>
      {report.encounters.length > 0 && (
        <details className="pet-encounter-memory">
          <summary>{zh ? '路上的朋友' : 'Friends along the way'}</summary>
          {report.encounters.map((encounter) => (
            <article key={encounter._id}>
              <b>{encounter.participantPetNames.join(' · ')}</b>
              {encounter.dialogue.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </article>
          ))}
        </details>
      )}
      <footer className="pet-adventure-links">
        <button type="button" onClick={onBack}>
          {zh ? '过去的旅程' : 'Previous trips'}
        </button>
        <button type="button" onClick={onPrepare}>
          {zh ? '计划下一次旅行' : 'Plan next trip'}
        </button>
      </footer>
    </section>
  );
}
