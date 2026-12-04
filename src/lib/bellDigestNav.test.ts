import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  firstExchangeNotificationCopy,
  firstDigestTone,
  formatDigestNameList,
  followUpNotificationCopy,
  quietDigestVariantIndex,
  waitingReplyNotificationCopy,
  FOLLOW_UP_MAX_AGE_MS,
  FOLLOW_UP_MIN_AGE_MS,
  isFollowUpInWindow,
  newProfilesNotificationCopy,
  applyBellDialogueRefresh,
  explainFirstWordChain,
  firstWordDigestAlert,
  firstWordDismissedAfterSessionStart,
  firstWordNotificationIds,
  matchesPageEffectsFired,
  shouldFullLoadMatchesOnPageOpen,
  shouldRetryBellDialogue,
  partitionQuietDigestIds,
  switchBellDialogueAccount,
  resolveDigestPeople,
  sliceDigestPeople,
  waitingProfilesNotificationCopy,
} from './digestCopy.ts';
import { removeActorFromCategoryDigest } from './matchHistoryDisplay.ts';
import { peerDialogueFlagsFromRpc } from './twoWayDialogue.ts';
import {
  absorbRubricConsultation,
  bellHeaderBadgeCount,
  bellBadgeCardCount,
  bellPanelCardCount,
  bellRubricFreshIds,
  bellRubricPoints,
  BELL_RUBRIC_UNREAD_KINDS,
  collectUnreadActorIds,
  digestPinIdsFromEntries,
  digestRecapSort,
  firstWordBellOpenActorId,
  observeRubricMembers,
  filterServerDigestIds,
  likeFloorForActor,
  mergeInboxPublish,
  omitUnreadMessageSenders,
  omitVisitedDigestIds,
  selectLiveDigestIds,
  normalizeOpenMatchesOpts,
  openDigestOpts,
  openLikeOpts,
  socialLikeInDiscoverSet,
} from './matchesNav.ts';

const entries = [
  { id: 'a', status: 'new' },
  { id: 'b', status: 'new' },
  { id: 'c', status: 'wait' },
  { id: 'd', status: 'wait' },
  { id: 'e', status: 'matched' },
  { id: 'f', status: 'matched-chat' },
];

test('compteur À découvrir = newIds, pas max(likes non lus, inbox)', () => {
  const newIds = digestPinIdsFromEntries(entries, 'new');
  assert.deepEqual(newIds, ['a', 'b']);
  assert.equal(newIds.length, 2);
  assert.notEqual(newIds.length, 4);
});

test('digest En attente exclut les archives locales', () => {
  const waitIds = digestPinIdsFromEntries(entries, 'wait', ['d']);
  assert.deepEqual(waitIds, ['c']);
});

test('[règle produit] digest 1er mot = matchs silencieux', () => {
  const firstIds = digestPinIdsFromEntries(entries, 'first');
  assert.deepEqual(firstIds, ['e']);
});

test('visite : À découvrir et En attente perdent le prénom déjà ouvert', () => {
  const firstIds = ['valentine', 'lucy'];
  assert.deepEqual(omitVisitedDigestIds(firstIds, ['valentine']), ['lucy']);
  assert.deepEqual(omitVisitedDigestIds(['lucy'], ['lucy']), []);
  assert.deepEqual(omitVisitedDigestIds(firstIds, []), firstIds);
  const remaining = omitVisitedDigestIds(firstIds, ['valentine']);
  const copy = firstExchangeNotificationCopy(
    remaining.map((id) => (id === 'lucy' ? 'Lucy' : id))
  );
  assert.match(copy.body, /Lucy/);
  assert.equal(/Valentine/.test(copy.body), false);
  assert.equal(omitVisitedDigestIds(['lucy'], ['lucy']).length === 0, true);
});

test('visite : même règle pour À découvrir et En attente', () => {
  assert.deepEqual(omitVisitedDigestIds(['a', 'b'], ['a']), ['b']);
  assert.deepEqual(omitVisitedDigestIds(['c', 'd'], ['c', 'd']), []);
});

test('1er mot : chip ouvre toujours la personne, carte seulement si Simplifié + 1 pin', () => {
  assert.equal(
    firstWordBellOpenActorId({
      simplified: false,
      pulseCategory: 'first',
      actorId: 'suzanne',
      pinActorIds: ['suzanne'],
    }),
    'suzanne'
  );
  assert.equal(
    firstWordBellOpenActorId({
      simplified: true,
      pulseCategory: 'first',
      actorId: 'suzanne',
      pinActorIds: ['suzanne', 'lucy'],
    }),
    'suzanne'
  );
  assert.equal(
    firstWordBellOpenActorId({
      simplified: true,
      pulseCategory: 'first',
      actorId: null,
      pinActorIds: ['suzanne'],
    }),
    'suzanne'
  );
  assert.equal(
    firstWordBellOpenActorId({
      simplified: false,
      pulseCategory: 'first',
      actorId: null,
      pinActorIds: ['suzanne'],
    }),
    null
  );
  assert.equal(
    firstWordBellOpenActorId({
      simplified: true,
      pulseCategory: 'first',
      actorId: '',
      pinActorIds: ['suzanne', 'lucy'],
    }),
    null
  );
  assert.equal(
    firstWordBellOpenActorId({
      simplified: true,
      pulseCategory: 'wait',
      actorId: null,
      pinActorIds: ['suzanne'],
    }),
    null
  );
});

test('clic digest new/wait/first : pulse + pinIds = texte', () => {
  const newIds = digestPinIdsFromEntries(entries, 'new');
  const waitIds = digestPinIdsFromEntries(entries, 'wait', ['d']);
  const firstIds = digestPinIdsFromEntries(entries, 'first');
  const fresh = normalizeOpenMatchesOpts(openDigestOpts('new', newIds));
  assert.equal(fresh.pulseCategory, 'new');
  assert.deepEqual(fresh.pinActorIds, newIds);
  const wait = normalizeOpenMatchesOpts(openDigestOpts('wait', waitIds));
  assert.equal(wait.pulseCategory, 'wait');
  assert.deepEqual(wait.pinActorIds, waitIds);
  const first = normalizeOpenMatchesOpts(openDigestOpts('first', firstIds));
  assert.equal(first.pulseCategory, 'first');
  assert.deepEqual(first.pinActorIds, firstIds);
});

test('clic Like : actor pin 1 + étage new, ou wait si déjà en attente', () => {
  const likeNew = normalizeOpenMatchesOpts(openLikeOpts('a', 'new'));
  assert.equal(likeNew.pulseCategory, 'new');
  assert.deepEqual(likeNew.pinActorIds, ['a']);
  assert.equal(likeFloorForActor('c', ['c', 'd']), 'wait');
  const likeWait = normalizeOpenMatchesOpts(
    openLikeOpts('c', likeFloorForActor('c', ['c']))
  );
  assert.equal(likeWait.pulseCategory, 'wait');
  assert.deepEqual(likeWait.pinActorIds, ['c']);
});

