import { useLayoutEffect, useRef, useState } from 'react';
import { GOLDIE_TOUR, tourStep } from '../../../shared/goldieTour';
import { tourCopy } from './tourCopy';
import { useGoldie } from './GoldieContext';
import { GoldiePortrait } from './GoldiePortrait';
import { chapterNames, surfaceNames } from './copy';
import { goldieAnchorLeft } from './presentation';
export function GoldieBubble({ floating = false }: { floating?: boolean }) {
  const guide = useGoldie();
  const coachRef = useRef<HTMLElement>(null);
  const [observedTarget, setObservedTarget] = useState({ id: '', recovering: false });
  const step = tourStep(guide?.state ?? null);
  const sameSurface = guide?.surface === step.surface;
  const requestedTarget = sameSurface
    ? step.target
    : guide?.surface === null && step.surface
      ? `dock-${step.surface === 'socialSquare' ? 'social-square' : step.surface}`
      : '';
  const shown = Boolean(
    guide?.loaded &&
      guide.canStart &&
      guide.visible &&
      !guide.sheet &&
      guide.state?.status !== 'completed',
  );
  useLayoutEffect(() => {
    if (!shown) return;
    let element: HTMLElement | null = null;
    let frame = 0;
    const update = () => {
      const available = new Map<string, HTMLElement>();
      document
        .querySelectorAll<HTMLElement>('[data-goldie-target], [data-testid^="webgame-dock-"]')
        .forEach((node) => {
          if (!node.getClientRects().length) return;
          const id = node.dataset.goldieTarget ?? node.dataset.testid?.replace('webgame-', '');
          if (id) available.set(id, node);
        });
      const target = sameSurface
        ? { id: requestedTarget, recovering: false }
        : { id: requestedTarget, recovering: false };
      setObservedTarget((previous) =>
        previous.id === target.id && previous.recovering === target.recovering ? previous : target,
      );
      const next = available.get(target.id) ?? null;
      if (element !== next) {
        element?.removeAttribute('data-goldie-highlight');
        element = next;
        element?.setAttribute('data-goldie-highlight', 'true');
        const scrollBody = element?.closest('.ttown-modal-scroll');
        if (element && scrollBody) {
          const bounds = scrollBody.getBoundingClientRect();
          const rect = element.getBoundingClientRect();
          if (rect.top < bounds.top || rect.bottom > bounds.bottom)
            element.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        }
      }
      const coach = coachRef.current;
      const copy = coach?.querySelector<HTMLElement>('.goldie-bubble-copy');
      if (!coach || !copy) return;
      coach.removeAttribute('data-pointer');
      if (!element) {
        coach.style.removeProperty('--goldie-map-left');
        coach.removeAttribute('data-location');
        return;
      }
      const targetRect = element.getBoundingClientRect();
      if (floating) {
        const parent = coach.offsetParent?.getBoundingClientRect();
        coach.dataset.location = 'bottom';
        if (parent)
          coach.style.setProperty(
            '--goldie-map-left',
            `${goldieAnchorLeft(
              targetRect.left + targetRect.width / 2 - parent.left,
              coach.getBoundingClientRect().width,
              parent.width,
            )}px`,
          );
      }
      const copyRect = copy.getBoundingClientRect();
      const center = targetRect.left + targetRect.width / 2;
      if (center < copyRect.left + 18 || center > copyRect.right - 18) return;
      const below = targetRect.top - copyRect.bottom;
      const above = copyRect.top - targetRect.bottom;
      if (below >= 8 && below <= 100) coach.dataset.pointer = 'down';
      else if (above >= 8 && above <= 100) coach.dataset.pointer = 'up';
      copy.style.setProperty('--goldie-pointer-x', `${center - copyRect.left}px`);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    const resize = new ResizeObserver(schedule);
    if (coachRef.current) resize.observe(coachRef.current);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      element?.removeAttribute('data-goldie-highlight');
    };
  }, [shown, requestedTarget, sameSurface, step.id, floating]);
  if (!shown || !guide) return null;
  const target = observedTarget.id || requestedTarget;
  const c = (zh: string, en: string) => (guide.english ? en : zh);
  const message = tourCopy[step.stage - 1][guide.english ? 1 : 0];
  return (
    <aside
      ref={coachRef}
      className={`goldie-bubble ${floating ? 'goldie-bubble--floating' : 'goldie-bubble--panel'}`}
      data-testid="goldie-bubble"
      data-step={step.id}
      data-target={target}
      aria-label={c('小金的新手引导', 'Orientation with Goldie')}
    >
      <GoldiePortrait />
      <div className="goldie-bubble-copy">
        <div className="goldie-bubble-heading">
          <b>{c('小金', 'Goldie')}</b>
          <span>
            {step.stage}/{GOLDIE_TOUR.length} ·{' '}
            {chapterNames[guide.english ? 'en' : 'zh'][step.stage - 1]}
          </span>
          <button
            type="button"
            onClick={guide.pause}
            aria-label={c('稍后继续报到', 'Continue orientation later')}
            title={c('稍后继续', 'Continue later')}
          >
            ×
          </button>
        </div>
        <p>{message}</p>
        <div className="goldie-actions">
          <button
            type="button"
            className="goldie-text-button"
            data-testid="goldie-previous"
            disabled={step.stage === 1}
            onClick={guide.previous}
          >
            {c('上一步', 'Back')}
          </button>
          <button
            type="button"
            className="goldie-primary"
            data-testid="goldie-next"
            onClick={guide.next}
          >
            {step.stage === GOLDIE_TOUR.length
              ? c('开始自由探索', 'Start exploring')
              : c('下一步', 'Next')}
          </button>
          {!sameSurface && (
            <button
              type="button"
              className="goldie-text-button"
              onClick={() => guide.navigate(step.surface)}
            >
              {step.surface
                ? c(`打开${surfaceNames[step.surface][0]}`, `Open ${surfaceNames[step.surface][1]}`)
                : c('回到地图', 'Back to map')}
            </button>
          )}
          {guide.busy && (
            <small role="status">
              {c('正在同步进度，可继续浏览', 'Syncing progress; you can keep browsing')}
            </small>
          )}
        </div>
        {guide.error && (
          <div className="goldie-error" role="alert">
            {guide.error}{' '}
            <button type="button" className="goldie-text-button" onClick={guide.retry}>
              {c('重试同步', 'Retry sync')}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
export function GoldiePanelGuide() {
  return <GoldieBubble />;
}
