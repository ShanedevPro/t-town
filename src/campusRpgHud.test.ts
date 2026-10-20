import { readFileSync } from 'node:fs';

const studentProfileModalSource = readFileSync(
  new URL('./components/StudentProfileModal.tsx', import.meta.url),
  'utf8',
);
const interactButtonSource = readFileSync(
  new URL('./components/buttons/InteractButton.tsx', import.meta.url),
  'utf8',
);
const musicButtonSource = readFileSync(
  new URL('./components/buttons/MusicButton.tsx', import.meta.url),
  'utf8',
);
const backgroundMusicSource = readFileSync(
  new URL('./components/buttons/backgroundMusic.ts', import.meta.url),
  'utf8',
);

describe('Campus RPG landing promise', () => {
  const appSource = readFileSync(new URL('./App.tsx', import.meta.url), 'utf8');
  const resourcesSource = readFileSync(new URL('./i18n/resources.ts', import.meta.url), 'utf8');

  test('keeps the school-account first-open product promise copy', () => {
    expect(resourcesSource).toContain('Choose your campus town.');
    expect(resourcesSource).toContain('campus issues');
    expect(appSource).not.toContain('SignInButton');
    expect(appSource).not.toContain('SignUpButton');
    expect(appSource).not.toContain('Continue as Guest');
    expect(appSource).not.toContain('<SignedIn');
    expect(appSource).not.toContain('<SignedOut');
  });
});

describe('Campus RPG HUD styling hooks', () => {
  const cssSource = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

  test('defines reusable HUD chrome classes for the game shell', () => {
    expect(cssSource).toContain('.rpg-hud-panel');
    expect(cssSource).toContain('.rpg-objective-tracker');
    expect(cssSource).toContain('.rpg-dialogue-bar');
    expect(cssSource).toContain('.rpg-journal-overlay');
    expect(cssSource).toContain('.rpg-stage-vignette');
    expect(cssSource).toContain('.rpg-quest-tip');
    expect(cssSource).toContain('.rpg-journal-backdrop');
  });
});

describe('Campus RPG HUD game shell', () => {
  const cssSource = readFileSync(new URL('./index.css', import.meta.url), 'utf8');
  const gameSource = readFileSync(new URL('./components/Game.tsx', import.meta.url), 'utf8');
  const newUserJourneySource = readFileSync(
    new URL('./newUserJourney.ts', import.meta.url),
    'utf8',
  );

  test('music button registers the Pixi sound alias idempotently', () => {
    expect(backgroundMusicSource).toContain("export const backgroundAlias = 'background';");
    expect(musicButtonSource).toContain(
      'const backgroundMusicRegistration: { url?: string } = {};',
    );
    expect(musicButtonSource).toContain(
      'registerBackgroundMusic(sound, backgroundMusicRegistration, musicUrl);',
    );
    expect(backgroundMusicSource).toContain('soundRegistry.exists(backgroundAlias, false)');
    expect(backgroundMusicSource).toContain(
      'soundRegistry.add(backgroundAlias, musicUrl).loop = true;',
    );
  });

  test('keeps the default exploration HUD map-first with accurate first-step guidance', () => {
    expect(gameSource).toContain('getFirstQuestText');
    expect(gameSource).toContain('{firstQuestText.title}');
    expect(gameSource).toContain('{firstQuestText.body}');
    expect(gameSource).not.toContain('Click a campus leader to start');
    expect(gameSource).not.toMatch(/>\s*Click a campus leader to start\s*<\/div>/);
    expect(newUserJourneySource).toContain('First Quest: Talk to a campus leader');
    expect(newUserJourneySource).toContain('Click a campus leader to start a conversation.');
    expect(gameSource).not.toContain('click a student to talk');
    expect(gameSource).toContain(
      "visiblePanel === 'none' && !selectedElement && !humanConversation",
    );
    expect(gameSource).toContain('box rpg-quest-tip');
    expect(gameSource).toContain('rpg-journal-backdrop');
    expect(gameSource).toContain('rpg-dialogue-bar');
    expect(gameSource).toContain('rpg-journal-overlay');
    expect(gameSource).not.toContain("Today's path");
    expect(gameSource).not.toContain('T-Town Campus');
  });

  test('keeps utility actions in Menu instead of a default toolbar', () => {
    expect(gameSource).not.toContain('Campus Pulse');
    expect(gameSource).not.toContain('studentHappiness');
    expect(gameSource).not.toContain('helpImg');
    expect(gameSource).toContain('Campus Menu');
    expect(gameSource).toContain('<MusicButton />');
    expect(gameSource).toContain('<InteractButton />');
    expect(gameSource.indexOf('Campus Menu')).toBeLessThan(
      gameSource.indexOf('<InteractButton />'),
    );
  });

  test('keeps mobile dock labels readable instead of truncating journal actions', () => {
    expect(gameSource).not.toContain('min-w-0 truncate border-2');
    expect(gameSource).toContain('rpg-dock-button');
    expect(cssSource).toContain('.rpg-dock-button');
    expect(cssSource).toContain('font-size: 9px');
  });

  test('keeps the Talk shell generic so the original name plate owns character identity', () => {
    expect(gameSource).not.toContain("? talkPlayerName || 'Conversation in progress'");
    expect(gameSource).toContain(
      "const dialogueTitle = humanConversation ? 'Conversation' : 'Exploring campus';",
    );
    expect(gameSource).toContain('showTalkCloseButton: !humanConversation');
    expect(gameSource).toContain('conversationPartnerId,');
    expect(gameSource).toContain('playerId={selectedElement?.id ?? conversationPartnerId}');
    expect(gameSource).toContain('{!talkPlayerId && !humanConversation && (');
  });

  test('reuses original pixel chrome for the hint, dock, and shell close controls', () => {
    expect(gameSource).toContain('box rpg-quest-tip');
    expect(gameSource).toContain('PixelShellButton');
    expect(gameSource).toContain('button text-white shadow-solid');
    expect(gameSource).toContain('isActive={active}');
    expect(gameSource).not.toContain('border-2 border-brown-900 bg-clay-700 px-3 py-1 text-white');
  });
});