test('pins filtrés vides : les opts de navigation restent posés', () => {
  const requested = ['gone'];
  const live = digestPinIdsFromEntries(entries, 'wait').filter((id) =>
    requested.includes(id)
  );
  assert.deepEqual(live, []);
  const opts = normalizeOpenMatchesOpts(openDigestOpts('wait', requested));
  assert.equal(opts.pulseCategory, 'wait');
  assert.deepEqual(opts.pinActorIds, requested);
});

test('récap wait / 1er mot en bas du bloc', () => {
  assert.equal(digestRecapSort(true, false), 1);
  assert.equal(digestRecapSort(false, true), -1);
  assert.equal(digestRecapSort(true, true), 0);
});

test('Like individuels ⊂ newIds quand le digest a des ids', () => {
  assert.equal(socialLikeInDiscoverSet('a', ['a', 'b']), true);
  assert.equal(socialLikeInDiscoverSet('c', ['a', 'b'], ['c']), false);
  assert.equal(socialLikeInDiscoverSet('z', ['a', 'b']), false);
  assert.equal(socialLikeInDiscoverSet('x', [], ['c']), true);
  assert.equal(socialLikeInDiscoverSet('c', [], ['c']), false);
});

test('removeActorFromCategoryDigest : 3 → 2 → 1 → plus de digest', () => {
  const three = {
    count: 3,
    visible: true,
    ids: ['a', 'b', 'c'],
    soleId: null as string | null,
    soleName: null as string | null,
  };
  const two = removeActorFromCategoryDigest(three, 'b');
  assert.equal(two?.count, 2);
  const one = removeActorFromCategoryDigest(two, 'c');
  assert.equal(one?.count, 1);
  assert.equal(removeActorFromCategoryDigest(one, 'a'), null);
});

test('cloche : stock d’une rubrique = 1, chaque nouveauté = 1, messages = 1', () => {
  const discover = bellRubricPoints({
    memberIds: ['old1', 'old2', 'old3', 'like1', 'like2'],
    freshIds: ['like1', 'like2'],
  });
  assert.equal(discover, 3);
  const wait = bellRubricPoints({
    memberIds: ['wait-old1', 'wait-old2', 'wait-new'],
    freshIds: ['wait-new'],
  });
  assert.equal(wait, 2);
  const first = bellRubricPoints({
    memberIds: [],
    freshIds: [],
  });
  assert.equal(first, 0);
  const total = bellHeaderBadgeCount({
    rubrics: [
      {
        memberIds: ['old1', 'old2', 'old3', 'like1', 'like2'],
        freshIds: ['like1', 'like2'],
      },
      {
        memberIds: ['wait-old1', 'wait-old2', 'wait-new'],
        freshIds: ['wait-new'],
      },
      { memberIds: [], freshIds: [] },
    ],
    unreadMessageCount: 5,
  });
  assert.equal(total, 6);
});

test('cloche : 20 anciens À découvrir sans nouveauté = 1, pas 20', () => {
  const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
  assert.equal(bellRubricPoints({ memberIds: ids, freshIds: [] }), 1);
});

test('cloche : 7 messages non lus = 1 point, pas 7', () => {
  assert.equal(
    bellHeaderBadgeCount({
      rubrics: [],
      unreadMessageCount: 7,
    }),
    1
  );
  assert.equal(
    bellHeaderBadgeCount({
      rubrics: [],
      unreadMessageCount: 0,
    }),
    0
  );
});

test('Tout lu / plus de stock ni nouveauté : badge = messages seulement', () => {
  assert.equal(
    bellHeaderBadgeCount({
      rubrics: [
        { memberIds: [], freshIds: [] },
        { memberIds: [], freshIds: [] },
        { memberIds: [], freshIds: [] },
      ],
      unreadMessageCount: 1,
    }),
    1
  );
});

test('nouveautés d’une rubrique : likes non lus ∪ entrée de session, hors exclus', () => {
  const items = [
    { kind: 'like_received', actor_id: 'a', read_at: null },
    { kind: 'like_received', actor_id: 'b', read_at: null },
    { kind: 'like_received', actor_id: 'old', read_at: '2026-01-01' },
    { kind: 'flash_received', actor_id: 'a', read_at: null },
  ];
  const fresh = bellRubricFreshIds({
    unreadItems: items,
    unreadKinds: BELL_RUBRIC_UNREAD_KINDS.new,
    sessionEnteredIds: ['reset'],
    excludeIds: ['b'],
  });
  assert.deepEqual(fresh.sort(), ['a', 'reset'].sort());
  assert.deepEqual(
    collectUnreadActorIds(items, BELL_RUBRIC_UNREAD_KINDS.new).sort(),
    ['a', 'b'].sort()
  );
});

test('matcher une attente : un publish serveur périmé ne remet pas le digest à 2', () => {
  const staleServer = [
    { id: 'c', status: 'wait' },
    { id: 'd', status: 'wait' },
  ];
  const merged = mergeInboxPublish(staleServer, {
    matched: new Set(['c']),
    refused: new Set(),
    wait: new Set(['c', 'd']),
  });
  const waitIds = digestPinIdsFromEntries(merged, 'wait');
  assert.deepEqual(waitIds, ['d']);
});

test('mettre en attente : le digest À découvrir perd la fiche même si le serveur dit encore new', () => {
  const staleServer = [
    { id: 'a', status: 'new' },
    { id: 'b', status: 'new' },
  ];
  const merged = mergeInboxPublish(staleServer, {
    matched: new Set(),
    refused: new Set(),
    wait: new Set(['a']),
  });
  const newIds = digestPinIdsFromEntries(merged, 'new');
  assert.deepEqual(newIds, ['b']);
});

test('countInboxCategories en retard : filterServerDigestIds aligne le texte sur le sticky', () => {
  const sticky = {
    matched: new Set(['c']),
    refused: new Set(),
    wait: new Set(['c', 'd']),
  };
  assert.deepEqual(filterServerDigestIds(['c', 'd'], sticky, 'wait'), ['d']);
  assert.deepEqual(filterServerDigestIds(['a', 'b'], sticky, 'new'), ['a', 'b']);
  assert.deepEqual(
    filterServerDigestIds(['a', 'b'], { ...sticky, wait: new Set(['a']) }, 'new'),
    ['b']
  );
});

test('texte digest = intersection snapshot ∩ serveur (pas le snapshot du 1er chargement)', () => {
  const emptySticky = {
    matched: new Set<string>(),
    refused: new Set<string>(),
    wait: new Set<string>(),
  };
  const waitIds = selectLiveDigestIds({
    snapshotIds: ['c', 'd'],
    serverIds: ['d'],
    sticky: emptySticky,
    as: 'wait',
    snapshotReady: true,
    serverReady: true,
  });
  assert.deepEqual(waitIds, ['d']);
  const newIds = selectLiveDigestIds({
    snapshotIds: ['a', 'b'],
    serverIds: ['b'],
    sticky: emptySticky,
    as: 'new',
    snapshotReady: true,
    serverReady: true,
  });
  assert.deepEqual(newIds, ['b']);
});

