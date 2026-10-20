import { parseNpcEmotion, type NpcEmotion } from '../../../shared/residentEmotion';
export type ShowcaseAction = 'head' | 'shoulder' | 'highfive' | 'compliment' | 'tease';
export type ShowcaseState = NpcEmotion | 'thinking';
export type EmotionMessage = { _id: string; emotion?: unknown };
export type InteractiveArtwork = {
  canvas: { width: number; height: number };
  states: Record<ShowcaseState, string>;
  actions: Record<
    ShowcaseAction,
    {
      label: { zh: string; en: string };
      announcement: { zh: string; en: string };
      state: NpcEmotion;
    }
  >;
};

// The first loaded transcript is a baseline, including replies without metadata.
// Seen IDs also advance while history is open, so returning cannot replay it.
export class ShowcaseEmotionTracker {
  mood: NpcEmotion = 'neutral';
  private sessionId: string | undefined;
  private hydrated = false;
  private seen = new Set<string>();
  observe(
    sessionId: string | undefined,
    messages: readonly EmotionMessage[] | undefined,
    live: boolean,
  ) {
    if (sessionId !== this.sessionId) {
      this.sessionId = sessionId;
      this.mood = 'neutral';
      this.hydrated = false;
      this.seen.clear();
    }
    if (!sessionId || messages === undefined) return this.mood;
    const fresh = messages.filter((message) => !this.seen.has(message._id));
    for (const message of messages) this.seen.add(message._id);
    if (this.hydrated && live && fresh.length) {
      const emotion = parseNpcEmotion(fresh.at(-1)?.emotion);
      if (emotion) this.mood = emotion;
    }
    this.hydrated = true;
    return this.mood;
  }
  select(mood: NpcEmotion) {
    this.mood = mood;
    return mood;
  }
}
