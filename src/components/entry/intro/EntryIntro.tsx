import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { introAsset, introCopy, introImage, type IntroFormat, type IntroScene } from './story';
import { readIntroProgress, saveIntroProgress } from './progress';
import { eyeOpeningPath } from './blink';
import './entry-intro.css';

const decoded = new Map<string, Promise<void>>();
function prepareImage(src: string): Promise<void> {
  const cached = decoded.get(src);
  if (cached) return cached;
  const image = new Image();
  image.src = src;
  const loading = image.decode().catch((error: unknown) => {
    if (decoded.get(src) === loading) decoded.delete(src);
    throw error;
  });
  decoded.set(src, loading);
  return loading;
}
function deviceFormat(): IntroFormat {
  return /Android.*Mobile|iPhone|iPod/i.test(navigator.userAgent) ||
    (window.matchMedia('(pointer: coarse)').matches &&
      Math.min(window.innerWidth, window.innerHeight) < 700)
    ? 'portrait'
    : 'landscape';
}
export function prepareIntroOpening() {
  const src = introImage(readIntroProgress()?.scene ?? 'real', deviceFormat());
  const loading = prepareImage(src);
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      // This warmup is optional. Let the Intro own loading/retry after the deadline.
      if (decoded.get(src) === loading) decoded.delete(src);
      resolve();
    }, 5000);
  });
  return Promise.race([loading, deadline]).finally(() => clearTimeout(timer));
}
function aborted() {
  return new DOMException('Intro interrupted', 'AbortError');
}
function check(signal: AbortSignal) {
  if (signal.aborted) throw aborted();
}
function pause(ms: number, signal: AbortSignal) {
  check(signal);
  return new Promise<void>((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    signal.addEventListener('abort', cancel, { once: true });
  });
}
async function tween(
  element: HTMLElement,
  frames: Keyframe[],
  ms: number,
  signal: AbortSignal,
  easing = 'ease-in-out',
) {
  check(signal);
  const animation = element.animate(frames, { duration: ms, fill: 'forwards', easing });
  const cancel = () => animation.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    await animation.finished;
    check(signal);
    const end = frames[frames.length - 1];
    if (end.opacity !== undefined) element.style.opacity = String(end.opacity);
    if (end.transform !== undefined) element.style.transform = String(end.transform);
  } finally {
    signal.removeEventListener('abort', cancel);
    animation.cancel();
  }
}