describe('Campus RPG Talk surface', () => {
  const playerDetailsSource = readFileSync(
    new URL('./components/PlayerDetails.tsx', import.meta.url),
    'utf8',
  );
  const contactsSource = readFileSync(
    new URL('./components/game-shell/ContactsPanel.tsx', import.meta.url),
    'utf8',
  );

  test('uses in-world guidance and original interaction action copy', () => {
    expect(playerDetailsSource).toContain(
      'Click a campus leader to inspect their role, then start a conversation.',
    );
    expect(playerDetailsSource).toContain('Start conversation');
    expect(playerDetailsSource).not.toContain('Invite to talk');
    expect(playerDetailsSource).toContain('Waiting for accept...');
    expect(playerDetailsSource).toContain('Walking over...');
    expect(playerDetailsSource).toContain('Leave conversation');
    expect(playerDetailsSource).toContain('showCloseButton = true');
  });

  test('uses button controls for Talk actions instead of href-less anchors', () => {
    expect(playerDetailsSource).not.toContain('<a');
    expect(playerDetailsSource).toContain('type="button"');
  });

  test('restores the original character heading and description frame', () => {
    expect(playerDetailsSource).not.toContain('Campus encounter');
    expect(playerDetailsSource).toContain('getResidentDisplayName(');
    expect(playerDetailsSource).toContain('playerDescription.name,');
    expect(playerDetailsSource).toContain('className="desc my-6"');
    expect(playerDetailsSource).toContain('Conversing with you!');
    expect(playerDetailsSource).not.toContain('Talking with you now');
  });

  test('keeps active conversation messages after profile description like original AI Town', () => {
    expect(playerDetailsSource.indexOf('{!isMe && playerDescription?.description}')).toBeLessThan(
      playerDetailsSource.indexOf('<Messages'),
    );
  });

  test('talk inputs refresh player activity so idle timeout does not interrupt live conversations', () => {
    const conversationSource = readFileSync(
      new URL('../convex/aiTown/conversation.ts', import.meta.url),
      'utf8',
    );
    const playerSource = readFileSync(
      new URL('../convex/aiTown/player.ts', import.meta.url),
      'utf8',
    );

    expect(conversationSource.match(/player\.lastInput = now;/g)?.length).toBeGreaterThanOrEqual(6);
    expect(conversationSource).toContain('acceptInvite(game: Game, now: number, player: Player)');
    expect(conversationSource).toContain('for (const participant of this.participants.values())');
    expect(conversationSource).toContain('participant.invited = now;');
    expect(playerSource).toContain('player.lastInput = now;');
  });

  test('talk panel keeps conversation context while participants are walking over', () => {
    const messagesSource = readFileSync(
      new URL('./components/Messages.tsx', import.meta.url),
      'utf8',
    );

    expect(playerDetailsSource).toContain('waitingForNearby');
    expect(playerDetailsSource).toContain('const hasSameConversation = !!sameConversation;');
    expect(playerDetailsSource).toContain(
      'const showActiveConversation = !isMe && !!playerConversation && hasSameConversation;',
    );
    expect(playerDetailsSource).toContain(
      "conversation={{ kind: 'active', doc: playerConversation }}",
    );
    expect(playerDetailsSource).toContain(
      'The conversation will unlock when both characters are nearby.',
    );
    expect(messagesSource).toContain(
      "if (messages.length === 0 && !inConversationWithMe && conversation.kind === 'archived')",
    );
    expect(messagesSource).toContain("conversation.kind === 'active'");
    expect(messagesSource).toContain('MessageInput');
  });

  test('keeps issue drafting secondary to completed private NPC conversation context', () => {
    expect(contactsSource).not.toContain('canShowIssueDraft');
    expect(contactsSource).toContain('<TtownMessageComposer');
    expect(playerDetailsSource).not.toContain('draftIssueFromConversation');
  });
});