test('digest : les noms suivent la liste live (pas un compteur figé)', () => {
  const namesById = { c: 'Paul Martin', d: 'Luck' };
  const before = resolveDigestPeople(['c', 'd'], namesById);
  assert.match(
    waitingProfilesNotificationCopy(before.map((p) => p.name)).body,
    /Paul et Luck/
  );
  const afterIds = selectLiveDigestIds({
    snapshotIds: ['c', 'd'],
    serverIds: ['d'],
    sticky: {
      matched: new Set<string>(),
      refused: new Set<string>(),
      wait: new Set<string>(),
    },
    as: 'wait',
    snapshotReady: true,
    serverReady: true,
  });
  const after = resolveDigestPeople(afterIds, namesById);
  assert.deepEqual(
    after.map((p) => p.name),
    ['Luck']
  );
  const copy = waitingProfilesNotificationCopy(after.map((p) => p.name));
  assert.match(copy.body, /Luck/);
  assert.doesNotMatch(copy.body, /Paul/);
});

test('liste de noms : jusqu’à 4 in extenso, au-delà « A, B et N autres »', () => {
  assert.equal(formatDigestNameList(['Paul']), 'Paul');
  assert.equal(formatDigestNameList(['Paul', 'OK5']), 'Paul et OK5');
  assert.equal(
    formatDigestNameList(['Paul', 'OK5', 'Luck']),
    'Paul, OK5 et Luck'
  );
  assert.equal(
    formatDigestNameList(['Sabine', 'Lucy', 'Alexandra', 'Sandrine']),
    'Sabine, Lucy, Alexandra et Sandrine'
  );
  assert.equal(
    formatDigestNameList(['Paul', 'OK5', 'Luck', 'A', 'B', 'C', 'D']),
    'Paul, OK5 et 5 autres'
  );
  const slice = sliceDigestPeople(
    resolveDigestPeople(['1', '2', '3', '4'], {
      '1': 'Paul',
      '2': 'OK5',
      '3': 'Luck',
      '4': 'A',
    })
  );
  assert.equal(slice.shown.length, 4);
  assert.equal(slice.extra, 0);
  assert.match(
    firstExchangeNotificationCopy(['Paul', 'OK5', 'Luck']).body,
    /Paul, OK5 et Luck/
  );
  assert.match(
    newProfilesNotificationCopy(['Paul', 'OK5']).body,
    /profils de Paul et OK5/
  );
});

test('clic d’un nom : pin 1 fiche + étage du digest', () => {
  const opts = normalizeOpenMatchesOpts(openDigestOpts('first', ['e']));
  assert.equal(opts.pulseCategory, 'first');
  assert.deepEqual(opts.pinActorIds, ['e']);
});

test('message non lu : le profil sort de En attente', () => {
  const unread = { test2: 2, lucy: 0 };
  assert.deepEqual(
    omitUnreadMessageSenders(['test2', 'lucy', 'sabine'], unread),
    ['lucy', 'sabine']
  );
  assert.deepEqual(
    omitUnreadMessageSenders(['test2', 'c'], unread),
    ['c']
  );
  assert.deepEqual(omitUnreadMessageSenders(['lucy'], {}), ['lucy']);
});

test('1er mot : match one-way (message reçu) reste dans le digest, comme Mes Matchs', () => {
  const snap = [
    { id: 'sabine', status: 'matched' },
    { id: 'lucy', status: 'matched' },
    { id: 'alexandra', status: 'matched' },
    { id: 'sandrine', status: 'matched' },
    { id: 'chatty', status: 'matched-chat' },
  ];
  const firstIds = digestPinIdsFromEntries(snap, 'first');
  assert.deepEqual(firstIds, ['sabine', 'lucy', 'alexandra', 'sandrine']);
  assert.equal(firstDigestTone(firstIds, ['alexandra', 'sandrine']), 'mixed');
  assert.match(
    firstExchangeNotificationCopy(
      ['Sabine', 'Lucy', 'Alexandra', 'Sandrine'],
      'mixed'
    ).body,
    /écrire ou à répondre à Sabine, Lucy, Alexandra et Sandrine/
  );
});

test('ouverture directe en Simplifié : un match silencieux affiche 1er mot sans passer par le Détaillé', () => {
  const silent = {
    simplified: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: [] as string[],
    wroteToMe: [] as string[],
  };
  const beforeLoad = firstWordDigestAlert({
    ...silent,
    dialogueReady: false,
  });
  assert.equal(beforeLoad.showFirstWord, false);
  assert.deepEqual(beforeLoad.firstWordIds, ['sandrine']);

  const afterLoad = firstWordDigestAlert({
    ...silent,
    dialogueReady: true,
  });
  assert.equal(afterLoad.showFirstWord, true);
  assert.deepEqual(afterLoad.firstWordIds, ['sandrine']);
  assert.equal(afterLoad.alert, true);

  const alreadyWrote = firstWordDigestAlert({
    simplified: true,
    dialogueReady: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: ['sandrine'],
    wroteToMe: [],
    lastSentAt: { sandrine: Date.now() },
  });
  assert.equal(alreadyWrote.showFirstWord, false);
  assert.deepEqual(alreadyWrote.firstWordIds, []);
  assert.deepEqual(alreadyWrote.followUpIds, []);
  assert.deepEqual(alreadyWrote.waitingIds, ['sandrine']);
  assert.equal(alreadyWrote.showWaiting, true);
});

test('accueil sans Mes Matchs : un match silencieux affiche 1er mot en Simplifié et en Détaillé', () => {
  const silent = {
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: [] as string[],
    wroteToMe: [] as string[],
    dialogueReady: true,
    matchesReady: true,
  };
  const simplified = firstWordDigestAlert({ ...silent, simplified: true });
  assert.equal(simplified.showFirstWord, true);
  assert.deepEqual(simplified.firstWordIds, ['sandrine']);

  const detailed = firstWordDigestAlert({ ...silent, simplified: false });
  assert.equal(detailed.showFirstWord, true);
  assert.deepEqual(detailed.firstWordIds, ['sandrine']);

  const matchListFailed = firstWordDigestAlert({
    ...silent,
    simplified: true,
    matchesReady: false,
  });
  assert.equal(matchListFailed.showFirstWord, false);
  assert.equal(matchListFailed.alert, false);
});

