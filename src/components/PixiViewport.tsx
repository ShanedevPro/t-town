// Based on https://codepen.io/inlet/pen/yLVmPWv.
// Copyright (c) 2018 Patrick Brouwer, distributed under the MIT license.

import { PixiComponent } from '@pixi/react';
import { Viewport } from 'pixi-viewport';
import { Application } from 'pixi.js';
import { MutableRefObject, ReactNode } from 'react';

export type ViewportProps = {
  app: Application;
  viewportRef?: MutableRefObject<Viewport | undefined>;

  screenWidth: number;
  screenHeight: number;
  worldWidth: number;
  worldHeight: number;
  minScale?: number;
  interactive?: boolean;
  children?: ReactNode;
};

type ManagedViewport = Viewport & {
  __viewportRef?: MutableRefObject<Viewport | undefined>;
  __eventElement?: HTMLElement;
};

const MAX_SCALE = 3.0;

const defaultMinScale = (props: ViewportProps) =>
  (1.04 * props.screenWidth) / (props.worldWidth / 2);

const applyClampZoom = (viewport: Viewport, props: ViewportProps) => {
  viewport.plugins.remove('clamp-zoom');
  const minScale = props.minScale ?? defaultMinScale(props);
  viewport.clampZoom({
    minScale,
    // A very wide viewport can need more than the usual zoom limit to cover the map.
    maxScale: Math.max(MAX_SCALE, minScale),
  });
};

const applyInteractionPlugins = (viewport: Viewport, interactive = true) => {
  for (const plugin of ['drag', 'pinch', 'wheel', 'decelerate']) {
    viewport.plugins.remove(plugin);
  }
  if (interactive) {
    viewport.drag().pinch({}).wheel().decelerate();
  }
};

// https://davidfig.github.io/pixi-viewport/jsdoc/Viewport.html
export default PixiComponent('Viewport', {
  create(props: ViewportProps) {
    const {
      app,
      children: _children,
      viewportRef,
      minScale: _minScale,
      interactive,
      ...viewportProps
    } = props;
    const viewport = new Viewport({
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
      events: app.renderer.events,
      ticker: app.ticker,
      passiveWheel: false,
      ...viewportProps,
    }) as ManagedViewport;
    viewport.__viewportRef = viewportRef;
    viewport.__eventElement = app.renderer.events.domElement;
    if (viewportRef) {
      viewportRef.current = viewport;
    }
    // Activate plugins
    applyInteractionPlugins(viewport, interactive);
    viewport.clamp({ direction: 'all', underflow: 'center' });
    if (interactive !== false) {
      viewport.setZoom(-10);
    }
    applyClampZoom(viewport, props);
    return viewport;
  },
  willUnmount(viewport: ManagedViewport) {
    if (viewport.__viewportRef?.current === viewport) {
      viewport.__viewportRef.current = undefined;
    }
    delete viewport.__viewportRef;

    viewport.plugins.removeAll();

    const input = viewport.input;
    // The renderer may already have cleared events.domElement during a remount.
    // Remove the listener from the original canvas before the next renderer reuses it.
    const domElement = viewport.__eventElement ?? viewport.options.events.domElement;
    if (domElement && input.wheelFunction) {
      domElement.removeEventListener('wheel', input.wheelFunction);
    }
    delete viewport.__eventElement;
    input.destroy = () => undefined;
  },
  applyProps(viewport, oldProps: any, newProps: any) {
    // Preserve the world-space focal point, not the old canvas's top-left corner.
    const center = viewport.center.clone();
    const sizeChanged =
      oldProps.screenWidth !== newProps.screenWidth ||
      oldProps.screenHeight !== newProps.screenHeight ||
      oldProps.worldWidth !== newProps.worldWidth ||
      oldProps.worldHeight !== newProps.worldHeight;

    if (sizeChanged) {
      viewport.resize(
        newProps.screenWidth,
        newProps.screenHeight,
        newProps.worldWidth,
        newProps.worldHeight,
      );
    }

    Object.keys(newProps).forEach((p) => {
      if (
        p !== 'app' &&
        p !== 'viewportRef' &&
        p !== 'children' &&
        p !== 'minScale' &&
        p !== 'interactive' &&
        p !== 'screenWidth' &&
        p !== 'screenHeight' &&
        p !== 'worldWidth' &&
        p !== 'worldHeight' &&
        oldProps[p] !== newProps[p]
      ) {
        // @ts-expect-error Ignoring TypeScript here
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        viewport[p] = newProps[p];
      }
    });

    if (sizeChanged || oldProps.minScale !== newProps.minScale) {
      applyClampZoom(viewport, newProps);
      viewport.moveCenter(center);
      // pixi-viewport 5's Clamp caches x/y/scale, not screen dimensions.
      // A resize with unchanged zoom can therefore leave the old right boundary.
      viewport.plugins.remove('clamp');
      viewport.clamp({ direction: 'all', underflow: 'center' });
    }
    if (oldProps.interactive !== newProps.interactive) {
      applyInteractionPlugins(viewport, newProps.interactive);
    }
  },
});
