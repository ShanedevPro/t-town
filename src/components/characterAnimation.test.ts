import { selectCharacterAnimation } from './characterAnimation';

const base = {
  direction: 'left',
  moving: false,
  reducedMotion: false,
  animations: { left: ['step0', 'step1'], left_idle: ['idle'] },
  standingFrames: { left: 'idle' },
};
test('walking and stopping select distinct tracks; reduced motion uses idle', () => {
  expect(selectCharacterAnimation(base)).toEqual({ track: 'left_idle', frame: 0, playing: false });
  expect(selectCharacterAnimation({ ...base, moving: true })).toEqual({
    track: 'left',
    frame: 0,
    playing: true,
  });
  expect(selectCharacterAnimation({ ...base, moving: true, reducedMotion: true })).toEqual({
    track: 'left_idle',
    frame: 0,
    playing: false,
  });
});
test('legacy sheets still stop on their embedded standing frame', () => {
  expect(
    selectCharacterAnimation({ ...base, animations: { left: ['step0', 'idle', 'step1'] } }),
  ).toEqual({ track: 'left', frame: 1, playing: false });
});
test('service NPC poses retain their pose track and never start walking', () => {
  expect(selectCharacterAnimation({ ...base, moving: true, poseFrame: 1 })).toEqual({
    track: 'left',
    frame: 1,
    playing: false,
  });
  expect(
    selectCharacterAnimation({ ...base, moving: true, poseFrame: 1, reducedMotion: true }),
  ).toEqual({ track: 'left', frame: 0, playing: false });
});
