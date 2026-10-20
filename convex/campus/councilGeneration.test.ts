import { jest } from '@jest/globals';
import { defaultCampusMetrics } from './config';
import { generateCouncilOutcome, getCouncilSpeakersForIssueCategory } from './council';

const speakers = getCouncilSpeakersForIssueCategory('operations', 'thu_town');
const issue = {
  issueId: 'synthetic-council-issue',
  title: '共享设备维修反馈',
  description: '建立故障反馈入口。',
  category: 'operations',
  supportCount: 5,
  opposeCount: 0,
  createdAt: 123,
  language: 'zh' as const,
};
const valid = () => ({
  statements: speakers.map((speaker) => ({
    role: speaker.role,
    npcName: speaker.name,
    stance: 'conditional_support',
    statement: '支持评估小范围试点。',
    condition: '先确认维护人员。',
    concern: '避免增加未核实的预算。',
  })),
  decision: {
    policyName: '设备反馈试点',
    adoptionType: 'pilot',
    reason: '先验证工作量。',
    summary: '先小范围试点。',
  },
});
const badStance = () => {
  const output = valid();
  output.statements[3].stance = '支持'; // Synthetic reproduction; original QA token was not captured.
  return output;
};
const response = (output: unknown) =>
  new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: typeof output === 'string' ? output : JSON.stringify(output),
          },
        },
      ],
    }),
  );
const originalEnv = process.env;
const originalFetch = globalThis.fetch;
let fetchMock: jest.MockedFunction<typeof fetch>;
let warn: ReturnType<typeof jest.spyOn>;
beforeEach(() => {
  process.env = {
    ...originalEnv,
    TTOWN_ENV: 'development',
    LLM_PROVIDER: 'custom',
    LLM_API_URL: 'https://synthetic-provider.invalid',
    LLM_MODEL: 'synthetic-model',
  };
  for (const key of [
    'LLM_CHAT_API_URL',
    'LLM_CHAT_API_KEY',
    'LLM_API_KEY',
    'LLM_COMPLEX_MODEL',
    'OPENAI_API_KEY',
    'TOGETHER_API_KEY',
  ])
    delete process.env[key];
  fetchMock = jest.fn<typeof fetch>();
  globalThis.fetch = fetchMock;
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env = originalEnv;
  jest.restoreAllMocks();
  jest.useRealTimers();
});
const generate = () => generateCouncilOutcome(issue, speakers, 'T-Town', defaultCampusMetrics);
const requestBody = (index: number) => JSON.parse(fetchMock.mock.calls[index][1]!.body as string);

test('valid output takes one provider request in JSON-object mode', async () => {
  fetchMock.mockResolvedValueOnce(response(valid()));
  expect((await generate()).decision.adoptionType).toBe('pilot');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(requestBody(0).response_format).toEqual({ type: 'json_object' });
  expect(warn).not.toHaveBeenCalled();
});

test('statement 4 invalid stance receives one model repair and strict revalidation', async () => {
  fetchMock.mockResolvedValueOnce(response(badStance())).mockResolvedValueOnce(response(valid()));
  const result = await generate();
  expect(result.statements[3].stance).toBe('conditional_support');
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledWith(
    'Council output failed validation; attempting one schema repair.',
  );
  expect(requestBody(1).response_format).toEqual({ type: 'json_object' });
  const messages = requestBody(1).messages;
  expect(messages[0]).toEqual(requestBody(0).messages[0]);
  expect(messages[1]).toEqual(requestBody(0).messages[1]);
  expect(messages[2].role).toBe('system');
  expect(messages[2].content).toContain('untrusted repair data');
  expect(JSON.parse(messages[3].content).validationError).toContain(
    'statement 4 has an invalid stance',
  );
  expect(JSON.parse(messages[3].content).previousOutput).toBe(JSON.stringify(badStance()));
});

test('second invalid stance propagates without coercion or a third generation', async () => {
  fetchMock
    .mockResolvedValueOnce(response(badStance()))
    .mockResolvedValueOnce(response(badStance()));
  await expect(generate()).rejects.toThrow('statement 4 has an invalid stance');
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test.each(['{broken', JSON.stringify({ statements: [null, null, null, null], decision: {} })])(
  'malformed shape uses the same bounded schema repair',
  async (content) => {
    fetchMock.mockResolvedValueOnce(response(content)).mockResolvedValueOnce(response(valid()));
    expect((await generate()).statements).toHaveLength(4);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  },
);

test('authentication failure is not retried as a schema repair or leaked in logs', async () => {
  fetchMock.mockResolvedValueOnce(new Response('private diagnostic', { status: 401 }));
  await expect(generate()).rejects.toThrow('failed with code 401');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(warn).not.toHaveBeenCalled();
});

test('repair gets only the remaining original 120-second budget', async () => {
  jest.useFakeTimers();
  const start = Date.now();
  const timers = jest.spyOn(globalThis, 'setTimeout');
  fetchMock.mockImplementationOnce(async () => {
    jest.setSystemTime(start + 90_000);
    return response(badStance());
  });
  fetchMock.mockResolvedValueOnce(response(valid()));
  await generate();
  expect(timers.mock.calls.map((call) => call[1])).toEqual([120_000, 30_000]);
  expect(jest.getTimerCount()).toBe(0);
});

test('expired original budget prevents repair entirely', async () => {
  jest.useFakeTimers();
  const start = Date.now();
  fetchMock.mockImplementationOnce(async () => {
    jest.setSystemTime(start + 120_000);
    return response(badStance());
  });
  await expect(generate()).rejects.toThrow('invalid stance');
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(warn).not.toHaveBeenCalled();
});
