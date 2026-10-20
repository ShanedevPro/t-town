import {
  validateLocalConfig,
  parseEnvText,
  writeEnvValue,
  extractAdminKey,
  localToolEnv,
} from './setup-local-backend.mjs';
const valid = {
  LLM_API_URL: 'https://provider.example.invalid',
  LLM_API_KEY: 'synthetic-test-key',
  LLM_MODEL: 'test-model',
  TTOWN_ENV: 'development',
  TTOWN_ALLOW_SIMULATED_IDENTITY: 'true',
  CONVEX_SELF_HOSTED_URL: 'http://127.0.0.1:3210',
};
test('missing contributor keys fail with an actionable message', () => {
  expect(() => validateLocalConfig({ ...valid, LLM_API_KEY: '' })).toThrow(
    /LLM_API_KEY.*docs\/configuration/,
  );
});
test.each(['https://example.invalid', 'http://192.0.2.1:3210'])(
  'local identity rejects remote backend %s',
  (url) => {
    expect(() => validateLocalConfig({ ...valid, CONVEX_SELF_HOSTED_URL: url })).toThrow(
      /loopback/,
    );
  },
);
test('local setup rejects production identity, deploy selection and provider URL credentials', () => {
  expect(() => validateLocalConfig({ ...valid, TTOWN_ENV: 'production' })).toThrow(/development/);
  expect(() => validateLocalConfig({ ...valid, CONVEX_DEPLOY_KEY: 'synthetic' })).toThrow(/cloud/);
  expect(() =>
    validateLocalConfig({ ...valid, LLM_API_URL: 'https://key@provider.example.invalid' }),
  ).toThrow(/provider root/);
  expect(() =>
    validateLocalConfig({ ...valid, LLM_API_URL: 'https://provider.example.invalid/v1' }),
  ).toThrow(/without credentials or \/v1/);
});
test('local setup validates scoped project names and ports', () => {
  expect(() => validateLocalConfig({ ...valid, TTOWN_COMPOSE_PROJECT: '../existing' })).toThrow(
    /project/i,
  );
  expect(() => validateLocalConfig({ ...valid, PORT: '22' })).toThrow(/PORT/);
  expect(() =>
    validateLocalConfig({ ...valid, TTOWN_COMPOSE_PROJECT: 'ttown-fictional', PORT: '3440' }),
  ).not.toThrow();
});
test('dotenv parsing and literal updates preserve key punctuation', () => {
  expect(parseEnvText('KEY="synthetic value"').get('KEY')).toBe('synthetic value');
  expect(writeEnvValue('KEY=old\n', 'KEY', 'a$&b')).toBe('KEY=a$&b\n');
  expect(writeEnvValue('A=1\n', 'KEY', 'value')).toBe('A=1\nKEY=value\n');
});
test('admin key extraction accepts labeled forms and rejects noisy output', () => {
  const key = 'instance_name|synthetic_private_key_0123456789';
  expect(extractAdminKey('Admin key: ' + key)).toBe(key);
  expect(extractAdminKey('Admin key:\n' + key)).toBe(key);
  expect(() => extractAdminKey('unexpected output\n' + key)).toThrow(/generation failed/);
});
test('local tools cannot inherit a cloud deployment selection', () => {
  const before = process.env.CONVEX_DEPLOYMENT;
  process.env.CONVEX_DEPLOYMENT = 'synthetic-cloud';
  try {
    expect(localToolEnv(valid).CONVEX_DEPLOYMENT).toBeUndefined();
  } finally {
    if (before === undefined) delete process.env.CONVEX_DEPLOYMENT;
    else process.env.CONVEX_DEPLOYMENT = before;
  }
});