describe('Campus RPG conversation readability', () => {
  const messagesSource = readFileSync(
    new URL('./components/Messages.tsx', import.meta.url),
    'utf8',
  );
  const messageInputSource = readFileSync(
    new URL('./components/MessageInput.tsx', import.meta.url),
    'utf8',
  );

  test('keeps active conversation text readable in the dialogue panel', () => {
    expect(messagesSource).toContain('chats text-base sm:text-lg');
    expect(messagesSource).toContain('bg-brown-100 p-3 text-brown-900');
    expect(messagesSource).not.toContain('chats text-base sm:text-sm');
    expect(messagesSource).not.toContain('bg-white -mx-3 -my-1');
    expect(messageInputSource).toContain('min-h-[2.25rem]');
    expect(messageInputSource).not.toContain('bg-white -mx-3 -my-1');
  });
});

describe('Campus RPG campus entry journey', () => {
  test('edits the character through the shared setup wizard instead of a legacy inline form', () => {
    expect(studentProfileModalSource).toContain('<CharacterSetupForm');
    expect(studentProfileModalSource).toContain('editing');
    expect(studentProfileModalSource).toContain('studentStage: fields.stage');
    expect(studentProfileModalSource).not.toContain('Create Your Student');
    expect(studentProfileModalSource).not.toContain('Save & Join');
  });

  test('routes menu action labels through the journey helper', () => {
    expect(interactButtonSource).toContain('getCampusEntryActionLabel');
    expect(interactButtonSource).toContain('Entering...');
    expect(interactButtonSource).toContain('waitForQueryResult');
    expect(interactButtonSource).toContain('api.world.currentPlayer');
    expect(interactButtonSource).toContain('10000');
    expect(interactButtonSource).not.toContain("{isPlaying ? 'Leave' : 'Interact'}");
  });
});

describe('Campus RPG journal panels', () => {
  const issuesSource = readFileSync(
    new URL('./components/CampusIssuesPanel.tsx', import.meta.url),
    'utf8',
  );
  const councilSource = readFileSync(
    new URL('./components/CampusCouncilPanel.tsx', import.meta.url),
    'utf8',
  );
  const councilStatusSource = readFileSync(
    new URL('./campusCouncilStatus.ts', import.meta.url),
    'utf8',
  );
  const newsSource = readFileSync(
    new URL('./components/CampusNewsPanel.tsx', import.meta.url),
    'utf8',
  );
  const metricsSource = readFileSync(
    new URL('./components/CampusMetricsPanel.tsx', import.meta.url),
    'utf8',
  );
  const gameSource = readFileSync(new URL('./components/Game.tsx', import.meta.url), 'utf8');

  test('uses campus journal language without replacing existing data flows', () => {
    expect(issuesSource).toContain('Issue Board');
    expect(issuesSource).toContain('Post to Board');
    expect(issuesSource).toContain('Your issue is now on the board.');
    expect(issuesSource).toContain(
      'Enter campus before posting. If you just clicked Enter Campus, wait a moment for your student to appear in town.',
    );
    expect(issuesSource).toContain('Issues with support can reach the council agenda.');
    expect(issuesSource).toContain(
      'No active issues yet. Talk with a campus leader or post the first proposal.',
    );
    expect(councilSource).toContain('Council Ledger');
    expect(councilSource).toContain('Top issues become council decisions here.');
    expect(councilSource).toContain(
      'Council decisions can change campus status and appear in the bulletin.',
    );
    expect(councilSource).toContain('api.campus.getLatestDailyCouncil');
    expect(councilSource).toContain('Automatic daily run at 20:00 UTC+8');
    expect(councilSource).not.toContain('councilRunState.buttonLabel');
    expect(issuesSource).toContain('Waiting for next council');
    expect(newsSource).toContain('Campus Bulletin');
    expect(newsSource).toContain('Campus news reports what changed after council decisions.');
    expect(newsSource).toContain(
      'No campus news yet. Convene council to create the first town update.',
    );
    expect(metricsSource).toContain('Campus Pulse');
    expect(metricsSource).toContain('Campus Prestige Index');
    expect(metricsSource).toContain('Campus status changes when policies affect the town.');
    expect(metricsSource).toContain('Use this after council decisions to see what changed.');
    expect(gameSource).toContain("visiblePanel === 'metrics'");
    expect(gameSource).toContain("? 'Campus Status'");
  });
});