function StoryText({
  text,
  onComplete,
}: {
  text: string;
  onComplete: (complete: boolean) => void;
}) {
  const [visible, setVisible] = useState(0);
  const fraction = useRef(0);
  const chars = Array.from(text);
  useEffect(() => {
    const letters = Array.from(text);
    let count = Math.floor(fraction.current * letters.length);
    let raf = 0;
    let last = 0;
    let elapsed = 0;
    const full =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches || fraction.current === 1;
    const expose = (amount: number) => {
      fraction.current = amount / Math.max(1, letters.length);
      setVisible(amount);
      onComplete(amount === letters.length);
    };
    expose(full ? letters.length : count);
    const tick = (now: number) => {
      if (fraction.current === 1) {
        expose(letters.length);
        return;
      }
      if (document.hidden) {
        last = 0;
        return;
      }
      if (last) elapsed += Math.min(now - last, 100);
      last = now;
      while (count < letters.length) {
        const char = letters[count];
        const delay = 30 + (/[。！？!?…]/u.test(char) ? 180 : /[，、；：,;:]/u.test(char) ? 90 : 0);
        if (elapsed < delay) break;
        elapsed -= delay;
        count++;
      }
      expose(count);
      if (count < letters.length) raf = requestAnimationFrame(tick);
    };
    const resume = () => {
      if (!document.hidden && count < letters.length && fraction.current < 1) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    if (!full) raf = requestAnimationFrame(tick);
    document.addEventListener('visibilitychange', resume);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [text, onComplete]);
  return (
    <p
      className="entry-intro-copy"
      onClick={() => {
        fraction.current = 1;
        setVisible(chars.length);
        onComplete(true);
      }}
    >
      <span className="sr-only" aria-live="polite">
        {text}
      </span>
      <span aria-hidden="true">
        {chars.map((char, i) => (
          <span key={i} style={{ visibility: i < visible ? 'visible' : 'hidden' }}>
            {char}
          </span>
        ))}
      </span>
    </p>
  );
}

export function EntryIntro({
  onRegister,
  onBack,
  entrance = false,
}: {
  onRegister: () => void;
  onBack: () => void;
  entrance?: boolean;
}) {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage?.startsWith('en') ? 'en' : 'zh';
  const copy = introCopy[language];
  const [format, setFormat] = useState<IntroFormat>(deviceFormat);
  const [scene, setScene] = useState<IntroScene>(() => readIntroProgress()?.scene ?? 'real');
  const [src, setSrc] = useState(() => introImage(scene, format));
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(entrance);
  const [narrating, setNarrating] = useState(!entrance);
  const [complete, setComplete] = useState(false);
  const [inspected, setInspected] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [phase, setPhase] = useState('loading');
  const root = useRef<HTMLElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const aperture = useRef<SVGPathElement>(null);
  const blackout = useRef<HTMLDivElement>(null);
  const sceneCurtain = useRef<HTMLDivElement>(null);
  const whiteout = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const egg = useRef<HTMLImageElement>(null);
  const controller = useRef<AbortController>();
  const busyRef = useRef(false);
  const sceneRef = useRef(scene);
  const formatRef = useRef(format);
  sceneRef.current = scene;
  formatRef.current = format;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const update = () => setFormat(deviceFormat());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  useEffect(() => {
    let active = true;
    const currentSrc = introImage(scene, format);
    void prepareImage(currentSrc)
      .then(() => {
        if (active) {
          setSrc(currentSrc);
          setReady(true);
          setError(false);
          if (!busyRef.current) setPhase('ready');
        }
      })
      .catch(() => {
        if (active) {
          setError(true);
          setReady(false);
        }
      });
    // Load only the next scene in the selected format; avoid downloading both sets.
    const next: Partial<Record<IntroScene, IntroScene>> = {
      real: 'drowsy',
      drowsy: 'pixel',
      pixel: 'exit',
      exit: 'campus',
      campus: 'ground',
      ground: 'mystery',
    };
    if (next[scene]) void prepareImage(introImage(next[scene]!, format)).catch(() => undefined);
    if (scene === 'campus' || scene === 'ground')
      void prepareImage(introAsset('mystery-egg-t-v1.webp')).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [scene, format, retry]);
  useEffect(() => {
    saveIntroProgress(scene);
  }, [scene]);
  useEffect(() => {
    if (!opening || (!ready && !error)) return;
    const operation = new AbortController();
    void tween(
      frame.current!,
      [{ opacity: 0 }, { opacity: 1 }],
      reduced() ? 120 : 1600,
      operation.signal,
    )
      .then(() => {
        setOpening(false);
        setNarrating(true);
      })
      .catch(() => undefined);
    return () => operation.abort();
  }, [opening, ready, error]);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        controller.current?.abort();
        onBack();
      }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [onBack]);

  function resetEffects() {
    root.current?.classList.remove('entry-intro-light-blink');
    aperture.current?.setAttribute('d', eyeOpeningPath(0));
    for (const element of [
      blackout.current,
      sceneCurtain.current,
      whiteout.current,
      veil.current,
      glow.current,
    ])
      if (element) element.style.opacity = '0';
    if (glow.current) glow.current.style.transform = 'none';
    if (egg.current) egg.current.style.transform = 'none';
  }
  async function changeScene(next: IntroScene, signal: AbortSignal) {
    let selectedFormat = formatRef.current;
    await prepareImage(introImage(next, selectedFormat));
    check(signal);
    if (selectedFormat !== formatRef.current) {
      selectedFormat = formatRef.current;
      await prepareImage(introImage(next, selectedFormat));
      check(signal);
    }
    sceneRef.current = next;
    setSrc(introImage(next, selectedFormat));
    setScene(next);
    setComplete(false);
    setInspected(false);
    await pause(32, signal); // Let React commit the decoded frame while the screen is covered.
  }
  async function lids(from: number, to: number, ms: number, signal: AbortSignal) {
    check(signal);
    await new Promise<void>((resolve, reject) => {
      let raf = 0;
      let start: number | undefined;
      const cancel = () => {
        cancelAnimationFrame(raf);
        reject(aborted());
      };
      const tick = (now: number) => {
        start ??= now;
        const progress = Math.min(1, (now - start) / ms);
        const eased = (1 - Math.cos(Math.PI * progress)) / 2;
        aperture.current?.setAttribute('d', eyeOpeningPath(from + (to - from) * eased));
        if (progress < 1) raf = requestAnimationFrame(tick);
        else {
          signal.removeEventListener('abort', cancel);
          resolve();
        }
      };
      signal.addEventListener('abort', cancel, { once: true });
      raf = requestAnimationFrame(tick);
    });
  }
  async function dissolve(next: IntroScene, signal: AbortSignal) {
    await prepareImage(introImage(next, formatRef.current));
    check(signal);
    setPhase('scene-fading-out');
    await tween(
      sceneCurtain.current!,
      [{ opacity: 0 }, { opacity: 1 }],
      reduced() ? 100 : 600,
      signal,
    );
    setPhase('scene-covered');
    setNarrating(false);
    await changeScene(next, signal);
    await pause(reduced() ? 0 : 200, signal);
    setPhase('scene-revealing');
    await tween(
      sceneCurtain.current!,
      [{ opacity: 1 }, { opacity: 0 }],
      reduced() ? 120 : 900,
      signal,
    );
  }
  async function transition(kind: 'sleep' | 'walk' | 'egg' | 'next', next?: IntroScene) {
    if (busyRef.current || !ready) return;
    busyRef.current = true;
    controller.current?.abort();
    const operation = new AbortController();
    controller.current = operation;
    const signal = operation.signal;
    setBusy(true);
    if (kind === 'sleep' || kind === 'egg') setNarrating(false);
    setError(false);
    let recoveryNarration = false;
    try {
      if (kind === 'sleep') {
        // Decode the destination before the eyelids close, even on a slow connection.
        await prepareImage(introImage('pixel', formatRef.current));
        check(signal);
        setPhase('heavy-eyes');
        await changeScene('drowsy', signal);
        if (reduced())
          await tween(blackout.current!, [{ opacity: 0 }, { opacity: 1 }], 180, signal);
        else {
          await lids(0, 0.72, 320, signal);
          await lids(0.72, 0.05, 460, signal);
          await pause(180, signal);
          await lids(0.05, 0.9, 450, signal);
          await lids(0.9, 0.22, 430, signal);
          await pause(200, signal);
          await lids(0.22, 1, 680, signal);
          await tween(blackout.current!, [{ opacity: 0 }, { opacity: 1 }], 120, signal);
        }
        setPhase('asleep');
        await pause(reduced() ? 180 : 420, signal);
        await changeScene('pixel', signal);
        setPhase('waking');
        await Promise.all([
          tween(blackout.current!, [{ opacity: 1 }, { opacity: 0 }], reduced() ? 280 : 720, signal),
          ...(reduced() ? [] : [lids(1, 0, 720, signal)]),
        ]);
      } else if (kind === 'walk') {
        await dissolve('campus', signal);
      } else if (kind === 'egg') {
        await prepareImage(introImage('mystery', formatRef.current));
        check(signal);
        if (reduced()) {
          // A calm dissolve: no flash, wobble or blink.
          await tween(veil.current!, [{ opacity: 0 }, { opacity: 0.6 }], 180, signal);
          await changeScene('mystery', signal);
          await tween(veil.current!, [{ opacity: 0.6 }, { opacity: 0 }], 180, signal);
        } else {
          setPhase('egg-response');
          await tween(
            egg.current!,
            [{ transform: 'none' }, { transform: 'scale(1.035,.94)' }],
            100,
            signal,
            'ease-out',
          );
          await tween(
            egg.current!,
            [
              { transform: 'scale(1.035,.94)' },
              { transform: 'rotate(-5deg)', offset: 0.18 },
              { transform: 'rotate(4deg)', offset: 0.4 },
              { transform: 'rotate(-2.5deg)', offset: 0.62 },
              { transform: 'rotate(1.5deg)', offset: 0.8 },
              { transform: 'none' },
            ],
            350,
            signal,
          );
          await tween(
            glow.current!,
            [
              { opacity: 0, transform: 'scale(.65)' },
              { opacity: 0.18, transform: 'scale(.65)' },
            ],
            150,
            signal,
          );
          setPhase('white-fill');
          await Promise.all([
            tween(whiteout.current!, [{ opacity: 0 }, { opacity: 1 }], 800, signal),
            tween(
              glow.current!,
              [
                { opacity: 0.18, transform: 'scale(.65)' },
                { opacity: 0.85, transform: 'scale(1.4)', offset: 0.6 },
                { opacity: 0, transform: 'scale(2)' },
              ],
              800,
              signal,
            ),
          ]);
          setPhase('white-hold');
          // Full white conceals the camera drop. The reflex blink stays cream white.
          aperture.current!.setAttribute('d', eyeOpeningPath(1));
          veil.current!.style.opacity = '.72';
          await Promise.all([changeScene('mystery', signal), pause(500, signal)]);
          root.current!.classList.add('entry-intro-light-blink');
          setPhase('eyes-reopening');
          await Promise.all([
            tween(whiteout.current!, [{ opacity: 1 }, { opacity: 0 }], 1200, signal),
            lids(1, 0, 1200, signal),
          ]);
          setPhase('dazed-glimpse');
          await tween(veil.current!, [{ opacity: 0.72 }, { opacity: 0.5 }], 600, signal);
          setPhase('second-blink-closing');
          await lids(0, 1, 400, signal);
          await pause(150, signal);
          setPhase('second-blink-reopening');
          await Promise.all([
            lids(1, 0, 900, signal),
            tween(veil.current!, [{ opacity: 0.5 }, { opacity: 0.35 }], 900, signal),
          ]);
          setPhase('vision-adjusting');
          setNarrating(true);
          recoveryNarration = true;
          await tween(veil.current!, [{ opacity: 0.35 }, { opacity: 0 }], 1000, signal);
        }
      } else if (next) {
        await dissolve(next, signal);
      }
      check(signal);
      resetEffects();
      setPhase('ready');
      if (!recoveryNarration) setNarrating(true);
    } catch (caught) {
      if (!signal.aborted) {
        resetEffects();
        setError(true);
        setNarrating(true);
      }
    } finally {
      if (!signal.aborted) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }
  function register() {
    controller.current?.abort();
    saveIntroProgress('mystery', 'registration');
    onRegister();
  }
  const advance = () => {
    if (!complete || busyRef.current) return;
    if (scene === 'real') void transition('sleep');
    else if (scene === 'pixel') void transition('next', 'exit');
    else if (scene === 'exit') void transition('walk');
    else if (scene === 'campus') void transition('next', 'ground');
    else if (scene === 'ground') void transition('egg');
    else if (scene === 'mystery') register();
  };
  const entry = scene === 'ground' && inspected ? copy.inspect : copy[scene];
  return (
    <main
      ref={root}
      className="entry-intro"
      data-testid="entry-intro"
      data-format={format}
      data-scene={scene}
      data-phase={phase}
      lang={language}
      aria-busy={busy || !ready || opening}
      data-opening={opening}
    >
      <div ref={frame} className="entry-intro-frame" style={{ opacity: opening ? 0 : 1 }}>
        <header className="entry-intro-header">
          <button
            className="entry-intro-back"
            type="button"
            onClick={() => {
              controller.current?.abort();
              onBack();
            }}
            aria-label={copy.back}
          >
            <span aria-hidden="true">←</span>
            <span>{copy.back}</span>
          </button>
          <div className="entry-intro-tools">
            <button type="button" className="entry-intro-skip" onClick={register}>
              {copy.skip}
            </button>
            <LanguageSwitcher />
          </div>
        </header>
        <div className="entry-intro-content">
          <div className="entry-intro-stage">
            <div className="entry-intro-world">
              <img
                key={`${src}:${retry}`}
                className="entry-intro-image"
                src={src}
                alt=""
                aria-hidden="true"
              />
              {(scene === 'campus' || scene === 'ground') && (
                <div
                  className={`entry-intro-egg ${scene === 'ground' ? 'entry-intro-egg-close' : ''}`}
                >
                  <span className="entry-intro-egg-shadow" />
                  <img ref={egg} src={introAsset('mystery-egg-t-v1.webp')} alt="" />
                  {scene === 'ground' && (
                    <button
                      className="entry-intro-egg-hit"
                      type="button"
                      aria-label={entry[1]}
                      disabled={busy || !ready}
                      onClick={() => void transition('egg')}
                    />
                  )}
                </div>
              )}
            </div>
            <div ref={glow} className="entry-intro-glow" />
            <div ref={veil} className="entry-intro-veil" />
          </div>
          <div className="entry-intro-dialogue">
            {ready && narrating && scene !== 'drowsy' && !error && (
              <section
                className="entry-intro-narration"
                aria-label={language === 'zh' ? '故事' : 'Story'}
              >
                <StoryText key={`${scene}:${inspected}`} text={entry[0]} onComplete={setComplete} />
                <div className="entry-intro-action-slot">
                  {scene === 'ground' && !inspected && complete && !busy && (
                    <button
                      className="entry-intro-examine"
                      type="button"
                      onClick={() => {
                        setInspected(true);
                        setComplete(false);
                      }}
                    >
                      {copy.examine}
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="intro-advance"
                    className="entry-intro-action"
                    onClick={advance}
                    disabled={!complete || busy}
                    style={{ visibility: complete && !busy ? 'visible' : 'hidden' }}
                  >
                    {entry[1]}
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
      <svg
        className="entry-intro-eye-mask"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <path ref={aperture} d={eyeOpeningPath(0)} fillRule="evenodd" />
      </svg>
      <div ref={blackout} className="entry-intro-blackout" />
      <div ref={sceneCurtain} className="entry-intro-scene-curtain" />
      <div ref={whiteout} className="entry-intro-whiteout" />
      {(!ready || error) && (
        <div className="entry-intro-status" role={error ? 'alert' : 'status'}>
          <p>{error ? copy.failed : copy.loading}</p>
          {error && (
            <button
              type="button"
              onClick={() => {
                setError(false);
                setRetry((n) => n + 1);
              }}
            >
              {copy.retry}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
