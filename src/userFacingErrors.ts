import { reportFrontendError } from './monitoring';

export type UserFacingErrorLanguage = 'en' | 'zh';

export type SafeUserFacingErrorCode =
  | 'CAMPUS_CLIENT_REFRESH_REQUIRED'
  | 'FEATURE_RETIRED'
  | 'TOWN_CHAT_DISCLOSURE_REQUIRED'
  | 'TOWN_CHAT_DISCLOSURE_VERSION'
  | 'CHARACTER_RETIRED'
  | 'PROFILE_REQUIRED'
  | 'WORLD_MAINTENANCE'
  | 'WORLD_FULL'
  | 'WORLD_NO_SPAWN'
  | 'NPC_APPROACH_UNREACHABLE'
  | 'ALREADY_JOINED'
  | 'QUERY_WAIT_TIMEOUT'
  | 'INPUT_DELAYED'
  | 'ai_timeout'
  | 'ai_unavailable'
  | 'ai_invalid_response'
  | 'ai_failed'
  | 'conversation_ended'
  | 'AUTH_REQUIRED'
  | 'ACCOUNT_ALREADY_REGISTERED'
  | 'ACCOUNT_NOT_REGISTERED'
  | 'ACCOUNT_REVOKED'
  | 'BETA_CAPACITY_FULL'
  | 'BETA_CAPACITY_REVIEW_REQUIRED'
  | 'REGISTRATION_EMAIL_UNAPPROVED'
  | 'REGISTRATION_SCHOOL_MISMATCH'
  | 'CAMPUS_FORBIDDEN'
  | 'ISSUE_LIMIT'
  | 'DRAFT_LIMIT'
  | 'CHAT_LIMIT'
  | 'MESSAGE_TOO_LONG'
  | 'REPLY_PENDING'
  | 'CONVERSATION_ENDED'
  | 'MOVE_CLOSER'
  | 'ISSUE_SOURCE_REQUIRED'
  | 'ISSUE_IDEA_REQUIRED'
  | 'ISSUE_UNAVAILABLE'
  | 'ALREADY_VOTED'
  | 'ADMIN_REQUIRED'
  | 'REASON_REQUIRED';

export type UserFacingError = {
  code: SafeUserFacingErrorCode | 'UNKNOWN';
  message: string;
  source: 'structured' | 'allowlisted' | 'fallback';
};

export type UserFacingErrorOptions = {
  fallback: string;
  language?: string;
};

type LocalizedMessage = {
  en: string;
  zh: string;
};

