import { httpRouter } from 'convex/server';
import { handleClerkWebhook } from './clerkWebhook';
import { handleBetaApplication, handleBetaApplicationOptions } from './betaApplicationHttp';
import { options as emailIssueOptions, submit as emailIssueSubmit } from './emailIssueHttp';

const http = httpRouter();
http.route({
  path: '/clerk-webhook',
  method: 'POST',
  handler: handleClerkWebhook,
});
http.route({
  path: '/api/beta/applications',
  method: 'OPTIONS',
  handler: handleBetaApplicationOptions,
});
http.route({
  path: '/api/beta/applications',
  method: 'POST',
  handler: handleBetaApplication,
});
http.route({ path: '/api/registration/email-issues', method: 'OPTIONS', handler: emailIssueOptions });
http.route({ path: '/api/registration/email-issues', method: 'POST', handler: emailIssueSubmit });
export default http;
