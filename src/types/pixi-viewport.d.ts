import type { EventSystem } from 'pixi.js';

declare module 'pixi-viewport' {
  interface IViewportOptions {
    events?: EventSystem;
  }

  interface ICompleteViewportOptions {
    events: EventSystem;
  }
}