test('Détaillé affiche 1er mot pendant que le Simplifié est arrêté par le verrou ou le snapshot', () => {
  const silent = {
    quietIds: ['sandrine'],
    wroteFromMe: [] as string[],
    wroteToMe: [] as string[],
    dismissed: false,
  };
  const detailedWhileGatesClosed = firstWordDigestAlert({
    ...silent,
    simplified: false,
    dialogueReady: false,
    matchesReady: false,
  });
  assert.equal(detailedWhileGatesClosed.showFirstWord, true);

  const lockStop = explainFirstWordChain({
    ...silent,
    dialogueReady: false,
    matchesReady: true,
  });
  assert.equal(lockStop.stop, 'verrou-dialogue');
  assert.equal(lockStop.detailedShow, true);
  assert.equal(lockStop.simplifiedShow, false);
  assert.equal(lockStop.detailedEligible, 1);
  assert.equal(lockStop.simplifiedEligible, 1);
  assert.deepEqual(lockStop.exclusions, [
    { id: 'sandrine', reason: 'verrou socialListReady' },
  ]);

  const snapshotStop = explainFirstWordChain({
    ...silent,
    dialogueReady: true,
    matchesReady: false,
  });
  assert.equal(snapshotStop.stop, 'snapshot-matchs');
  assert.equal(snapshotStop.detailedShow, true);
  assert.equal(snapshotStop.simplifiedShow, false);
  assert.deepEqual(snapshotStop.exclusions, [
    { id: 'sandrine', reason: 'snapshot matchs absent' },
  ]);

  const dismissed = explainFirstWordChain({
    ...silent,
    dialogueReady: true,
    matchesReady: true,
    dismissed: true,
  });
  assert.equal(dismissed.stop, 'fermee-session');
  assert.equal(dismissed.hidesDetailedToo, true);
  assert.equal(dismissed.detailedShow, false);
  assert.equal(dismissed.simplifiedShow, false);

  const freshWrite = explainFirstWordChain({
    ...silent,
    dialogueReady: true,
    matchesReady: true,
    wroteFromMe: ['sandrine'],
    lastSentAt: { sandrine: Date.now() },
  });
  assert.equal(freshWrite.stop, 'affiche');
  assert.equal(freshWrite.detailedShow, false);
  assert.equal(freshWrite.simplifiedShow, false);
  assert.deepEqual(freshWrite.exclusions, []);

  const swallowedRpc = applyBellDialogueRefresh(
    switchBellDialogueAccount('user-1'),
    {
      ok: true,
      accountId: 'user-1',
      wroteFromMe: [],
      wroteToMe: [],
    }
  );
  assert.equal(swallowedRpc.ready, true);
  const afterEmptyFlags = explainFirstWordChain({
    ...silent,
    dialogueReady: swallowedRpc.ready,
    matchesReady: true,
  });
  assert.equal(afterEmptyFlags.stop, 'affiche');
  assert.equal(afterEmptyFlags.simplifiedShow, true);
});

test('accueil : 1er mot sans effets de Mes Matchs, puis la page réutilise la liste', () => {
  assert.deepEqual(matchesPageEffectsFired(false), []);
  const onHome = firstWordDigestAlert({
    simplified: true,
    dialogueReady: true,
    matchesReady: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: [],
    wroteToMe: [],
  });
  assert.equal(onHome.showFirstWord, true);
  const detailed = firstWordDigestAlert({
    simplified: false,
    dialogueReady: false,
    matchesReady: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: [],
    wroteToMe: [],
  });
  assert.equal(detailed.showFirstWord, true);
  assert.deepEqual(detailed.firstWordIds, onHome.firstWordIds);

  assert.equal(
    shouldFullLoadMatchesOnPageOpen({
      alreadyLoaded: true,
      openedBefore: false,
      inFlight: false,
    }),
    false
  );
  assert.equal(
    shouldFullLoadMatchesOnPageOpen({
      alreadyLoaded: true,
      openedBefore: true,
      inFlight: false,
    }),
    true
  );
  assert.deepEqual(matchesPageEffectsFired(true).length > 0, true);
});

test('[règle produit] erreur Supabase sur peer_dialogue_flags : 1er mot reste affiché en Simplifié', () => {
  const rpcError = {
    message: 'permission denied',
    code: '42501',
    details: null,
  };
  assert.throws(() =>
    peerDialogueFlagsFromRpc(rpcError, [
      {
        peer_id: 'sandrine',
        two_way: false,
        wrote_to_me: false,
        last_sent_at: new Date().toISOString(),
      },
    ])
  );
  let gate = switchBellDialogueAccount('me');
  gate = applyBellDialogueRefresh(gate, { ok: false, accountId: 'me' });
  assert.equal(gate.ready, false);
  assert.deepEqual(gate.wroteFromMe, []);
  const shownOnFailure = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    dialogueFailed: gate.failed,
    matchesReady: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
    lastSentAt: gate.lastSentAt,
  });
  assert.equal(shownOnFailure.showFirstWord, true);
  assert.equal(shownOnFailure.alert, true);
  assert.deepEqual(shownOnFailure.firstWordIds, ['sandrine']);
});

test('liste vide sans erreur sur peer_dialogue_flags : le verrou s’ouvre', () => {
  const flags = peerDialogueFlagsFromRpc(null, []);
  assert.equal(flags.wroteFromMe.size, 0);
  assert.equal(flags.wroteToMe.size, 0);
  let gate = switchBellDialogueAccount('me');
  gate = applyBellDialogueRefresh(gate, {
    ok: true,
    accountId: 'me',
    wroteFromMe: flags.wroteFromMe,
    wroteToMe: flags.wroteToMe,
    lastSentAt: flags.lastSentAt,
  });
  assert.equal(gate.ready, true);
  const shown = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    matchesReady: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
    lastSentAt: gate.lastSentAt,
  });
  assert.equal(shown.showFirstWord, true);
  assert.deepEqual(shown.firstWordIds, ['sandrine']);
});

test('plus de 1000 dialogues : la liste complète ouvre le verrou, PGRST116 le laisse fermé', () => {
  const peers = Array.from({ length: 1001 }, (_, index) => ({
    peer_id: `peer-${index}`,
    two_way: false,
    wrote_to_me: false,
    last_sent_at: '2026-09-01T12:00:00.000Z',
  }));
  const flags = peerDialogueFlagsFromRpc(null, peers);
  assert.equal(flags.wroteFromMe.size, 1001);
  const open = applyBellDialogueRefresh(switchBellDialogueAccount('me'), {
    ok: true,
    accountId: 'me',
    wroteFromMe: flags.wroteFromMe,
    wroteToMe: flags.wroteToMe,
    lastSentAt: flags.lastSentAt,
  });
  assert.equal(open.ready, true);
  const shown = firstWordDigestAlert({
    simplified: true,
    dialogueReady: open.ready,
    matchesReady: true,
    dismissed: false,
    quietIds: ['sandrine', 'peer-0'],
    wroteFromMe: open.wroteFromMe,
    wroteToMe: open.wroteToMe,
    lastSentAt: open.lastSentAt,
    nowMs: Date.parse('2026-09-26T12:00:00.000Z'),
  });
  assert.equal(shown.showFirstWord, true);
  assert.deepEqual(shown.firstWordIds, ['sandrine']);
  assert.deepEqual(shown.followUpIds, []);
  assert.deepEqual(shown.waitingIds, ['peer-0']);

  const absentProfile = peerDialogueFlagsFromRpc(null, [
    {
      peer_id: 'profil-supprime',
      two_way: false,
      wrote_to_me: true,
      last_sent_at: null,
    },
  ]);
  assert.equal(absentProfile.wroteFromMe.has('profil-supprime'), false);
  assert.equal(absentProfile.wroteToMe.has('profil-supprime'), true);

  assert.throws(() =>
    peerDialogueFlagsFromRpc(
      {
        message: 'The maximum number of rows returned is 1000',
        code: 'PGRST116',
        details: null,
      },
      null
    )
  );
  const closed = applyBellDialogueRefresh(switchBellDialogueAccount('me'), {
    ok: false,
    accountId: 'me',
  });
  assert.equal(closed.ready, false);
  assert.equal(closed.failed, true);
  const shownDespiteError = firstWordDigestAlert({
    simplified: true,
    dialogueReady: closed.ready,
    dialogueFailed: closed.failed,
    matchesReady: true,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: closed.wroteFromMe,
    wroteToMe: closed.wroteToMe,
  });
  assert.equal(shownDespiteError.showFirstWord, true);
  assert.equal(shownDespiteError.alert, true);
  assert.deepEqual(shownDespiteError.firstWordIds, ['sandrine']);
});

