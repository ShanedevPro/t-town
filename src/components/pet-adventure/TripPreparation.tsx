import { useEffect, useId, useRef, useState } from 'react';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../../convex/_generated/api';
import { PET_ITEM_BY_ID, petItemAssetPath } from '../../../data/petAdventure/catalog';
import { petDepartureAvailability } from '../../../data/petAdventure/timing';
import type { PetTripDraft } from './tripDraft';
import './trip-preparation.css';

type Home = Extract<FunctionReturnType<typeof api.petAdventure.getHome>, { enabled: true }>;

function TripIcon({ kind }: { kind: 'train' | 'clock' | 'moon' | 'wallet' | 'coin' }) {
  return (
    <img
      className={`trip-icon trip-icon--${kind}`}
      src={`/ai-town/assets/pet-adventure/ui/${kind}.png`}
      alt=""
      aria-hidden="true"
    />
  );
}

export function TripPreparation({
  home,
  ready,
  nearMetro,
  language,
  busy,
  draft,
  onDraftChange,
  onBack,
  onDepart,
  onWalkToStation,
  onSavePlan,
  onRestorePlan,
}: {
  home: Home;
  ready: boolean;
  nearMetro: boolean;
  language: 'en' | 'zh';
  busy: boolean;
  draft: PetTripDraft;
  onDraftChange: (draft: PetTripDraft) => void;
  onBack: () => void;
  onDepart: (input: PetTripDraft) => Promise<unknown>;
  onWalkToStation?: () => void;
  onRestorePlan?: () => void;
  onSavePlan?: (input: PetTripDraft) => Promise<unknown>;
}) {
  const zh = language === 'zh';
  const [picker, setPicker] = useState(false);
  const [now, setNow] = useState(home.serverNow);
  const [submitting, setSubmitting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const infoId = useId();
  const infoRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const pickerRef = useRef<HTMLDialogElement>(null);
  const slotRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const receivedAt = performance.now();
    setNow(home.serverNow);
    const timer = window.setInterval(
      () => setNow(home.serverNow + performance.now() - receivedAt),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [home.serverNow]);
  useEffect(() => {
    if (picker) pickerRef.current?.showModal();
    else if (pickerRef.current?.open) pickerRef.current.close();
  }, [picker]);
  useEffect(() => {
    if (!infoOpen) return;
    const dismissOutside = (event: PointerEvent) => {
      if (!infoRef.current?.contains(event.target as Node)) setInfoOpen(false);
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [infoOpen]);
  const availability = petDepartureAvailability(now, home.timing.timingProfile);
  const fast = home.timing.timingProfile === 'local-5m';
  const wholeHours = home.timing.durationMs % 3_600_000 === 0;
  const durationValue = wholeHours
    ? home.timing.durationMs / 3_600_000
    : Math.ceil(home.timing.durationMs / 60_000);
  const duration = `${durationValue} ${wholeHours ? (zh ? '小时' : 'h') : zh ? '分钟' : 'min'}${fast ? (zh ? ' · 测试' : ' · test') : ''}`;
  const coins = home.owner?.availableCoins ?? 0;
  const choices = [0, 5, 10, 20].filter((value) => value <= coins);
  const keepsakes = home.acquisitions.filter(
    (entry) => entry.status === 'available' && PET_ITEM_BY_ID.get(entry.itemId)?.carryStoryline,
  );
  const selected = keepsakes.find((entry) => entry._id === draft.keepsakeAcquisitionId);
  const item = selected && PET_ITEM_BY_ID.get(selected.itemId);
  const unavailable = Boolean(draft.keepsakeAcquisitionId && !selected);
  const validBudget = choices.includes(draft.spendCap);
  const count = Array.from(draft.instruction).length;
  const pending = busy || submitting;
  const valid = Boolean(draft.instruction.trim()) && count <= 300 && validBudget && !unavailable;
  const update = (patch: Partial<PetTripDraft>) =>
    onDraftChange({ ...draft, ...patch, packedSupplyItemIds: [] });
  const closePicker = () => {
    setPicker(false);
    slotRef.current?.focus();
  };
  const opening = new Intl.DateTimeFormat(zh ? 'zh-CN' : 'en-GB', {
    timeZone: 'Asia/Shanghai',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(availability.nextOpeningAt);
  const submit = async () => {
    if (
      !nearMetro ||
      !valid ||
      !ready ||
      pending ||
      submittingRef.current ||
      !availability.canDepart
    )
      return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onDepart({ ...draft, instruction: draft.instruction.trim(), packedSupplyItemIds: [] });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };
  return (
    <form
      className="trip-preparation"
      aria-label={zh ? '旅行准备' : 'Trip preparation'}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {onRestorePlan && (
        <button
          type="button"
          className="trip-plan-restore"
          disabled={pending}
          onClick={onRestorePlan}
        >
          {zh ? '恢复已保存的计划' : 'Restore saved plan'}
        </button>
      )}
      {onSavePlan && (
        <div className="trip-plan-save">
          <span>{zh ? '先把想法存好，今晚再出发。' : 'Save your idea now. Depart tonight.'}</span>
          <button
            type="button"
            disabled={
              pending || !nearMetro || !draft.instruction.trim() || count > 300 || unavailable
            }
            onClick={() => void onSavePlan(draft)}
          >
            {zh ? '保存旅行计划' : 'Save travel plan'}
          </button>
        </div>
      )}
      <div className="trip-summary">
        <strong>
          <TripIcon kind="train" />
          {zh ? '五道口' : 'Wudaokou'}
        </strong>
        <span>
          <TripIcon kind="clock" />
          {duration}
        </span>
        <span>
          <TripIcon kind="moon" />
          20:00 – 24:00
        </span>
      </div>
      <label className="trip-mission" htmlFor="trip-mission">
        <span className="trip-section-label">
          <strong>{zh ? '今晚的任务' : 'Tonight’s mission'}</strong>
          <small>{zh ? '必填' : 'Required'}</small>
        </span>
        <textarea
          id="trip-mission"
          required
          disabled={pending}
          rows={3}
          value={draft.instruction}
          aria-describedby="trip-mission-limit"
          placeholder={
            zh
              ? '例如：找一家安静的咖啡馆，为我的下一个项目收集灵感。'
              : 'Find a quiet café and collect ideas\nfor my next project.'
          }
          onChange={(event) =>
            update({ instruction: Array.from(event.target.value).slice(0, 300).join('') })
          }
        />
        <span id="trip-mission-limit" className={count >= 270 ? 'trip-character-count' : 'sr-only'}>
          {count} / 300 {zh ? '字' : 'characters'}
        </span>
      </label>
      <div className="trip-options">
        <div className="trip-keepsake">
          <div className="trip-section-label">
            <strong>
              {zh ? '纪念品' : 'Keepsake'} <span>· {zh ? '可选' : 'optional'}</span>
            </strong>
          </div>
          <div className="trip-keepsake-slot">
            <button
              ref={slotRef}
              type="button"
              aria-haspopup="dialog"
              onClick={() => setPicker(true)}
              disabled={pending}
            >
              {selected && item ? (
                <>
                  <img src={petItemAssetPath(selected.itemId, 128)} alt="" />
                  <span>{zh ? item.nameZh : item.nameEn}</span>
                </>
              ) : (
                <>
                  <span className="trip-empty-slot">+</span>
                  <span>
                    {unavailable
                      ? zh
                        ? '已不可用，请重新选择'
                        : 'Unavailable — choose again'
                      : zh
                        ? '选择纪念品'
                        : 'Choose a keepsake'}
                  </span>
                </>
              )}
            </button>
            {draft.keepsakeAcquisitionId && (
              <button
                className="trip-remove"
                type="button"
                disabled={pending}
                aria-label={zh ? '移除纪念品' : 'Remove keepsake'}
                onClick={() => update({ keepsakeAcquisitionId: undefined })}
              >
                ×
              </button>
            )}
          </div>
        </div>
        <div className="trip-spending">
          <div className="trip-section-label">
            <strong id="trip-budget-label">{zh ? '消费上限' : 'Spending limit'}</strong>
            <span
              className="trip-wallet"
              aria-label={`${zh ? '可用金币' : 'Available coins'}: ${coins}`}
            >
              <TripIcon kind="wallet" />
              {coins}
            </span>
          </div>
          <div className="trip-budget" role="group" aria-labelledby="trip-budget-label">
            <button
              type="button"
              disabled={pending || draft.spendCap <= 0}
              aria-label={zh ? '降低消费上限' : 'Decrease spending limit'}
              onClick={() =>
                update({ spendCap: [...choices].reverse().find((v) => v < draft.spendCap) ?? 0 })
              }
            >
              −
            </button>
            <output aria-live="polite">{draft.spendCap}</output>
            <button
              type="button"
              disabled={pending || !choices.some((v) => v > draft.spendCap)}
              aria-label={zh ? '提高消费上限' : 'Increase spending limit'}
              onClick={() =>
                update({ spendCap: choices.find((v) => v > draft.spendCap) ?? draft.spendCap })
              }
            >
              +
            </button>
            <TripIcon kind="coin" />
          </div>
          {!validBudget && (
            <small role="alert">
              {zh ? '余额不足，请降低消费上限。' : 'Balance changed. Lower the spending limit.'}
            </small>
          )}
        </div>
      </div>
      <label
        className="trip-encounters"
        title={
          zh
            ? '仅本次旅行。双方都同意才会相遇，任务内容不会分享。'
            : 'Both owners must opt in. Your mission stays private.'
        }
      >
        <input
          type="checkbox"
          checked={draft.publicEncounters}
          disabled={pending}
          aria-describedby="trip-encounter-help"
          onChange={(event) => update({ publicEncounters: event.target.checked })}
        />
        <strong>{zh ? '遇见其他宠物' : 'Meet other pets'}</strong>
        <small>{zh ? '仅本次旅行' : 'This trip only'}</small>
        <span id="trip-encounter-help" className="sr-only">
          {zh
            ? '双方都同意才会相遇，任务内容不会分享。'
            : 'Both owners must opt in. Your mission stays private.'}
        </span>
      </label>
      {!availability.canDepart && (
        <p className="trip-opening" role="status">
          {zh ? '下次开放：' : 'Next departure window: '}
          {opening} (UTC+8)
        </p>
      )}
      <div className="trip-actions">
        <button type="button" onClick={onBack} disabled={pending}>
          {zh ? '返回' : 'Back'}
        </button>
        <div className="trip-primary-action">
          <button
            className="trip-depart"
            type={nearMetro ? 'submit' : 'button'}
            disabled={
              pending ||
              (nearMetro ? !ready || !valid || !availability.canDepart : !onWalkToStation)
            }
            aria-busy={pending}
            onClick={nearMetro ? undefined : onWalkToStation}
          >
            {!nearMetro
              ? `${zh ? '前往地铁站' : 'Go to metro'} →`
              : pending
                ? zh
                  ? '出发中…'
                  : 'Departing…'
                : `${zh ? '出发' : 'Depart'} · ${duration}`}
          </button>
          <div
            className="trip-action-help"
            ref={infoRef}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setInfoOpen(false);
            }}
            onKeyDown={(event) => {
              if (infoOpen && event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                setInfoOpen(false);
              }
            }}
          >
            <button
              className="trip-action-info"
              type="button"
              aria-label={zh ? '出发说明' : 'Departure info'}
              aria-expanded={infoOpen}
              aria-controls={infoOpen ? infoId : undefined}
              aria-describedby={infoOpen ? infoId : undefined}
              onClick={() => setInfoOpen((open) => !open)}
            >
              <span aria-hidden="true">ⓘ</span>
            </button>
            {infoOpen && (
              <div id={infoId} className="trip-action-popover" role="note">
                {zh
                  ? '任务自动保存在此标签页。到站后确认出发。'
                  : 'Your draft is saved in this tab. Confirm departure after arriving.'}
              </div>
            )}
          </div>
        </div>
      </div>
      <dialog
        ref={pickerRef}
        className="trip-keepsake-picker"
        aria-labelledby="trip-picker-title"
        onCancel={(event) => {
          event.preventDefault();
          closePicker();
        }}
        onClose={() => setPicker(false)}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <div className="trip-section-label">
          <h2 id="trip-picker-title">{zh ? '选择纪念品' : 'Choose a keepsake'}</h2>
          <button
            type="button"
            onClick={closePicker}
            aria-label={zh ? '关闭' : 'Close keepsake picker'}
          >
            ×
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            update({ keepsakeAcquisitionId: undefined });
            closePicker();
          }}
        >
          {zh ? '不带纪念品' : 'No keepsake'}
        </button>
        {keepsakes.map((entry) => {
          const option = PET_ITEM_BY_ID.get(entry.itemId)!;
          return (
            <button
              type="button"
              key={entry._id}
              onClick={() => {
                update({ keepsakeAcquisitionId: entry._id });
                closePicker();
              }}
            >
              <img src={petItemAssetPath(entry.itemId, 64)} alt="" />
              {zh ? option.nameZh : option.nameEn}
            </button>
          );
        })}
        {!keepsakes.length && (
          <p>{zh ? '还没有可携带的纪念品。' : 'No keepsakes available yet.'}</p>
        )}
      </dialog>
    </form>
  );
}
