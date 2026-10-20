// Only exact known business failures may cross from the server into the admin UI.
const messages: Record<string, [string, string]> = {
  'This entry changed. Reload before saving.': [
    '此条目已更新，请重新载入后再保存。',
    'This entry changed. Reload before saving.',
  ],
  'Settings changed. Reload before saving.': [
    '设置已更新，请重新载入后再保存。',
    'Settings changed. Reload before saving.',
  ],
  'Enter a valid email address.': ['请填写有效的邮箱地址。', 'Enter a valid email address.'],
  'Enter a short group name in both languages.': [
    '请填写简短的中英文群名称。',
    'Enter a short group name in both languages.',
  ],
  'Invalid QR expiry time.': ['请填写有效的二维码到期时间。', 'Enter a valid QR expiry time.'],
  'Invalid QR image.': ['二维码图片无效，请重新上传。', 'The QR image is invalid. Upload another.'],
  'QR image must be 4 MB or smaller.': [
    '二维码图片不能超过 4 MB。',
    'QR image must be 4 MB or smaller.',
  ],
  'Use a complete, static PNG, JPEG or WebP QR image.': [
    '请使用完整、静态的 PNG、JPEG 或 WebP 二维码图片。',
    'Use a complete, static PNG, JPEG or WebP QR image.',
  ],
  'Use a PNG, JPEG or WebP logo up to 2 MB.': [
    '请使用不超过 2 MB 的 PNG、JPEG 或 WebP Logo。',
    'Use a PNG, JPEG or WebP logo up to 2 MB.',
  ],
  'Choose one logo.': ['请选择一个 Logo。', 'Choose one logo.'],
  'Invalid logo.': ['此 Logo 无效，请重新选择。', 'This logo is invalid. Choose another.'],
  'Invalid partner poster.': [
    '此海报无效，请重新选择。',
    'This poster is invalid. Choose another.',
  ],
  'An HTTPS website is required.': [
    '请填写有效的 HTTPS 网站地址。',
    'Enter a valid HTTPS website.',
  ],
  'The display period has already ended.': [
    '展示时间已结束，请更新展示时间。',
    'The display period ended. Update the schedule.',
  ],
  'Use Hide to remove a published entry.': [
    '请使用“隐藏”移除已发布条目。',
    'Use Hide to remove a published entry.',
  ],
  'The board supports up to 100 entries.': [
    '黑板最多支持 100 个条目。',
    'The board supports up to 100 entries.',
  ],
  'Entry not found.': [
    '此条目已不存在，请重新载入。',
    'This entry is unavailable. Reload the board.',
  ],
};
export function boardAdminError(error: unknown, zh: boolean) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : undefined;
  const detail =
    typeof data === 'string'
      ? data
      : error instanceof Error
        ? (error.message.match(/Uncaught ConvexError: ([^\n]+)/u)?.[1] ?? error.message)
        : '';
  return {
    message:
      messages[detail]?.[zh ? 0 : 1] ??
      (zh ? '操作失败，请重试。' : 'Unable to save. Please try again.'),
    stale:
      detail === 'This entry changed. Reload before saving.' ||
      detail === 'Settings changed. Reload before saving.',
  };
}