test('[règle produit] échec du chargement : les matchs connus restent dans 1er mot', () => {
  let gate = switchBellDialogueAccount('me');
  gate = applyBellDialogueRefresh(gate, { ok: false, accountId: 'me' });
  assert.equal(gate.ready, false);
  assert.equal(gate.failed, true);
  assert.deepEqual(gate.wroteFromMe, []);

  const shown = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    dialogueFailed: gate.failed,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
    lastSentAt: gate.lastSentAt,
  });
  assert.equal(shown.showFirstWord, true);
  assert.equal(shown.alert, true);
  assert.deepEqual(shown.firstWordIds, ['sandrine']);

  const detailed = firstWordDigestAlert({
    simplified: false,
    dialogueReady: gate.ready,
    dialogueFailed: gate.failed,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
  });
  assert.equal(detailed.showFirstWord, true);
});

test('échec puis second chargement : 1er mot apparaît en Simplifié sans relancer l’app', () => {
  let gate = switchBellDialogueAccount('me');
  gate = applyBellDialogueRefresh(gate, { ok: false, accountId: 'me' });
  const shownOnFailure = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    dialogueFailed: gate.failed,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
  });
  assert.equal(shownOnFailure.showFirstWord, true);
  assert.deepEqual(shownOnFailure.firstWordIds, ['sandrine']);

  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate,
      inFlight: false,
      reason: 'visible',
      visibilityState: 'visible',
    }),
    true
  );
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate,
      inFlight: false,
      reason: 'online',
    }),
    true
  );
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate,
      inFlight: true,
      reason: 'visible',
      visibilityState: 'visible',
    }),
    false
  );
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'autre',
      gate,
      inFlight: false,
      reason: 'online',
    }),
    false
  );

  gate = applyBellDialogueRefresh(gate, {
    ok: true,
    accountId: 'me',
    wroteFromMe: [],
    wroteToMe: [],
    lastSentAt: {},
  });
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate,
      inFlight: false,
      reason: 'visible',
      visibilityState: 'visible',
    }),
    false
  );
  const shown = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
  });
  assert.equal(shown.showFirstWord, true);
  assert.deepEqual(shown.firstWordIds, ['sandrine']);
});

test('arrière-plan : aucun nouvel essai ; premier plan : un essai si le verrou est fermé', () => {
  const gate = applyBellDialogueRefresh(switchBellDialogueAccount('me'), {
    ok: false,
    accountId: 'me',
  });
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate,
      inFlight: false,
      reason: 'visible',
      visibilityState: 'hidden',
    }),
    false
  );
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate,
      inFlight: false,
      reason: 'visible',
      visibilityState: 'visible',
    }),
    true
  );
  const open = applyBellDialogueRefresh(gate, {
    ok: true,
    accountId: 'me',
    wroteFromMe: [],
    wroteToMe: [],
    lastSentAt: {},
  });
  assert.equal(
    shouldRetryBellDialogue({
      accountId: 'me',
      gate: open,
      inFlight: false,
      reason: 'visible',
      visibilityState: 'visible',
    }),
    false
  );
});

test('changement de compte : B n’affiche rien tant que son chargement n’a pas réussi, sans données de A', () => {
  const sentAt = Date.parse('2026-09-26T08:00:00.000Z');
  let gate = switchBellDialogueAccount('compte-a');
  gate = applyBellDialogueRefresh(gate, {
    ok: true,
    accountId: 'compte-a',
    wroteFromMe: ['sandrine'],
    wroteToMe: [],
    lastSentAt: { sandrine: sentAt },
  });
  assert.equal(gate.ready, true);
  assert.deepEqual(gate.wroteFromMe, ['sandrine']);

  gate = switchBellDialogueAccount('compte-b');
  assert.equal(gate.accountId, 'compte-b');
  assert.equal(gate.ready, false);
  assert.deepEqual(gate.wroteFromMe, []);
  assert.deepEqual(gate.lastSentAt, {});

  const beforeLoad = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    dismissed: false,
    quietIds: ['sandrine'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
    lastSentAt: gate.lastSentAt,
  });
  assert.equal(beforeLoad.showFirstWord, false);
  assert.equal(beforeLoad.alert, false);

  const stale = applyBellDialogueRefresh(gate, {
    ok: true,
    accountId: 'compte-a',
    wroteFromMe: ['sandrine'],
    wroteToMe: [],
    lastSentAt: { sandrine: sentAt },
  });
  assert.equal(stale.ready, false);
  assert.deepEqual(stale.wroteFromMe, []);
  assert.equal(stale.accountId, 'compte-b');

  gate = applyBellDialogueRefresh(stale, {
    ok: true,
    accountId: 'compte-b',
    wroteFromMe: [],
    wroteToMe: [],
    lastSentAt: {},
  });
  const afterLoad = firstWordDigestAlert({
    simplified: true,
    dialogueReady: gate.ready,
    dismissed: false,
    quietIds: ['lea'],
    wroteFromMe: gate.wroteFromMe,
    wroteToMe: gate.wroteToMe,
  });
  assert.equal(afterLoad.showFirstWord, true);
  assert.deepEqual(afterLoad.firstWordIds, ['lea']);
  assert.equal(afterLoad.firstWordIds.includes('sandrine'), false);
});

test('[règle produit] message non lu et visite ne retirent personne de 1er mot', () => {
  assert.deepEqual(firstWordNotificationIds(['lea', 'paul']), ['lea', 'paul']);
  const alert = firstWordDigestAlert({
    simplified: true,
    dialogueReady: true,
    dismissed: false,
    quietIds: ['lea', 'paul'],
    wroteFromMe: [],
    wroteToMe: ['lea'],
  });
  assert.deepEqual(alert.firstWordIds, ['lea', 'paul']);
  assert.deepEqual(alert.followUpIds, []);
  const detailed = firstWordDigestAlert({
    simplified: false,
    dialogueReady: false,
    dismissed: false,
    quietIds: ['lea', 'paul'],
    wroteFromMe: [],
    wroteToMe: ['lea'],
  });
  assert.deepEqual(detailed.firstWordIds, ['lea', 'paul']);
});

