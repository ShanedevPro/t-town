import { internalMutation } from './_generated/server';

/** Resets only the named, fictional localhost review dataset for repeatable browser QA. */
export const resetPreviewInteractions = internalMutation({
  args: {},
  handler: async (ctx) => {
    const primary = 'simulated:signal-review@mails.tsinghua.edu.cn';
    if (
      process.env.TTOWN_ENV !== 'development' ||
      process.env.TTOWN_ALLOW_SIMULATED_IDENTITY !== 'true' ||
      process.env.TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER !== primary
    ) {
      throw new Error('Available only in the isolated Signal Station review deployment.');
    }
    const people = new Set(
      ['signal-review', 'signal-mumu', 'signal-zhou', 'signal-man'].map(
        (id) => `simulated:${id}@mails.tsinghua.edu.cn`,
      ),
    );
    let removedThreads = 0;
    for (const token of people) {
      const threads = await ctx.db
        .query('campusSocialThreads')
        .withIndex('byRequester', (q) => q.eq('requesterTokenIdentifier', token))
        .collect();
      for (const thread of threads) {
        if (!people.has(thread.ownerTokenIdentifier)) continue;
        for (const message of await ctx.db
          .query('campusSocialMessages')
          .withIndex('byThreadCreatedAt', (q) => q.eq('threadId', thread._id))
          .collect())
          await ctx.db.delete(message._id);
        await ctx.db.delete(thread._id);
        removedThreads++;
      }
      for (const skip of await ctx.db
        .query('campusSocialSkips')
        .withIndex('byActorCreated', (q) => q.eq('actorTokenIdentifier', token))
        .collect()) {
        if (people.has(skip.targetTokenIdentifier)) await ctx.db.delete(skip._id);
      }
      for (const limit of await ctx.db
        .query('campusSocialDailyLimits')
        .withIndex('byTokenIdentifier', (q) => q.eq('tokenIdentifier', token))
        .collect())
        await ctx.db.delete(limit._id);
    }
    return { removedThreads };
  },
});
