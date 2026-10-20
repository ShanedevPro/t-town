import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import { PET_ITEM_BY_ID, petItemAssetPath, petHeroPath } from '../../../data/petAdventure/catalog';
import type { PetSpecies } from '../../../data/petAdventure/game';
import { fallbackHomecoming, homecomingHighlight } from '../../../data/petAdventure/homecoming';
import { MomentScene, PetArtIcon } from './PetScenes';
import './homecoming.css';
import { PostcardImage } from './PostcardImage';

export function HomecomingJournal({
  report,
  species,
  petName,
  language,
  onBack,
  onPrepare,
  onAsk,
  onItems,
  activeTrip,
}: {
  report: FunctionReturnType<typeof api.petAdventure.getReport> | undefined;
  species: PetSpecies;
  petName: string;
  language: 'en' | 'zh';
  onBack: () => void;
  onPrepare: () => void;
  onAsk: () => void;
  onItems: (id: string) => void;
  activeTrip: boolean;
}) {
  const zh = language === 'zh';
  if (!report)
    return (
      <p className="pet-loading" role="status">
        {zh ? '正在打开旅行相册…' : 'Opening your travel album…'}
      </p>
    );
  const event =
    report.events.find((e) => e._id === report.photoEventId) ?? homecomingHighlight(report.events);
  const fallback = fallbackHomecoming(report.events, language, report.photoEventId);
  const title = report.trip.narrativeTitle || fallback.title;
  const narrative = report.trip.narrative || fallback.text;
  const date = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en', {
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Shanghai',
  }).format(report.trip.startedAt);
  const counts = new Map<string, number>();
  report.trip.lootGrantedItemIds.forEach((id) => counts.set(id, (counts.get(id) ?? 0) + 1));
  const labels = zh
    ? { knowledge: '知识', charm: '魅力', creativity: '创意' }
    : { knowledge: 'Knowledge', charm: 'Charm', creativity: 'Creativity' };
  return (
    <section className="pet-homecoming" aria-label={zh ? '归来的旅行回忆' : 'Homecoming memory'}>
      <div className="pet-homecoming-photo-column">
        <h2 className="pet-homecoming-place">
          <span aria-hidden="true">⌖</span> {zh ? '五道口' : 'Wudaokou'} · {date}
        </h2>
        <figure
          className="pet-homecoming-frame"
          aria-label={
            report.postcard?.mode === 'illustration'
              ? zh
                ? '根据已保存经历挑选的旅行插画'
                : 'Travel illustration matched to a saved event'
              : report.testPostcard
                ? zh
                  ? '测试插画：Kapi 在咖啡馆休息'
                  : 'Test illustration: Kapi resting at a cafe'
                : zh
                  ? '根据保存地点与宠物合成的场景'
                  : 'Scene composed from the saved venue and pet'
          }
        >
          {report.postcard ? (
            <PostcardImage
              key={report.trip._id}
              postcard={report.postcard}
              language={language}
              fallback={
                event ? (
                  <MomentScene venue={event.venue} species={report.postcard.species} />
                ) : (
                  <div className="pet-homecoming-no-photo">
                    <img src={petHeroPath(report.postcard.species)} alt={petName} />
                    <p>{zh ? '这次没有留下照片' : 'No photo from this trip'}</p>
                  </div>
                )
              }
            />
          ) : report.testPostcard ? (
            <img
              className="pet-homecoming-photo"
              src="/ai-town/assets/pet-adventure/postcards/kapi-cafe-test-v1.png"
              alt={
                zh
                  ? 'Kapi 在温暖的咖啡馆外捧着杯子休息'
                  : 'Kapi holding a cup outside a warmly lit cafe'
              }
            />
          ) : event ? (
            <MomentScene venue={event.venue} species={species} />
          ) : (
            <div className="pet-homecoming-no-photo">
              <img src={petHeroPath(species)} alt={petName} />
              <p>{zh ? '这次没有留下照片' : 'No photo from this trip'}</p>
            </div>
          )}
          <i className="pet-photo-corner pet-photo-corner--tl" aria-hidden="true" />
          <i className="pet-photo-corner pet-photo-corner--tr" aria-hidden="true" />
          <i className="pet-photo-corner pet-photo-corner--bl" aria-hidden="true" />
          <i className="pet-photo-corner pet-photo-corner--br" aria-hidden="true" />
        </figure>
      </div>
      <div className="pet-homecoming-story-column">
        <p className="pet-homecoming-status">
          <span aria-hidden="true" />
          {zh ? `${petName} 已回家` : `${petName} is home`}
        </p>
        <div className="pet-homecoming-story" aria-live="polite">
          <h3>{title}</h3>
          <p>{narrative}</p>
        </div>
        <div className="pet-homecoming-rewards">
          <h4>{zh ? '这次带回' : 'Brought home'}</h4>
          <div className="pet-homecoming-reward-row">
            {[...counts].map(([id, count]) => (
              <button
                type="button"
                key={id}
                onClick={() => onItems(id)}
                className="pet-homecoming-find"
              >
                <img src={petItemAssetPath(id, 64)} alt="" />
                <span>
                  {(zh ? PET_ITEM_BY_ID.get(id)?.nameZh : PET_ITEM_BY_ID.get(id)?.nameEn) ?? id} ×
                  {count}
                </span>
              </button>
            ))}
            {!counts.size && (
              <span className="pet-homecoming-no-finds">
                {zh ? '这次没有带回道具' : 'No souvenirs this time'}
              </span>
            )}
            {(['knowledge', 'charm', 'creativity'] as const)
              .filter((stat) => report.trip.growth?.[stat])
              .map((stat) => (
                <span key={stat} className="pet-homecoming-growth">
                  <PetArtIcon name={stat} />
                  {labels[stat]} +{report.trip.growth![stat]}
                </span>
              ))}
            {report.trip.eventCoinReward > 0 && (
              <span className="pet-homecoming-growth">
                <PetArtIcon name="coin" />+{report.trip.eventCoinReward}
              </span>
            )}
          </div>
        </div>
        {report.encounters.length > 0 && (
          <details className="pet-homecoming-encounters">
            <summary>{zh ? '路上遇见的朋友' : 'Friends along the way'}</summary>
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
        <div className="pet-homecoming-actions">
          <button
            type="button"
            className="pet-album-button pet-album-button--primary"
            onClick={onAsk}
          >
            <PetArtIcon name="chat" />
            {zh ? '聊聊这次旅行' : 'Talk about this trip'}
          </button>
          <div className="pet-homecoming-secondary">
            <button type="button" className="pet-album-button" onClick={onBack}>
              <img src={petItemAssetPath('wdk-folded-mini-book', 64)} alt="" />
              {zh ? '旅行相册' : 'Travel album'}
            </button>
            <button type="button" className="pet-album-button" onClick={onPrepare}>
              <img src={petItemAssetPath('wdk-metro-ticket-sticker', 64)} alt="" />
              {activeTrip ? (zh ? '当前旅程' : 'Current trip') : zh ? '再去旅行' : 'Travel again'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