test('[règle produit] 1er mot revient à chaque session et à chaque reconnexion', () => {
  assert.equal(firstWordDismissedAfterSessionStart(true), false);
  assert.equal(firstWordDismissedAfterSessionStart(false), false);
});

test('[règle produit] envoi dans la session : plus de 1er mot, attente en Simplifié, rien en Détaillé', () => {
  const shared = {
    dialogueReady: true,
    matchesReady: true,
    dismissed: false,
    quietIds: ['suzanne', 'lea'],
    wroteFromMe: [] as string[],
    wroteToMe: [] as string[],
    wroteThisSession: ['suzanne'],
    nowMs: FIRST_WORD_NOW,
  };
  const simplified = firstWordDigestAlert({ ...shared, simplified: true });
  assert.deepEqual(simplified.firstWordIds, ['lea']);
  assert.deepEqual(simplified.waitingIds, ['suzanne']);
  assert.deepEqual(simplified.followUpIds, []);
  assert.equal(simplified.showWaiting, true);
  const detailed = firstWordDigestAlert({ ...shared, simplified: false });
  assert.deepEqual(detailed.firstWordIds, ['lea']);
  assert.deepEqual(detailed.followUpIds, []);
  assert.deepEqual(detailed.waitingIds, []);
  assert.equal(detailed.showWaiting, false);
});

test('[règle produit] digest silencieux : une personne, un seul état', () => {
  const now = Date.parse('2026-09-21T12:00:00.000Z');
  const inWindow = now - FOLLOW_UP_MIN_AGE_MS - 60 * 60 * 1000;
  const { firstWordIds, followUpIds, waitingIds } = partitionQuietDigestIds(
    ['suzanne', 'alexandra', 'paul'],
    ['suzanne', 'paul'],
    ['alexandra'],
    { suzanne: inWindow, paul: inWindow },
    now
  );
  assert.deepEqual(firstWordIds, ['alexandra']);
  assert.deepEqual(followUpIds, ['suzanne', 'paul']);
  assert.deepEqual(waitingIds, []);
  const copy = followUpNotificationCopy(['Suzanne']);
  assert.equal(copy.title, 'Relance possible');
  assert.match(copy.body, /Suzanne n'a pas encore répondu/);
  assert.equal(/1er mot|premier mot|lancer la conversation/i.test(copy.title), false);
  assert.equal(/1er mot|premier mot|lancer la conversation/i.test(copy.body), false);
});

const FIRST_WORD_NOW = Date.parse('2026-09-21T12:00:00.000Z');

function firstWordInBothModes(input: {
  wroteFromMe?: string[];
  wroteToMe?: string[];
  lastSentAt?: Record<string, number>;
}) {
  const shared = {
    dialogueReady: true,
    matchesReady: true,
    dismissed: false,
    quietIds: ['lea'],
    wroteFromMe: input.wroteFromMe ?? [],
    wroteToMe: input.wroteToMe ?? [],
    lastSentAt: input.lastSentAt ?? {},
    nowMs: FIRST_WORD_NOW,
  };
  return {
    simplified: firstWordDigestAlert({ ...shared, simplified: true }),
    detailed: firstWordDigestAlert({ ...shared, simplified: false }),
  };
}

test('[règle produit] 1er mot : personne n’a écrit, le match reste', () => {
  const { simplified, detailed } = firstWordInBothModes({});
  assert.deepEqual(simplified.firstWordIds, ['lea']);
  assert.deepEqual(simplified.followUpIds, []);
  assert.deepEqual(simplified.waitingIds, []);
  assert.equal(simplified.showFirstWord, true);
  assert.deepEqual(detailed.firstWordIds, ['lea']);
  assert.deepEqual(detailed.followUpIds, []);
  assert.deepEqual(detailed.waitingIds, []);
  assert.equal(detailed.showFirstWord, true);
});

test('[règle produit] 1er mot : j’ai écrit seul, avant 72 h, attente en Simplifié seulement', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteFromMe: ['lea'],
    lastSentAt: { lea: FIRST_WORD_NOW - FOLLOW_UP_MIN_AGE_MS + 1000 },
  });
  assert.deepEqual(simplified.firstWordIds, []);
  assert.deepEqual(simplified.followUpIds, []);
  assert.deepEqual(simplified.waitingIds, ['lea']);
  assert.equal(simplified.showWaiting, true);
  assert.deepEqual(detailed.firstWordIds, []);
  assert.deepEqual(detailed.followUpIds, []);
  assert.deepEqual(detailed.waitingIds, []);
  assert.equal(detailed.alert, false);
});

test('[règle produit] 1er mot : exactement 72 h, Relance seule dans les deux modes', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteFromMe: ['lea'],
    lastSentAt: { lea: FIRST_WORD_NOW - FOLLOW_UP_MIN_AGE_MS },
  });
  assert.deepEqual(simplified.firstWordIds, []);
  assert.deepEqual(simplified.followUpIds, ['lea']);
  assert.deepEqual(simplified.waitingIds, []);
  assert.deepEqual(detailed.firstWordIds, []);
  assert.deepEqual(detailed.followUpIds, ['lea']);
  assert.equal(detailed.showFollowUp, true);
  assert.equal(detailed.showFirstWord, false);
});

test('[règle produit] 1er mot : j’ai écrit seul, entre 72 h et 14 jours, Relance seule', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteFromMe: ['lea'],
    lastSentAt: { lea: FIRST_WORD_NOW - FOLLOW_UP_MIN_AGE_MS - 1000 },
  });
  assert.deepEqual(simplified.firstWordIds, []);
  assert.deepEqual(simplified.followUpIds, ['lea']);
  assert.deepEqual(simplified.waitingIds, []);
  assert.equal(simplified.showFollowUp, true);
  assert.equal(simplified.showFirstWord, false);
  assert.deepEqual(detailed.firstWordIds, []);
  assert.deepEqual(detailed.followUpIds, ['lea']);
  assert.equal(detailed.showFollowUp, true);
  assert.equal(detailed.showFirstWord, false);
});

test('[règle produit] 1er mot : exactement 14 jours, Relance seule dans les deux modes', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteFromMe: ['lea'],
    lastSentAt: { lea: FIRST_WORD_NOW - FOLLOW_UP_MAX_AGE_MS },
  });
  assert.deepEqual(simplified.followUpIds, ['lea']);
  assert.deepEqual(simplified.firstWordIds, []);
  assert.deepEqual(detailed.followUpIds, ['lea']);
  assert.equal(detailed.showFirstWord, false);
});

test('[règle produit] 1er mot : j’ai écrit seul, après 14 jours, attente en Simplifié, jamais de retour en 1er mot', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteFromMe: ['lea'],
    lastSentAt: { lea: FIRST_WORD_NOW - FOLLOW_UP_MAX_AGE_MS - 1000 },
  });
  assert.deepEqual(simplified.firstWordIds, []);
  assert.deepEqual(simplified.followUpIds, []);
  assert.deepEqual(simplified.waitingIds, ['lea']);
  assert.deepEqual(detailed.firstWordIds, []);
  assert.deepEqual(detailed.followUpIds, []);
  assert.deepEqual(detailed.waitingIds, []);
  assert.equal(detailed.alert, false);
});

