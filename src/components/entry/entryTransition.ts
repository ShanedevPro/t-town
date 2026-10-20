export async function fadeEntryElement(
  element: HTMLElement,
  from: number,
  to: number,
  duration: number,
  signal: AbortSignal,
) {
  const cancelled = () => new DOMException('Cancelled', 'AbortError');
  if (signal.aborted) throw cancelled();
  const animation = element.animate([{ opacity: from }, { opacity: to }], {
    duration,
    easing: 'ease-in-out',
    fill: 'forwards',
  });
  let timer: ReturnType<typeof setTimeout>;
  let abort!: () => void;
  const deadline = new Promise<void>((resolve, reject) => {
    // Decoration must not gate entry if the browser never settles finished.
    timer = setTimeout(resolve, duration + 250);
    // Do not depend on Animation.cancel() rejecting its finished promise.
    abort = () => reject(cancelled());
    signal.addEventListener('abort', abort, { once: true });
  });
  try {
    await Promise.race([animation.finished, deadline]);
    if (signal.aborted) throw cancelled();
    element.style.opacity = String(to);
  } finally {
    clearTimeout(timer!);
    signal.removeEventListener('abort', abort);
    animation.cancel();
  }
}
