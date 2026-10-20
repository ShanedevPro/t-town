import { convexTest } from 'convex-test';
import { makeFunctionReference } from 'convex/server';
import schema from './schema';
import { api, internal } from './_generated/api';
import { assertLocalStarterEnvironment, starterPrefix } from './localStarterResidents';
import { assertSimulatedIdentityBinding } from './campus/simulatedIdentity';
const modules = {
  './_generated/server.js': () => import('./_generated/server.js'),
  './localStarterResidents.ts': () => import('./localStarterResidents'),
  './schoolRegistry.ts': () => import('./schoolRegistry'),
  './betaAccess.ts': () => import('./betaAccess'),
  './campusEntry.ts': () => import('./campusEntry'),
  './campusDiscovery.ts': () => import('./campusDiscovery'),
  './campusForum.ts': () => import('./campusForum'),
};
const ref = (name: string) => makeFunctionReference<any>(`localStarterResidents:${name}`);
const saved = {...process.env};
beforeEach(()=> Object.assign(process.env,{TTOWN_ENV:'development',TTOWN_ALLOW_SIMULATED_IDENTITY:'true',TTOWN_STARTER_RESIDENTS_ENABLED:'true',TTOWN_STARTER_PREVIEW_GENERATION:'starter-test',TTOWN_LOCAL_PREVIEW_GENERATION:'',TTOWN_ADMIN_EMAILS:'admin@operator.test'}));
afterAll(()=> {process.env=saved;});
const actor = (token: string,email: string) => ({subject:token,tokenIdentifier:token,email,emailVerified:true});
async function setup() {
  const t=convexTest(schema,modules);
  await t.mutation(internal.schoolRegistry.importReviewedRegistry,{});
  const domains=await t.mutation(ref('prepareDomains'),{generation:'starter-test'});
  const admin=t.withIdentity(actor('administrator','admin@operator.test'));
  return {t,domains,admin};
}
async function resident(set: Awaited<ReturnType<typeof setup>>,key:string,schoolId:string) {
  const token=starterPrefix('starter-test')+key;
  const email=`${key}@${set.domains.find((d:any)=>d.schoolId===schoolId).domain}`;
  const user=set.t.withIdentity(actor(token,email));
  await user.mutation(api.betaAccess.registerVerifiedAccount,{homeUniversityId:schoolId});
  const registration=await set.t.query(ref('registration'),{token});
  await set.admin.mutation(api.betaAccess.manageAccount,{registrationId:registration._id,operation:'grant',reason:'Local synthetic admission test.'});
  await user.mutation(api.campusEntry.saveCampusProfile,{homeUniversityId:schoolId,nickname:key,gender:'undisclosed',avatar:'student-yellow-hoodie',profileRole:'student',stage:'undergraduate',schoolOrDepartment:'',academicField:'unspecified'});
  const card=await user.mutation(api.campusDiscovery.saveCard,{introduction:'一起散步。',interestsText:''});
  return {user,token,card};
}
test('fixtures require explicit local enablement and follow the active generation',()=> {
  for(const patch of [{TTOWN_ENV:'production'},{TTOWN_ENV:'preview'},{TTOWN_STARTER_RESIDENTS_ENABLED:'false'},{TTOWN_ALLOW_SIMULATED_IDENTITY:'false'}])
    expect(()=>assertLocalStarterEnvironment({...process.env,...patch})).toThrow();
  expect(assertLocalStarterEnvironment({...process.env,TTOWN_LOCAL_PREVIEW_GENERATION:'new-reset'})).toBe('new-reset');
  const env={...process.env,TTOWN_SIMULATED_USER_TOKEN_IDENTIFIER:'original-test-account'};
  expect(assertSimulatedIdentityBinding({tokenIdentifier:'original-test-account',isAdmin:false,env})).toBe('original-test-account');
  expect(assertSimulatedIdentityBinding({tokenIdentifier:starterPrefix('starter-test')+'resident-01',isAdmin:false,env})).toContain('resident-01');
  for(const token of [starterPrefix('old')+'resident-01',starterPrefix('starter-test')+'resident-99',starterPrefix('starter-test')+'administrator'])
    expect(()=>assertSimulatedIdentityBinding({tokenIdentifier:token,isAdmin:false,env})).toThrow();
});
test('all six affiliations use registration/admission/card APIs without changing the reviewed real BNU approval',async()=> {
  const set=await setup();
  const domainsAgain=await set.t.mutation(ref('prepareDomains'),{generation:'starter-test'});
  expect(domainsAgain).toEqual(set.domains);
  for(const [i,d] of set.domains.entries()) {
    const result=await resident(set,`resident-${String(i+1).padStart(2,'0')}`,d.schoolId);
    expect(result.card.profile.universityId).toBe(d.schoolId);
    expect(result.card.interests).toEqual([]);
  }
  const bnu=await set.t.run(ctx=>ctx.db.query('schoolEmailDomains').withIndex('byDomain',q=>q.eq('domain','bnu.edu.cn')).unique());
  expect(bnu?.status).toBe('approved');
  expect((await set.t.query(ref('actors'),{})).actors).toHaveLength(6);
  process.env.TTOWN_STARTER_RESIDENTS_ENABLED='false';
  expect(await set.t.query(ref('actors'),{})).toBeNull();
});
test('cross-school Forum, repeat post requests, and targeted cleanup preserve unrelated accounts',async()=> {
  const set=await setup();const a=await resident(set,'resident-01','thu_town');const b=await resident(set,'resident-02','bnu');
  const post={title:'看电影',text:'今晚看什么？',requestId:'starter-test-post'};
  const id=await a.user.mutation(api.campusForum.createPost,post);
  expect(await a.user.mutation(api.campusForum.createPost,post)).toBe(id);
  expect(await b.user.query(api.campusForum.getPost,{postId:id})).toMatchObject({text:post.text,homeUniversityId:'thu_town'});
  const replyId=await b.user.mutation(api.campusForum.addReply,{postId:id,text:'Hello',requestId:'starter-test-reply'});
  const thread=await a.user.query(api.campusForum.listReplies,{postId:id,paginationOpts:{cursor:null,numItems:20}});
  expect(thread.page.find(r=>r._id===replyId)).toMatchObject({homeUniversityId:'bnu'});
  const notices=await a.user.query(api.campusForum.listNotices,{paginationOpts:{cursor:null,numItems:20}});
  expect(notices.page.find(n=>n.replyId===replyId)).toMatchObject({homeUniversityId:'bnu',universityId:'thu_town'});
  await set.t.run(ctx=>ctx.db.insert('campusSocialProfiles',{tokenIdentifier:'unrelated',townId:'ttown',universityId:'thu_town',allianceId:'ttown',createdAt:1,updatedAt:1}));
  const before=await set.t.run(ctx=>ctx.db.query('campusSocialProfiles').filter(q=>q.eq(q.field('tokenIdentifier'),'unrelated')).unique());
  await set.t.mutation(ref('cleanup'),{generation:'starter-test',dryRun:false});
  expect((await set.t.query(ref('actors'),{})).actors).toHaveLength(0);
  expect(await set.t.run(ctx=>ctx.db.get(before!._id))).toEqual(before);
  expect(await set.t.run(ctx=>ctx.db.get(id))).toBeNull();
});
test('cleanup refuses foreign replies atomically',async()=> {
  const set=await setup(); const a=await resident(set,'resident-01','thu_town');
  const id=await a.user.mutation(api.campusForum.createPost,{title:'Hello',text:'Hi',requestId:'foreign-reference'});
  await set.t.run(ctx=>ctx.db.insert('forumReplies',{postId:id,townId:'ttown',universityId:'thu_town',authorToken:'other-account',nickname:'Other',avatar:'student-yellow-hoodie',requestId:'other',createdAt:Date.now(),updatedAt:Date.now(),edited:false,visibility:'visible',text:'Hello'}));
  await expect(set.t.mutation(ref('cleanup'),{generation:'starter-test',dryRun:false})).rejects.toThrow(/Other accounts/);
  expect(await set.t.run(ctx=>ctx.db.get(id))).not.toBeNull();
});
test('Forum remains available without a discovery card',async()=> {
  const set=await setup();const a=await resident(set,'resident-01','thu_town');
  await a.user.mutation(api.campusDiscovery.deleteCard,{});
  expect(await a.user.query(api.campusDiscovery.getMyCard,{})).toMatchObject({deleted:true,published:false});
  await set.t.run(ctx=>ctx.db.delete(a.card.signalId));
  expect(await a.user.query(api.campusDiscovery.getMyCard,{})).toBeNull();
  const id=await a.user.mutation(api.campusForum.createPost,{title:'Hello',text:'Hi',requestId:'without-card'});
  expect(await a.user.query(api.campusForum.getPost,{postId:id})).toMatchObject({text:'Hi'});
});
test('QA conversations use normal acceptance/chat flows and cleanup leaves manual conversations intact',async()=> {
  const set=await setup();const a=await resident(set,'resident-01','thu_town');const b=await resident(set,'resident-02','bnu');
  const qa=await a.user.mutation(api.campusDiscovery.sendInterest,{signalId:b.card.signalId,requestId:'starter-qa:conversation'});
  await expect(a.user.mutation(api.campusDiscovery.sendMessage,{threadId:qa.threadId,requestId:'before',body:'Hello'})).rejects.toThrow(/THREAD_NOT_ACTIVE/);
  await b.user.mutation(api.campusDiscovery.resolveRequest,{threadId:qa.threadId,action:'accept'});
  await b.user.mutation(api.campusDiscovery.sendMessage,{threadId:qa.threadId,requestId:'manual-check',body:'Hello'});
  expect((await a.user.query(api.campusDiscovery.messages,{threadId:qa.threadId,paginationOpts:{cursor:null,numItems:10}})).page).toMatchObject([{body:'Hello',fromMe:false}]);
  expect((await a.user.query(api.campusDiscovery.contacts,{})).map(c=>c.threadId)).toContain(qa.threadId);
  await set.t.mutation(ref('cleanupQaThread'),{generation:'starter-test',threadId:qa.threadId});
  const manual=await a.user.mutation(api.campusDiscovery.sendInterest,{signalId:b.card.signalId,requestId:'manual-conversation'});
  await expect(set.t.mutation(ref('cleanupQaThread'),{generation:'starter-test',threadId:manual.threadId})).rejects.toThrow(/not owned/);
  expect(await set.t.run(ctx=>ctx.db.get(manual.threadId))).not.toBeNull();
  await set.t.run(ctx=>ctx.db.patch(manual.threadId,{ownerTokenIdentifier:'other-account'}));
  await expect(set.t.mutation(ref('cleanup'),{generation:'starter-test',dryRun:false})).rejects.toThrow(/Other accounts/);
  expect(await set.t.run(ctx=>ctx.db.get(a.card.signalId))).not.toBeNull();
});