test('[règle produit] 1er mot : l’autre a écrit seul, le match reste', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteToMe: ['lea'],
  });
  assert.deepEqual(simplified.firstWordIds, ['lea']);
  assert.deepEqual(simplified.followUpIds, []);
  assert.equal(simplified.showFirstWord, true);
  assert.deepEqual(detailed.firstWordIds, ['lea']);
  assert.deepEqual(detailed.followUpIds, []);
});

test('[règle produit] 1er mot : les deux ont écrit, le match sort', () => {
  const { simplified, detailed } = firstWordInBothModes({
    wroteFromMe: ['lea'],
    wroteToMe: ['lea'],
  });
  assert.deepEqual(simplified.firstWordIds, []);
  assert.deepEqual(simplified.followUpIds, []);
  assert.equal(simplified.showFirstWord, false);
  assert.equal(simplified.alert, false);
  assert.deepEqual(detailed.firstWordIds, []);
  assert.deepEqual(detailed.followUpIds, []);
  assert.equal(detailed.showFirstWord, false);
});

test('[règle produit] relance : 72 h mini, 14 j max, un nouvel envoi remet le délai à zéro', () => {
  const now = Date.parse('2026-09-21T12:00:00.000Z');
  const tooSoon = now - FOLLOW_UP_MIN_AGE_MS + 1000;
  const inWindow = now - FOLLOW_UP_MIN_AGE_MS - 1000;
  const tooLate = now - FOLLOW_UP_MAX_AGE_MS - 1000;
  assert.equal(isFollowUpInWindow(tooSoon, now), false);
  assert.equal(isFollowUpInWindow(inWindow, now), true);
  assert.equal(isFollowUpInWindow(tooLate, now), false);
  assert.equal(isFollowUpInWindow(null, now), false);
  const split = partitionQuietDigestIds(
    ['soon', 'ok', 'late', 'fresh-write'],
    ['soon', 'ok', 'late', 'fresh-write'],
    [],
    {
      soon: tooSoon,
      ok: inWindow,
      late: tooLate,
      'fresh-write': now,
    },
    now
  );
  assert.deepEqual(split.firstWordIds, []);
  assert.deepEqual(split.followUpIds, ['ok']);
  assert.deepEqual(split.waitingIds, ['soon', 'late', 'fresh-write']);
});

test('[règle produit] plusieurs personnes : chacune n’apparaît que dans une seule case', () => {
  const now = FIRST_WORD_NOW;
  const split = partitionQuietDigestIds(
    ['vierge', 'suzanne', 'repondu'],
    ['suzanne', 'repondu'],
    ['repondu'],
    {
      suzanne: now - FOLLOW_UP_MIN_AGE_MS - 1000,
      repondu: now - 1000,
    },
    now
  );
  assert.deepEqual(split.firstWordIds, ['vierge']);
  assert.deepEqual(split.followUpIds, ['suzanne']);
  assert.deepEqual(split.waitingIds, []);
});

test('relance : aucune mention de 1er mot dans FR / EN / ES', async () => {
  const { i18n } = await import('./../i18n/t.ts');
  const { ensureLocale } = await import('./../i18n/loadLocale.ts');
  const forbidden = [
    '1er mot',
    'premier mot',
    'lancer la conversation',
    'first message',
    'start the conversation',
    '1er mensaje',
    'primer mensaje',
    'iniciar la conversación',
  ];
  for (const lng of ['fr', 'en', 'es'] as const) {
    await ensureLocale(lng);
    await i18n.changeLanguage(lng);
    const copy = followUpNotificationCopy(['Suzanne']);
    const blob = `${copy.title} ${copy.body}`.toLowerCase();
    for (const phrase of forbidden) {
      assert.equal(
        blob.includes(phrase.toLowerCase()),
        false,
        `${lng}: « ${phrase} » dans « ${copy.title} / ${copy.body} »`
      );
    }
  }
  await i18n.changeLanguage('fr');
});

test('relance et attente : trois cas de prénoms, trois langues, variante stable', async () => {
  const { i18n } = await import('./../i18n/t.ts');
  const { ensureLocale } = await import('./../i18n/loadLocale.ts');
  const followTitles = {
    fr: 'Relance possible',
    en: 'You can follow up',
    es: 'Puedes volver a escribir',
  };
  const waitTitles = {
    fr: 'En attente de réponse',
    en: 'Waiting for a reply',
    es: 'Esperando respuesta',
  };
  const leads = {
    fr: [
      "Suzanne n'a pas encore répondu à ton message.",
      "Suzanne et Samantha n'ont pas encore répondu à tes messages.",
      'Pas encore de réponse à ton message.',
    ],
    en: [
      "Suzanne hasn't replied to your message yet.",
      "Suzanne and Samantha haven't replied to your messages yet.",
      'No reply to your message yet.',
    ],
    es: [
      'Suzanne aún no ha respondido a tu mensaje.',
      'Suzanne y Samantha aún no han respondido a tus mensajes.',
      'Aún no hay respuesta a tu mensaje.',
    ],
  };
  const nameCases = [['Suzanne'], ['Suzanne', 'Samantha'], []] as const;
  for (const lng of ['fr', 'en', 'es'] as const) {
    await ensureLocale(lng);
    await i18n.changeLanguage(lng);
    for (let i = 0; i < nameCases.length; i += 1) {
      const names = [...nameCases[i]];
      for (const variant of [0, 1, 2]) {
        const follow = followUpNotificationCopy(names, variant);
        const waiting = waitingReplyNotificationCopy(names, variant);
        assert.equal(follow.title, followTitles[lng]);
        assert.equal(waiting.title, waitTitles[lng]);
        assert.equal(follow.body.startsWith(leads[lng][i]), true, follow.body);
        assert.equal(waiting.body.startsWith(leads[lng][i]), true, waiting.body);
      }
    }
    const manyFollow = followUpNotificationCopy(['Suzanne', 'Samantha'], 2);
    const oneFollow = followUpNotificationCopy(['Suzanne'], 2);
    const manyWait = waitingReplyNotificationCopy(['Suzanne', 'Samantha'], 1);
    const oneWait = waitingReplyNotificationCopy(['Suzanne'], 1);
    if (lng === 'fr') {
      assert.match(manyFollow.body, /leur écrire/);
      assert.match(oneFollow.body, /lui écrire/);
      assert.match(manyWait.body, /Laisse-leur/);
      assert.match(oneWait.body, /Laisse-lui/);
    }
    if (lng === 'es') {
      assert.match(manyFollow.body, /escribirles/);
      assert.equal(oneFollow.body.includes('escribirles'), false);
      assert.match(manyWait.body, /Dales/);
      assert.match(oneWait.body, /Dale /);
    }
  }
  const anchor = Date.parse('2026-09-21T12:00:00.000Z');
  const sameSession = quietDigestVariantIndex(['suzanne', 'samantha'], anchor);
  assert.equal(
    quietDigestVariantIndex(['samantha', 'suzanne'], anchor + 3_600_000),
    sameSession
  );
  const nextSession = quietDigestVariantIndex(
    ['suzanne', 'samantha'],
    anchor + 86_400_000
  );
  const dayAfter = quietDigestVariantIndex(
    ['suzanne', 'samantha'],
    anchor + 2 * 86_400_000
  );
  assert.notEqual(sameSession, nextSession);
  assert.notEqual(nextSession, dayAfter);
  await i18n.changeLanguage('fr');
});

