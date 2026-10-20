import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { resources } from './i18n/resources';
import { waitlistTranslations } from './i18n/waitlist';

function functionSource(path: string, name: string) {
  const source = ts.createSourceFile(path, readFileSync(new URL(path, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const fn = source.statements.find((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name);
  if (!fn) throw new Error(`Missing function ${name}`);
  return { fn, text: fn.getText(source), source };
}
test('the App gate binds and forwards prepared deletion rather than dropping its optional callback', () => {
  const { fn, text } = functionSource('./App.tsx', 'PersistedConvexEntryGate');
  const parameter = fn.parameters[0].name;
  expect(ts.isObjectBindingPattern(parameter) && parameter.elements.some((element) => element.name.getText() === 'onDeleteAccount')).toBe(true);
  expect(text).toMatch(/prepare:\s*\(\)\s*=>\s*prepareDeletion\(\{\}\)/);
  expect(text).toMatch(/cancel:\s*\(jobId\)\s*=>\s*cancelDeletion\(\{\s*jobId\s*\}\)/);
  expect(text).toContain('deleteAccount: onDeleteAccount');
  expect(text).toContain('onDeleteAccount={deleteWaitingAccount}');
  const entry = functionSource('./components/entry/EntryFlow.tsx', 'EntryFlow').text;
  expect(entry).toMatch(/const waitingProps\s*=\s*\{\s*onDeleteAccount,/);
  expect(entry).toContain('<ClerkBetaWaitingScreen {...waitingProps}');
  expect(entry).toContain('<BetaWaitingScreen {...waitingProps}');
});
test('the initial Clerk profile form uses the authenticated switch adapter', () => {
  const text = functionSource('./components/entry/EntryFlow.tsx', 'CampusProfileScreen').text;
  expect(text).toContain('<ClerkCharacterSetupForm {...formProps} onSignedOut={onUseAnotherEmail}');
  expect(text).toContain('<CharacterSetupForm {...formProps}');
  expect(functionSource('./components/entry/EntryFlow.tsx', 'EntryFlow').text).toContain('onUseAnotherEmail={clerkConfigured ? resetEntryState : undefined}');
});
test.each(['en', 'zh'] as const)('%s retains deletion confirmation, pending/error labels and actionable sign-out errors', (language) => {
  const copy = resources[language].translation;
  for (const text of [waitlistTranslations[language].delete, waitlistTranslations[language].deleteConfirm, copy.gameShell.menu.deletingAccount, copy.gameShell.menu.deleteAccountFailed, copy.entry.useAnotherEmail, copy.entry.authSignOutFailed]) {
    expect(typeof text).toBe('string');
    expect(text.length).toBeGreaterThan(0);
  }
  const waiting = functionSource('./components/entry/BetaWaitingScreen.tsx', 'BetaWaitingScreen').text;
  expect(waiting).toContain("window.confirm(t('waitlist.deleteConfirm'))");
  expect(waiting).toContain('await onDeleteAccount()');
  expect(waiting).toContain('disabled={actionBusy}');
});
