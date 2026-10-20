'use node';

import DmClient, { SingleSendMailRequest } from '@alicloud/dm20151123';
import { $OpenApiUtil } from '@alicloud/openapi-core';

export type AliyunDirectMailConfig = {
  accessKeyId: string;
  accessKeySecret: string;
  accountName: string;
  endpoint: string;
};

export type AliyunDirectMailMessage = {
  recipient: string;
  subject: string;
  htmlBody?: string;
  textBody?: string;
};

export type AliyunDirectMailClient = {
  singleSendMail(request: SingleSendMailRequest): Promise<{ body?: { envId?: string } }>;
};

export async function sendAliyunDirectMail(
  config: AliyunDirectMailConfig,
  message: AliyunDirectMailMessage,
  createClient: (config: AliyunDirectMailConfig) => AliyunDirectMailClient = createDirectMailClient,
) {
  const request = new SingleSendMailRequest({
    accountName: config.accountName,
    fromAlias: 'T-Town',
    addressType: 1,
    replyToAddress: false,
    toAddress: message.recipient,
    subject: message.subject,
    ...(message.htmlBody ? { htmlBody: message.htmlBody } : { textBody: message.textBody }),
  });
  const response = await createClient(config).singleSendMail(request);
  const envId = response.body?.envId;
  if (!envId || envId.length > 256 || !/^[A-Za-z0-9_.:-]+$/.test(envId)) {
    const error = new Error('DirectMail response did not include a safe EnvId.') as Error & {
      code?: string;
    };
    error.code = 'MISSING_ENV_ID';
    throw error;
  }
  return envId;
}

export function createDirectMailClient(config: AliyunDirectMailConfig) {
  const openApiConfig = new $OpenApiUtil.Config({
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
    endpoint: config.endpoint,
    protocol: 'HTTPS',
    connectTimeout: 5_000,
    readTimeout: 10_000,
  });
  const ClientConstructor = resolveDmClientConstructor(DmClient);
  return new ClientConstructor(openApiConfig);
}

export function resolveDmClientConstructor(candidate: typeof DmClient) {
  if (typeof candidate === 'function') return candidate;
  const nestedDefault = (candidate as unknown as { default?: typeof DmClient }).default;
  if (typeof nestedDefault === 'function') return nestedDefault;
  const error = new Error('DirectMail SDK client constructor is unavailable.') as Error & {
    code: string;
  };
  error.code = 'SDK_CLIENT_CONSTRUCTOR_UNAVAILABLE';
  throw error;
}