test('local Forum timeline changes only imported timestamps, preserves notices, and is repeatable',async()=> {
  const set=await setup();const a=await resident(set,'resident-01','thu_town');const b=await resident(set,'resident-02','bnu');
  const postId=await a.user.mutation(api.campusForum.createPost,{title:'Hello',text:'Hi',requestId:'signal-starter-v1:hello'});
  const replyId=await b.user.mutation(api.campusForum.addReply,{postId,text:'Hello',requestId:'signal-starter-v1:reply-01'});
  const manualId=await set.t.run(ctx=>ctx.db.insert('forumPosts',{townId:'ttown',universityId:'thu_town',authorToken:'real-account',nickname:'Other',avatar:'student-yellow-hoodie',requestId:'manual',createdAt:1,updatedAt:1,edited:false,visibility:'visible',title:'Other',text:'Existing',replyCount:0}));
  const before=await set.t.query(ref('inventory'),{});
  const post=before.forumPosts.find((r:any)=>r._id===postId),reply=before.forumReplies.find((r:any)=>r._id===replyId);
  const anchor=Math.floor(Math.min(post._creationTime,reply._creationTime));
  const args={generation:'starter-test',dryRun:false,
    posts:[{id:postId,authorToken:a.token,requestId:post.requestId,createdAt:anchor-600_000,expectedCreatedAt:post.createdAt,expectedUpdatedAt:post.updatedAt}],
    replies:[{id:replyId,authorToken:b.token,requestId:reply.requestId,createdAt:anchor-300_000,expectedCreatedAt:reply.createdAt,expectedUpdatedAt:reply.updatedAt}]};
  const dry=await set.t.mutation(ref('staggerForum'),{...args,dryRun:true});
  expect(dry.changed).toBe(3);
  expect(await set.t.query(ref('inventory'),{})).toEqual(before);
  await expect(set.t.mutation(ref('staggerForum'),{...args,generation:'old'})).rejects.toThrow(/Expired/);
  await expect(set.t.mutation(ref('staggerForum'),{...args,replies:[{...args.replies[0],createdAt:args.posts[0].createdAt}]})).rejects.toThrow(/follow/);
  await expect(set.t.mutation(ref('staggerForum'),{...args,posts:[{...args.posts[0],expectedUpdatedAt:0}]})).rejects.toThrow(/changed/);
  await expect(set.t.mutation(ref('staggerForum'),{...args,posts:[{...args.posts[0],id:manualId,authorToken:'real-account',requestId:'manual'}]})).rejects.toThrow(/Not an unchanged/);
  await expect(set.t.mutation(ref('staggerForum'),{...args,posts:[{...args.posts[0],createdAt:Date.now()+60_000}]})).rejects.toThrow(/before its actual import/);
  expect(await set.t.query(ref('inventory'),{})).toEqual(before);
  expect((await set.t.mutation(ref('staggerForum'),args)).changed).toBe(3);
  const after=await set.t.query(ref('inventory'),{});
  expect(after.forumPosts.find((r:any)=>r._id===postId)).toEqual({...post,createdAt:args.posts[0].createdAt});
  expect(after.forumReplies.find((r:any)=>r._id===replyId)).toEqual({...reply,createdAt:args.replies[0].createdAt});
  expect(after.forumPosts.find((r:any)=>r._id===manualId)).toEqual(before.forumPosts.find((r:any)=>r._id===manualId));
  expect(after.forumNotices).toEqual(before.forumNotices.map((n:any)=>({...n,createdAt:args.replies[0].createdAt})));
  const retry={...args,posts:args.posts.map(p=>({...p,expectedCreatedAt:p.createdAt})),replies:args.replies.map(r=>({...r,expectedCreatedAt:r.createdAt}))};
  expect((await set.t.mutation(ref('staggerForum'),retry)).changed).toBe(0);
});
