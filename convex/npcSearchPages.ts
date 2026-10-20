'use node';
import { v } from 'convex/values';
import { internalAction } from './_generated/server';
import { fetchSearchPages } from './campus/npcSearchPageFetch';
import { validatePublicNpcQuery } from './campus/npcSearch';
/** Only the server search path supplies URLs from completed search provenance. */
export const read = internalAction({
  args: { urls: v.array(v.string()), query: v.optional(v.string()) },
  handler: async (_ctx, { urls, query }) => {
    if (urls.length > 3) throw new Error('At most three source pages.');
    return await fetchSearchPages(urls, query ? validatePublicNpcQuery(query) : '');
  },
});