const SAFE_CODE_MESSAGES: Record<SafeUserFacingErrorCode, LocalizedMessage> = {
  BETA_CAPACITY_FULL: {
    en: 'All beta places are currently allocated. Your account remains registered; please wait for more places.',
    zh: '内测名额暂时已满。账号已注册，请等待更多名额开放。',
  },
  BETA_CAPACITY_REVIEW_REQUIRED: {
    en: 'New activations are temporarily unavailable. Your account remains registered; please try again later.',
    zh: '暂时无法激活。账号已注册，请稍后再试。',
  },
  CAMPUS_CLIENT_REFRESH_REQUIRED: {
    en: 'Campus exploration has been updated. Refresh this page to continue.',
    zh: '校园探索已更新，请刷新页面后继续。',
  },
  CHARACTER_RETIRED: {
    en: 'This character is no longer available. Reopen Contacts.',
    zh: '此角色已离开，请重新打开通讯录。',
  },
  TOWN_CHAT_DISCLOSURE_REQUIRED: {
    en: 'Please read and accept the Night Chat notice before sending a message.',
    zh: '请先阅读并确认夜谈说明，再发送消息。',
  },
  TOWN_CHAT_DISCLOSURE_VERSION: {
    en: 'The Night Chat notice has changed. Please refresh and review it.',
    zh: '夜谈说明已更新，请刷新后重新阅读。',
  },
  FEATURE_RETIRED: {
    en: 'This feature has been retired. Please refresh the page.',
    zh: '此功能已下线，请刷新页面。',
  },
  PROFILE_REQUIRED: {
    en: 'Finish your campus profile first.',
    zh: '需要先完成校园档案。',
  },
  WORLD_MAINTENANCE: {
    en: 'This campus is under maintenance.',
    zh: '校园正在维护中。',
  },
  WORLD_FULL: {
    en: 'This campus already has 8 people online. Try again after someone leaves.',
    zh: '这个校园已有 8 人在线，请等待有人离开后重试。',
  },
  WORLD_NO_SPAWN: {
    en: 'No reachable place is available for your character.',
    zh: '暂时没有可供角色进入的可达位置。',
  },
  NPC_APPROACH_UNREACHABLE: {
    en: 'No reachable place was found beside this NPC.',
    zh: 'NPC 身边没有可到达的位置。',
  },
  ALREADY_JOINED: {
    en: 'You have already entered this campus.',
    zh: '你已经进入这个校园。',
  },
  QUERY_WAIT_TIMEOUT: {
    en: 'The campus is responding slowly. Check the current status before retrying.',
    zh: '校园响应较慢，请先检查当前状态再重试。',
  },
  INPUT_DELAYED: {
    en: 'The original request is still processing. Check its status before retrying.',
    zh: '原请求仍在处理中，请先检查进度，不要重复提交。',
  },
  ai_timeout: {
    en: 'The AI response took too long. Please try again.',
    zh: 'AI 响应时间过长，请重试。',
  },
  ai_unavailable: {
    en: 'The AI service is temporarily unavailable. Please try again.',
    zh: 'AI 服务暂时不可用，请重试。',
  },
  ai_invalid_response: {
    en: 'The AI returned an invalid response. Please try again.',
    zh: 'AI 返回内容无效，请重试。',
  },
  ai_failed: {
    en: 'The AI response could not be generated. Please try again.',
    zh: '暂时无法生成 AI 回复，请重试。',
  },
  conversation_ended: {
    en: 'This conversation ended before the NPC replied.',
    zh: 'NPC 回复前，这段对话已经结束。',
  },
  AUTH_REQUIRED: {
    en: 'Sign in with your verified school account to continue.',
    zh: '请使用已验证的校园账号登录后继续。',
  },
  ACCOUNT_ALREADY_REGISTERED: {
    en: 'This email is already registered. Please log in.',
    zh: '该邮箱已注册，请登录。',
  },
  ACCOUNT_NOT_REGISTERED: {
    en: 'No account is registered with this email. Please register first.',
    zh: '该邮箱尚未注册，请先创建账号。',
  },
  ACCOUNT_REVOKED: {
    en: 'Access to this account has been revoked.',
    zh: '此账号的访问权限已被撤销。',
  },
  REGISTRATION_EMAIL_UNAPPROVED: {
    en: 'This school email is not approved. Report an issue for review.',
    zh: '该学校邮箱尚未通过审核，请反馈问题以便核实。',
  },
  REGISTRATION_SCHOOL_MISMATCH: {
    en: 'The selected school does not match this email. Please check your selection.',
    zh: '所选学校与邮箱不匹配，请检查学校选择。',
  },
  CAMPUS_FORBIDDEN: {
    en: 'This account cannot access the selected campus.',
    zh: '当前账号无法进入所选校园。',
  },
  ISSUE_LIMIT: {
    en: 'Today’s issue publishing limit has been reached.',
    zh: '今天发布议题的次数已用完。',
  },
  DRAFT_LIMIT: {
    en: 'Today’s issue drafting limit has been reached.',
    zh: '今天整理议题的次数已用完。',
  },
  CHAT_LIMIT: {
    en: 'Today’s NPC chat limit has been reached.',
    zh: '今天和 NPC 聊天的次数已用完。',
  },
  MESSAGE_TOO_LONG: {
    en: 'Messages must be 800 characters or fewer.',
    zh: '消息不能超过 800 个字符。',
  },
  REPLY_PENDING: {
    en: 'The NPC is still thinking. Wait a moment, then retry.',
    zh: 'NPC 仍在思考，请稍等片刻后重试。',
  },
  CONVERSATION_ENDED: {
    en: 'This conversation has ended.',
    zh: '这段对话已经结束。',
  },
  MOVE_CLOSER: {
    en: 'Move closer to the NPC before starting a conversation.',
    zh: '请先走近 NPC，再开始对话。',
  },
  ISSUE_SOURCE_REQUIRED: {
    en: 'Complete an NPC conversation before publishing this issue.',
    zh: '请先完成一段 NPC 对话，再发布议题。',
  },
  ISSUE_IDEA_REQUIRED: {
    en: 'There is no concrete suggestion to draft yet. Keep chatting, or write an idea on the issue board.',
    zh: '这段对话还没有明确的改善建议。可以继续聊，或到议题页自己填写。',
  },
  ISSUE_UNAVAILABLE: {
    en: 'This issue is no longer available.',
    zh: '这个议题目前不可用。',
  },
  ALREADY_VOTED: {
    en: 'You have already voted on this issue.',
    zh: '你已经对这个议题投过票。',
  },
  ADMIN_REQUIRED: {
    en: 'Administrator access is required.',
    zh: '需要管理员权限。',
  },
  REASON_REQUIRED: {
    en: 'Enter a reason before hiding this issue.',
    zh: '隐藏议题前需要填写原因。',
  },
};

