import {
  resolveCampusWorldMap,
  toSerializedCampusWorldMap,
} from '../../../convex/campus/worldMaps';
import { PKU_UNIVERSITY_ID, THU_UNIVERSITY_ID } from '../../../convex/campus/config';
import {
  SPONSOR_BOARD_ROTATION_MS,
  getRotatingSponsorIndex,
  getSponsorBoardPlacement,
  isSafeSponsorCtaUrl,
  resolveSponsorBoardFeature,
} from './sponsorBoard';

describe('campus supporter board configuration', () => {
  test.each([THU_UNIVERSITY_ID, PKU_UNIVERSITY_ID])(
    'keeps the board inside the %s map bounds',
    (universityId) => {
      const map = toSerializedCampusWorldMap(universityId);
      const placement = getSponsorBoardPlacement(universityId);

      expect(placement).toBeDefined();
      const x = Math.floor(placement!.x);
      const y = Math.floor(placement!.y);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(map.width);
      expect(y).toBeLessThan(map.height);
    },
  );

  test('places the solid THU board on clear terrain without stacking it on a tree', () => {
    const map = toSerializedCampusWorldMap(THU_UNIVERSITY_ID);
    const placement = getSponsorBoardPlacement(THU_UNIVERSITY_ID)!;
    const x = Math.floor(placement.x);
    const y = Math.floor(placement.y);

    expect(
      resolveCampusWorldMap(THU_UNIVERSITY_ID).objmap.every((layer) => layer[x]?.[y] === -1),
    ).toBe(true);
    expect(map.objectTiles.some((layer) => layer[x]?.[y] !== -1)).toBe(true);
  });

  test('anchors the PKU board to the existing southeast garden boundary', () => {
    const map = toSerializedCampusWorldMap(PKU_UNIVERSITY_ID);
    const placement = getSponsorBoardPlacement(PKU_UNIVERSITY_ID)!;
    const x = Math.floor(placement.x);
    const y = Math.floor(placement.y);

    expect(map.objectTiles.some((layer) => layer[x]?.[y] !== -1)).toBe(true);
  });

  test('does not place a board in unsupported preview worlds', () => {
    expect(getSponsorBoardPlacement('default')).toBeUndefined();
  });

  test('keeps the THU board on the quiet east-grove edge', () => {
    expect(getSponsorBoardPlacement(THU_UNIVERSITY_ID)).toEqual({
      x: 34,
      y: 10.5,
    });
  });

  test('keeps the PKU board on the quiet east-garden edge', () => {
    expect(getSponsorBoardPlacement(PKU_UNIVERSITY_ID)).toEqual({
      x: 34,
      y: 33.5,
    });
  });

  test('rotates multiple campaigns equally every sixty seconds', () => {
    expect(getRotatingSponsorIndex(3, 0)).toBe(0);
    expect(getRotatingSponsorIndex(3, SPONSOR_BOARD_ROTATION_MS - 1)).toBe(0);
    expect(getRotatingSponsorIndex(3, SPONSOR_BOARD_ROTATION_MS)).toBe(1);
    expect(getRotatingSponsorIndex(3, SPONSOR_BOARD_ROTATION_MS * 3)).toBe(0);
    expect(getRotatingSponsorIndex(0, Number.NaN)).toBe(0);
  });

  test('only the exact true string enables the board', () => {
    expect(resolveSponsorBoardFeature('true')).toBe(true);
    expect(resolveSponsorBoardFeature('false')).toBe(false);
    expect(resolveSponsorBoardFeature(true)).toBe(false);
    expect(resolveSponsorBoardFeature(undefined)).toBe(false);
  });

  test('accepts only valid HTTPS CTA destinations', () => {
    expect(isSafeSponsorCtaUrl('https://example.org/support')).toBe(true);
    expect(isSafeSponsorCtaUrl('http://example.org')).toBe(false);
    expect(isSafeSponsorCtaUrl('https://user:secret@example.org/support')).toBe(false);
    expect(isSafeSponsorCtaUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeSponsorCtaUrl('not a url')).toBe(false);
    expect(isSafeSponsorCtaUrl()).toBe(false);
  });
});
