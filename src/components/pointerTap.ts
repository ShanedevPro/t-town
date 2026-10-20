import { useEffect, useMemo } from 'react';

export type TapPointer = {
  pointerId: number;
  clientX: number;
  clientY: number;
  button?: number;
  isPrimary?: boolean;
};

const TAP_DISTANCE_PX = 10;
const CAMERA_GESTURE_EVENT = 'ttown-map-camera-gesture';

/** A viewport can start panning before the tap tolerance is crossed. */
export function cancelPointerTapsForCamera(pointerTarget: EventTarget) {
  pointerTarget.dispatchEvent(new Event(CAMERA_GESTURE_EVENT));
}

/** A tap needs its own primary press; crossing the screen-pixel limit cancels it permanently. */
export function createPointerTap() {
  let press: TapPointer | undefined;
  const valid = (event: TapPointer) =>
    Number.isFinite(event.pointerId) &&
    Number.isFinite(event.clientX) &&
    Number.isFinite(event.clientY);
  const cancel = (event?: Pick<TapPointer, 'pointerId'>) => {
    if (!event || event.pointerId === press?.pointerId) press = undefined;
  };
  const move = (event: TapPointer) => {
    if (
      press?.pointerId === event.pointerId &&
      (!valid(event) ||
        Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) > TAP_DISTANCE_PX)
    )
      press = undefined;
  };
  return {
    down: (event: TapPointer) => {
      if (press || !valid(event) || event.isPrimary === false || (event.button ?? 0) !== 0) {
        press = undefined;
        return;
      }
      // Copy the coordinates: Pixi reuses its event objects between dispatches.
      press = {
        pointerId: event.pointerId,
        clientX: event.clientX,
        clientY: event.clientY,
        button: event.button,
      };
    },
    move,
    up: (event: TapPointer) => {
      const start = press;
      press = undefined;
      return (
        !!start &&
        valid(event) &&
        event.pointerId === start.pointerId &&
        // Pixi's legacy TouchEvent normalization marks isPrimary only on
        // touchstart. The matching, primary press already establishes eligibility.
        (event.button ?? 0) === 0 &&
        Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) <= TAP_DISTANCE_PX
      );
    },
    cancel,
    otherPointerDown: (event: Pick<TapPointer, 'pointerId'>) => {
      if (press && event.pointerId !== press.pointerId) press = undefined;
    },
  };
}

/** Observe excursions outside the hit area, without consuming the viewport's native events. */
export function observePointerTap(
  tap: ReturnType<typeof createPointerTap>,
  pointerTarget: EventTarget,
  focusTarget: EventTarget,
) {
  const down = (event: Event) => tap.otherPointerDown(event as PointerEvent);
  const move = (event: Event) => tap.move(event as PointerEvent);
  const cancel = (event: Event) => tap.cancel(event as PointerEvent);
  const cancelAll = () => tap.cancel();
  const capture = { capture: true };
  pointerTarget.addEventListener('pointerdown', down, capture);
  pointerTarget.addEventListener('pointermove', move, capture);
  pointerTarget.addEventListener('pointercancel', cancel, capture);
  // Pixi dispatches its release in capture phase; clear any unhandled press afterwards.
  pointerTarget.addEventListener('pointerup', cancel);
  pointerTarget.addEventListener(CAMERA_GESTURE_EVENT, cancelAll);
  focusTarget.addEventListener('blur', cancelAll);
  return () => {
    tap.cancel();
    pointerTarget.removeEventListener('pointerdown', down, capture);
    pointerTarget.removeEventListener('pointermove', move, capture);
    pointerTarget.removeEventListener('pointercancel', cancel, capture);
    pointerTarget.removeEventListener('pointerup', cancel);
    pointerTarget.removeEventListener(CAMERA_GESTURE_EVENT, cancelAll);
    focusTarget.removeEventListener('blur', cancelAll);
  };
}

export function usePointerTap() {
  const tap = useMemo(createPointerTap, []);
  useEffect(() => observePointerTap(tap, document, window), [tap]);
  return tap;
}
