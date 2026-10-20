import { ISpritesheetData, Spritesheet } from 'pixi.js';
import { useState, useEffect, useRef, useCallback, type Ref } from 'react';
import { AnimatedSprite, Container, Graphics, Text } from '@pixi/react';
import * as PIXI from 'pixi.js';
import { selectCharacterBubble } from './characterStatus';
import { loadCharacterSpritesheet } from './characterSpritesheet';
import { selectCharacterAnimation } from './characterAnimation';
import { usePointerTap } from './pointerTap';

const VISITOR_NAME_LABEL_STYLE = new PIXI.TextStyle({
  align: 'center',
  fill: '#fff9dc',
  fontFamily: 'ui-monospace, monospace',
  fontSize: 11,
  fontWeight: '900',
  stroke: '#24140d',
  strokeThickness: 4,
});

export const Character = ({
  displayedContainerRef,
  characterKey,
  textureUrl,
  spritesheetData,
  x,
  y,
  orientation,
  isMoving = false,
  isThinking = false,
  isSpeaking = false,
  emoji = '',
  reaction,
  displaySize = 32,
  frameSize = 32,
  sampling = 'pixel',
  footBaseline = 32,
  standingFrames,
  isViewer = false,
  speed = 0.1,
  animationSpeeds,
  mirroredDirections,
  nameLabel,
  nameScale = 1.15,
  poseFrame,
  bodyScaleY = 1,
  onTextureError,
  interactive = true,
  onClick,
}: {
  // Stable character id used to namespace and reuse Pixi texture cache entries.
  characterKey: string;
  displayedContainerRef?: Ref<PIXI.Container>;
  // Path to the texture packed image.
  textureUrl: string;
  // The data for the spritesheet.
  spritesheetData: ISpritesheetData;
  // The pose of the NPC.
  x: number;
  y: number;
  orientation: number;
  isMoving?: boolean;
  // Shows a thought bubble if true.
  isThinking?: boolean;
  // Shows a speech bubble if true.
  isSpeaking?: boolean;
  emoji?: string;
  reaction?: string;
  displaySize?: number;
  frameSize?: number;
  sampling?: 'pixel' | 'smooth';
  footBaseline?: number;
  standingFrames?: Record<string, string>;
  // Highlights the player.
  isViewer?: boolean;
  // The speed of the animation. Can be tuned depending on the side and speed of the NPC.
  speed?: number;
  animationSpeeds?: Record<string, number>;
  mirroredDirections?: string[];
  nameLabel?: string;
  nameScale?: number;
  /** Optional service-NPC pose; never starts the walking animation. */
  poseFrame?: number;
  bodyScaleY?: number;
  onTextureError?: () => void;
  interactive?: boolean;
  onClick: () => void;
}) => {
  const tap = usePointerTap();
  const [spriteSheet, setSpriteSheet] = useState<Spritesheet>();
  useEffect(() => {
    let cancelled = false;
    void loadCharacterSpritesheet({
      characterKey,
      textureUrl,
      spritesheetData,
      sampling,
    })
      .then((sheet) => {
        if (!cancelled) {
          setSpriteSheet(sheet);
        }
      })
      .catch(() => {
        if (!cancelled) onTextureError?.();
      });
    return () => {
      cancelled = true;
    };
  }, [characterKey, spritesheetData, textureUrl, sampling, onTextureError]);

  // The first "left" is "right" but reflected.
  const roundedOrientation = Math.floor(orientation / 90);
  const direction = ['right', 'down', 'left', 'up'][roundedOrientation];

  // Prevents the animation from stopping when the texture changes
  // (see https://github.com/pixijs/pixi-react/issues/359)
  const ref = useRef<PIXI.AnimatedSprite | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const animation = selectCharacterAnimation({
    direction,
    moving: isMoving,
    reducedMotion,
    poseFrame,
    animations: spritesheetData.animations,
    standingFrames,
  });
  useEffect(() => {
    if (animation.playing) ref.current?.play();
    else ref.current?.gotoAndStop(animation.frame);
  }, [animation.track, animation.playing, animation.frame, spriteSheet]);

  if (!spriteSheet) return null;

  return (
    <Container
      ref={displayedContainerRef}
      name="character"
      x={x}
      y={y}
      // The sprite baseline below is always 16px beneath the location center.
      // Use the displayed (interpolated) feet so occlusion follows the animation.
      zIndex={y + 16}
      eventMode={interactive ? 'static' : 'none'}
      pointerdown={tap.down}
      pointermove={tap.move}
      pointerup={(event: PIXI.FederatedPointerEvent) => {
        if (tap.up(event)) onClick();
      }}
      pointerupoutside={tap.cancel}
      pointercancel={tap.cancel}
      cursor="pointer"
    >
      {isViewer && <ViewerIndicator />}
      <AnimatedSprite
        ref={ref}
        isPlaying={animation.playing}
        textures={spriteSheet.animations[animation.track]}
        animationSpeed={animationSpeeds?.[direction] ?? speed}
        scale={{
          x: (displaySize / frameSize) * (mirroredDirections?.includes(direction) ? -1 : 1),
          y: (displaySize / frameSize) * (reducedMotion ? 1 : bodyScaleY),
        }}
        y={
          16 -
          ((footBaseline - frameSize / 2) * displaySize * (reducedMotion ? 1 : bodyScaleY)) /
            frameSize
        }
        anchor={{ x: 0.5, y: 0.5 }}
      />
      {selectCharacterBubble({
        reaction,
        speaking: isSpeaking,
        thinking: isThinking,
        activity: emoji,
      }) && (
        <Text
          x={0}
          y={12 - displaySize}
          anchor={{ x: 0.5, y: 1 }}
          eventMode="none"
          style={
            new PIXI.TextStyle({
              fontSize: 16,
              fontFamily: 'Apple Color Emoji, Segoe UI Emoji, sans-serif',
            })
          }
          text={selectCharacterBubble({
            reaction,
            speaking: isSpeaking,
            thinking: isThinking,
            activity: emoji,
          })}
        />
      )}
      {nameLabel && (
        <Text
          x={0}
          y={
            12 -
            displaySize -
            (selectCharacterBubble({
              reaction,
              speaking: isSpeaking,
              thinking: isThinking,
              activity: emoji,
            })
              ? 22
              : 0)
          }
          text={nameLabel}
          anchor={{ x: 0.5, y: 1 }}
          scale={nameScale}
          style={VISITOR_NAME_LABEL_STYLE}
          eventMode="none"
        />
      )}
    </Container>
  );
};

function ViewerIndicator() {
  const draw = useCallback((g: PIXI.Graphics) => {
    g.clear();
    g.beginFill(0xffff0b, 0.5);
    g.drawRoundedRect(-10, 10, 20, 10, 100);
    g.endFill();
  }, []);

  return <Graphics draw={draw} />;
}
