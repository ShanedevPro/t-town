const ignoredTerms = new Set(
  'the a an is are was were i you my your we our me what which how did do does about please remember previous earlier last chat conversation proposal issue campus now current latest 我们 你们 什么 最近 现在 校园 议题 提案 上次 记得 学校 聊过'.split(
    ' ',
  ),
);

/** Small, deterministic retrieval over a bounded set of records; no generated memories. */
export function contextTerms(query: string): string[] {
  const chunks = query.toLowerCase().match(/[a-z0-9]{2,}|[\u3400-\u9fff]+/g) ?? [];
  const terms = chunks.flatMap((chunk) => {
    if (!/[\u3400-\u9fff]/.test(chunk)) return [chunk.replace(/(?:ing|ed|s)$/, '')];
    if (chunk.length < 2) return [];
    return Array.from({ length: chunk.length - 1 }, (_, index) => chunk.slice(index, index + 2));
  });
  return [...new Set(terms)]
    .filter((term) => term.length > 1 && !ignoredTerms.has(term))
    .slice(0, 40);
}

export function contextRelevance(text: string, terms: string[]): number {
  const normalized = text.toLowerCase();
  return terms.reduce((score, term) => score + (normalized.includes(term) ? term.length : 0), 0);
}