const ALLOWLISTED_BUSINESS_ERRORS = new Map<string, SafeUserFacingErrorCode>([
  ['Sign in before continuing.', 'AUTH_REQUIRED'],
  ['Sign in with a verified school email.', 'AUTH_REQUIRED'],
  ['Verify your education email before continuing.', 'AUTH_REQUIRED'],
  ['Account access has been revoked.', 'ACCOUNT_REVOKED'],
  ['Use a verified Tsinghua email to enter T-Town.', 'CAMPUS_FORBIDDEN'],
  ['This world belongs to another university.', 'CAMPUS_FORBIDDEN'],
  ['This campus world is paused for maintenance.', 'WORLD_MAINTENANCE'],
  ['Create your student profile before joining the town.', 'PROFILE_REQUIRED'],
  ['You are already in this game.', 'ALREADY_JOINED'],
  ['Failed to find a free position.', 'WORLD_NO_SPAWN'],
  ['Daily issue limit reached.', 'ISSUE_LIMIT'],
  ['Daily draft limit reached.', 'DRAFT_LIMIT'],
  ['No concrete student suggestion to draft.', 'ISSUE_IDEA_REQUIRED'],
  ['Daily chat limit reached.', 'CHAT_LIMIT'],
  ['Message must be 800 characters or fewer.', 'MESSAGE_TOO_LONG'],
  ['Please wait for the current NPC reply.', 'REPLY_PENDING'],
  ['This conversation has ended.', 'CONVERSATION_ENDED'],
  ['Move closer to the NPC before starting a conversation.', 'MOVE_CLOSER'],
  ['End the conversation before publishing its issue.', 'ISSUE_SOURCE_REQUIRED'],
  [
    'Complete at least one exchange before publishing this conversation as an issue.',
    'ISSUE_SOURCE_REQUIRED',
  ],
  ['Create a student profile before posting an issue.', 'PROFILE_REQUIRED'],
  ['Create a student profile before voting.', 'PROFILE_REQUIRED'],
  ['Conversation not found.', 'ISSUE_SOURCE_REQUIRED'],
  ['Issue not found.', 'ISSUE_UNAVAILABLE'],
  ['This issue is no longer active.', 'ISSUE_UNAVAILABLE'],
  ['This issue is not available for voting.', 'ISSUE_UNAVAILABLE'],
  ['You have already voted.', 'ALREADY_VOTED'],
  ['Admin access required.', 'ADMIN_REQUIRED'],
  ['Reason is required.', 'REASON_REQUIRED'],
]);

const UNSAFE_ERROR_WRAPPER =
  /\[CONVEX\b|\bRequest ID\b|\bCalled by client\b|\bUncaught (?:Convex)?Error\b/i;

export function toUserFacingError(
  error: unknown,
  options: UserFacingErrorOptions,
): UserFacingError {
  const language = normalizeLanguage(options.language);
  const structuredCode = readStructuredCode(error);
  if (structuredCode) {
    return {
      code: structuredCode,
      message: SAFE_CODE_MESSAGES[structuredCode][language],
      source: 'structured',
    };
  }

  const allowlistedCode = readAllowlistedBusinessError(error);
  if (allowlistedCode) {
    return {
      code: allowlistedCode,
      message: SAFE_CODE_MESSAGES[allowlistedCode][language],
      source: 'allowlisted',
    };
  }

  return {
    code: 'UNKNOWN',
    message: safeFallback(options.fallback, language),
    source: 'fallback',
  };
}

export function logDevelopmentError(scope: string, error: unknown) {
  if (import.meta.env.DEV) {
    console.error(`[T-Town:${scope}]`, error);
  }
  reportFrontendError(scope, error);
}

function readStructuredCode(error: unknown): SafeUserFacingErrorCode | undefined {
  if (!isRecord(error)) {
    return undefined;
  }
  const directCode = readSafeCode(error.code);
  if (directCode) {
    return directCode;
  }
  if (isRecord(error.data)) {
    const nestedCode = readSafeCode(error.data.code);
    if (nestedCode) {
      return nestedCode;
    }
  }
  return typeof error.message === 'string' ? readSafeCodeFromMessage(error.message) : undefined;
}

function readSafeCodeFromMessage(message: string) {
  if (!/^\[CONVEX [A-Z]\([^)]+\)\][\s\S]*Called by client\s*$/i.test(message)) {
    return undefined;
  }
  const match = message.match(/\bcode\b["']?\s*[:=]\s*["']([A-Za-z0-9_]+)["']/);
  return readSafeCode(match?.[1]);
}

function readAllowlistedBusinessError(error: unknown): SafeUserFacingErrorCode | undefined {
  if (!isRecord(error) || typeof error.data !== 'string') {
    return undefined;
  }
  if (UNSAFE_ERROR_WRAPPER.test(error.data)) {
    return undefined;
  }
  return ALLOWLISTED_BUSINESS_ERRORS.get(error.data);
}

function readSafeCode(code: unknown): SafeUserFacingErrorCode | undefined {
  if (typeof code !== 'string') {
    return undefined;
  }
  return Object.prototype.hasOwnProperty.call(SAFE_CODE_MESSAGES, code)
    ? (code as SafeUserFacingErrorCode)
    : undefined;
}

function safeFallback(fallback: string, language: UserFacingErrorLanguage) {
  const normalized = fallback.trim();
  if (normalized && !UNSAFE_ERROR_WRAPPER.test(normalized)) {
    return normalized;
  }
  return language === 'zh'
    ? '暂时无法完成这个操作，请重试。'
    : 'Unable to complete this action. Please try again.';
}

function normalizeLanguage(language?: string): UserFacingErrorLanguage {
  return language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
