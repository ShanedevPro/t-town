import { validatePublicNpcQuery } from './npcSearch';

const VISITOR_TERMS = /访客|参观|入馆|校外读者|\bvisitors?\b/i;
const LIBRARY_TERMS = /图书馆|\blibrar(?:y|ies)\b/i;
const ADMISSION_PLACE_TERMS = /图书馆|博物馆|\blibrar(?:y|ies)\b|\bmuseums?\b/i;
const VISITOR_SUFFIX = ' visitor admission regulations 访客 参观 入馆';

/** Add only public retrieval vocabulary; never truncate the validated topic or invent a URL. */
export function buildPublicNpcSearchQuery(query: string): string {
  const publicQuery = validatePublicNpcQuery(query);
  if (publicQuery === '清华大学图书馆 参观接待') return publicQuery;
  const visitorTopic =
    VISITOR_TERMS.test(publicQuery) ||
    (/\badmission\b/i.test(publicQuery) && ADMISSION_PLACE_TERMS.test(publicQuery));
  if (!visitorTopic) return publicQuery;

  // A generic English request can become an overconstrained mixed-language
  // search. Compact only this fully recognized topic; unknown qualifiers stay
  // in the original query below (dates, accessibility, documents, etc.).
  const unrecognized = publicQuery
    .replace(/tsinghua(?:\s+university)?/gi, '')
    .replace(
      /清华大学|图书馆|官方网站|网站|官方|搜索|查找|访客|服务|说明|参观|入馆|接待|管理办法|规定|的|上|请/g,
      '',
    )
    .replace(/\blibrary\b/gi, '')
    .replace(
      /\b(?:search|find|official|pages?|for|visitor|visitors|service|services|information|admission|regulations|rules|the|on|about)\b/gi,
      '',
    )
    .replace(/[\p{P}\p{Z}\s]/gu, '');
  if (
    /(?:\btsinghua\b|清华大学)/i.test(publicQuery) &&
    LIBRARY_TERMS.test(publicQuery) &&
    !unrecognized
  )
    return '清华大学图书馆 参观接待';

  const suffix = VISITOR_SUFFIX + (LIBRARY_TERMS.test(publicQuery) ? ' 校外读者' : '');
  if (publicQuery.endsWith(suffix) || publicQuery.length + suffix.length > 240) return publicQuery;
  return validatePublicNpcQuery(publicQuery + suffix);
}
