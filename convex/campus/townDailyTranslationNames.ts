/** Keep disclosed game identifiers outside the translator's discretion. No private IDs enter prompts. */
export function translationNames(names: string[]) {
  const ordered = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  // Tokens must not collide with legal player nicknames, including token-like names.
  let prefix = '__TOWN_STUDENT_';
  while (ordered.some((name) => name.includes(prefix))) prefix += 'V_';
  const entries = ordered.map((name, i) => ({ name, token: `${prefix}${i}__` }));
  const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = ordered.length
    ? new RegExp(
        ordered
          .map(
            (name) =>
              `${/^[a-z0-9]/i.test(name) ? '(?<![\\p{Script=Latin}\\p{N}_])' : ''}${escape(name)}${/[a-z0-9]$/i.test(name) ? '(?![\\p{Script=Latin}\\p{N}_])' : ''}`,
          )
          .join('|'),
        'gu',
      )
    : null;
  const mask = (text: string) =>
    pattern ? text.replace(pattern, (name) => entries.find((e) => e.name === name)!.token) : text;
  const tokens = entries.map((entry) => escape(entry.token)).join('|');
  const compatibilityPattern = tokens
    ? new RegExp(`${tokens}|${pattern?.source ?? '(?!)'}`, 'gu')
    : null;
  const restore = (original: string, translated: string) => {
    const expected = mask(original),
      // Preserve generated tokens before masking older responses with literal names.
      candidate = compatibilityPattern
        ? translated.replace(
            compatibilityPattern,
            (text) =>
              entries.find((e) => e.token === text)?.token ??
              entries.find((e) => e.name === text)!.token,
          )
        : translated;
    for (const { token } of entries) {
      if (expected.split(token).length !== candidate.split(token).length)
        throw new Error('TOWN_DAILY_TRANSLATION_NICKNAME');
    }
    const result = candidate.replace(/__TOWN_STUDENT_(?:V_)*\d+__/g, (token) => {
      const entry = entries.find((e) => e.token === token);
      if (!entry) throw new Error('TOWN_DAILY_TRANSLATION_NICKNAME');
      return entry.name;
    });
    return result;
  };
  function protect<T>(value: T): T {
    if (typeof value === 'string') return mask(value) as T;
    if (Array.isArray(value)) return value.map(protect) as T;
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, protect(v)])) as T;
    return value;
  }
  function restorePairs<T>(value: T): T {
    if (!value || typeof value !== 'object') return value;
    if (Array.isArray(value)) return value.map(restorePairs) as T;
    const pair = value as { zh?: unknown; en?: unknown };
    if (typeof pair.zh === 'string' && typeof pair.en === 'string')
      return { ...value, en: restore(pair.zh, pair.en) };
    const zh = pair.zh,
      en = pair.en;
    if (Array.isArray(zh) && Array.isArray(en))
      return { ...value, en: en.map((text, i) => restore(zh[i], text)) };
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, restorePairs(v)])) as T;
  }
  return { protect, restorePairs };
}

/** Chinese game identifiers may remain; English prose and resident names must be translated. */
export function assertEnglishDailyText(input: unknown, studentNicknames: string[]) {
  const { protect } = translationNames(studentNicknames);
  const inspect = (value: unknown, depth: number) => {
    if (depth > 8) throw new Error('TOWN_DAILY_KEYS');
    if (Array.isArray(value)) {
      for (const item of value) inspect(item, depth + 1);
    } else if (value && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        if (key === 'en') {
          const texts = Array.isArray(item) ? item : [item];
          for (const text of texts)
            if (typeof text === 'string' && /\p{Script=Han}/u.test(protect(text)))
              throw new Error('TOWN_DAILY_TRANSLATION_LANGUAGE');
        } else inspect(item, depth + 1);
      }
    }
  };
  inspect(input, 0);
}