test('chiffre cloche : vert = une case, gris = 0', () => {
  assert.equal(
    bellBadgeCardCount([{ rows: [{ kind: 'cat_waiting' }, { kind: 'cat_waiting' }] }]),
    0
  );
  assert.equal(
    bellBadgeCardCount([
      { rows: [{ kind: 'cat_waiting' }, { kind: 'cat_first' }] },
    ]),
    1
  );
  assert.equal(
    bellBadgeCardCount([
      { rows: [{ kind: 'cat_first' }, { kind: 'cat_follow' }] },
    ]),
    2
  );
  assert.equal(
    bellBadgeCardCount([
      { rows: [{ kind: 'cat_follow' }] },
      { rows: [{ kind: 'messages' }] },
    ]),
    2
  );
});

test('Pas cette fois : stock = 1, pas 1 par refus ; un nouveau refus = +1', () => {
  const baseline = { primed: false, seen: new Set<string>() };
  const first = observeRubricMembers(baseline, ['lucy-d', 'edith'], true);
  assert.deepEqual(first.freshIds, []);
  assert.equal(
    bellRubricPoints({
      memberIds: ['lucy-d', 'edith'],
      freshIds: first.freshIds,
    }),
    1
  );
  const second = observeRubricMembers(
    baseline,
    ['lucy-d', 'edith', 'nina'],
    true
  );
  assert.deepEqual(second.freshIds, ['nina']);
  assert.equal(
    bellRubricPoints({
      memberIds: ['lucy-d', 'edith', 'nina'],
      freshIds: second.freshIds,
    }),
    2
  );
});

test('capture : 4× 1er mot + 1 like neuf + 2 refus stock + 4 messages → badge 4', () => {
  const firstIds = ['sabine', 'lucy', 'alexandra', 'sandrine'];
  const people = resolveDigestPeople(firstIds, {
    sabine: 'Sabine',
    lucy: 'Lucy',
    alexandra: 'Alexandra',
    sandrine: 'Sandrine',
  });
  assert.deepEqual(
    people.map((p) => p.name),
    ['Sabine', 'Lucy', 'Alexandra', 'Sandrine']
  );
  const declined = observeRubricMembers(
    { primed: false, seen: new Set() },
    ['edith', 'other-decline'],
    true
  );
  const total = bellHeaderBadgeCount({
    rubrics: [
      { memberIds: ['new-like'], freshIds: ['new-like'] },
      { memberIds: [], freshIds: [] },
      { memberIds: firstIds, freshIds: [] },
      {
        memberIds: ['edith', 'other-decline'],
        freshIds: declined.freshIds,
      },
    ],
    unreadMessageCount: 4,
  });
  assert.equal(bellRubricPoints({ memberIds: ['new-like'], freshIds: ['new-like'] }), 1);
  assert.equal(bellRubricPoints({ memberIds: firstIds, freshIds: [] }), 1);
  assert.equal(
    bellRubricPoints({
      memberIds: ['edith', 'other-decline'],
      freshIds: declined.freshIds,
    }),
    1
  );
  assert.equal(total, 4);
});

test('Patrick Amiens : 4× 1er mot anciens + 1 message = 2, pas 5', () => {
  const firstIds = ['sabine', 'autre', 'samantha', 'sandrine'];
  const unreadMatchCreated = firstIds.map((id) => ({
    kind: 'match_created',
    actor_id: id,
    read_at: null,
  }));
  const wronglyFresh = bellRubricFreshIds({
    unreadItems: unreadMatchCreated,
    unreadKinds: BELL_RUBRIC_UNREAD_KINDS.first,
  });
  assert.equal(wronglyFresh.length, 4);
  assert.equal(
    bellHeaderBadgeCount({
      rubrics: [{ memberIds: firstIds, freshIds: wronglyFresh }],
      unreadMessageCount: 1,
    }),
    5
  );

  const baseline = { primed: false, seen: new Set<string>() };
  const split = observeRubricMembers(baseline, firstIds, true);
  assert.deepEqual(split.freshIds, []);
  assert.equal(
    bellRubricPoints({ memberIds: firstIds, freshIds: split.freshIds }),
    1
  );
  assert.equal(
    bellHeaderBadgeCount({
      rubrics: [
        { memberIds: [], freshIds: [] },
        { memberIds: [], freshIds: [] },
        { memberIds: firstIds, freshIds: split.freshIds },
      ],
      unreadMessageCount: 1,
    }),
    2
  );
});

test('À découvrir : 4 anciens = 1 ; +2 nouveaux après consultation = 3', () => {
  const baseline = { primed: false, seen: new Set<string>() };
  const oldIds = ['a', 'b', 'c', 'd'];
  const first = observeRubricMembers(baseline, oldIds, true);
  assert.deepEqual(first.freshIds, []);
  assert.equal(
    bellRubricPoints({ memberIds: oldIds, freshIds: first.freshIds }),
    1
  );
  const grown = ['a', 'b', 'c', 'd', 'e', 'f'];
  const second = observeRubricMembers(baseline, grown, true);
  assert.deepEqual(second.freshIds, ['e', 'f']);
  assert.equal(
    bellRubricPoints({ memberIds: grown, freshIds: second.freshIds }),
    3
  );
  absorbRubricConsultation(baseline, grown);
  const afterOpen = observeRubricMembers(baseline, grown, true);
  assert.deepEqual(afterOpen.freshIds, []);
  assert.equal(
    bellRubricPoints({ memberIds: grown, freshIds: afterOpen.freshIds }),
    1
  );
});

test('observeRubricMembers : liste vide ne prime pas (évite 4 « nouveaux » au chargement)', () => {
  const baseline = { primed: false, seen: new Set<string>() };
  const empty = observeRubricMembers(baseline, [], true);
  assert.equal(baseline.primed, false);
  assert.deepEqual(empty.freshIds, []);
  const loaded = observeRubricMembers(
    baseline,
    ['sabine', 'autre', 'samantha', 'sandrine'],
    true
  );
  assert.deepEqual(loaded.freshIds, []);
  assert.equal(loaded.stockIds.length, 4);
});

test('badge cloche = 1 par case du panneau (Flash + À découvrir + Pas cette fois = 3)', () => {
  const panel = [
    { rows: [{ kind: 'social' }] },
    { rows: [{ kind: 'cat_new' }] },
    { rows: [{ kind: 'declined' }] },
  ];
  assert.equal(bellPanelCardCount(panel), 3);
});

test('badge cloche : « 6 messages non lus » = 1 case, pas 6', () => {
  assert.equal(bellPanelCardCount([{ rows: [{ kind: 'messages' }] }]), 1);
});
