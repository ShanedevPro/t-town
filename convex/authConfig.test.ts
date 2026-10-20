import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./auth.config.ts', import.meta.url), 'utf8');

describe('convex auth config', () => {
  test('wires Clerk issuer env to the convex application id', () => {
    expect(source).toContain('CLERK_JWT_ISSUER_DOMAIN');
    expect(source).toContain("applicationID: 'convex'");
    expect(source).toContain('export default');
  });
});
