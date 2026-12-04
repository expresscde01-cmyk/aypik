import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { Compass, Heart, Home, User } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { adultsOnlyMessage, isAdult, parseProfileGender } from '@/lib/dating';
import { effectiveDiscoverMode, type DiscoverMode } from '@/lib/discoverMode';
import { useMembership } from '@/lib/useMembership';
import { fetchMyProfile } from '@/lib/myProfile';
import { useTranslation } from 'react-i18next';
import HomeDashboard from '@/components/HomeDashboard';
import FounderInviteBanner from '@/components/FounderInviteBanner';
import AppTabHeader from '@/components/AppTabHeader';
import UnreadBadge from '@/components/UnreadBadge';
import { SiteFooter } from '@/components/LegalChrome';
import type { Profile } from '@/components/ProfileSetup';
import TemperamentOnboarding from '@/components/TemperamentOnboarding';
import LanguagesOnboarding from '@/components/LanguagesOnboarding';
import AccountPausedScreen from '@/components/AccountPausedScreen';
import PhoneVerification from '@/components/PhoneVerification';
import { PHONE_VERIFICATION_REQUIRED_SINCE } from '@/lib/phone';
import { UnreadMessagesProvider, useUnreadMessages } from '@/lib/messaging';
import { invalidateLiveMatchCount, useLiveMatchCount } from '@/lib/liveMatchCount';
import {
  normalizeOpenMatchesOpts,
  type OpenMatchesOpts,
} from '@/lib/matchesNav';
import { MatchesInboxSyncProvider } from '@/lib/matchesInboxSync';
import { MatchesBoardProvider } from '@/lib/matchesBoard';
import { flushDiscoverPrefs, subscribeSuggestionPrefs } from '@/lib/suggestionPrefs';
import { setProfilePaused } from '@/lib/profilePause';
import { setProfileIncognito } from '@/lib/profileIncognito';
import { setProfileDeactivated } from '@/lib/profileDeactivated';
import { usePresenceHeartbeat } from '@/lib/presence';
import { userErrorMessage } from '@/lib/userError';
import { confirmLeaveUnsavedProfile } from '@/lib/unsavedProfileGuard';
import {
  subscribeColdMessageOffer,
  subscribeHighlightOffer,
} from '@/lib/conversionNav';
import {
  fetchMyAccountFlags,
  loadVisibilityUiMode,
  resolveAccountStatuses,
  saveVisibilityUiMode,
  type VisibilityChoice,
} from '@/lib/accountStatus';

/**
 * Chargées à la demande : ce sont les plus gros écrans de l’app (cartes,
 * filtres, messagerie). Ne pas les inclure dans le bundle initial réduit
 * le poids du premier chargement pour tout le monde, y compris ceux qui
 * ne visitent qu’Accueil. Nécessite 'strict-dynamic' dans la CSP
 * (public/index.php) — voir commentaire dans vite.config.ts.
 */
const DiscoveryPage = lazy(() => import('@/components/DiscoveryPage'));
const MatchesPage = lazy(() => import('@/components/MatchesPage'));
const ProfileSetup = lazy(() => import('@/components/ProfileSetup'));

type Tab = 'home' | 'discover' | 'matches' | 'profile';

function initialTabFromQuery(): Tab {
  if (typeof window === 'undefined') return 'home';
  const params = new URLSearchParams(window.location.search);
  const open = params.get('open');
  if (
    open === 'preferences' ||
    open === 'profile' ||
    open === 'temoignage' ||
    open === 'password' ||
    params.get('highlightOffer')
  ) {
    return 'profile';
  }
  return 'home';
}

export default function AppShell() {
  return (
    <UnreadMessagesProvider>
      <MatchesInboxSyncProvider>
        <AppShellView />
      </MatchesInboxSyncProvider>
    </UnreadMessagesProvider>
  );
}

function AppShellView() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const { status, loading: membershipLoading } = useMembership();
  const [tab, setTab] = useState<Tab>(initialTabFromQuery);
  const [mountedTabs, setMountedTabs] = useState<Set<Tab>>(
    () => new Set([initialTabFromQuery()])
  );
  const [inboxActorId, setInboxActorId] = useState<string | null>(null);
  const [inboxOpenChat, setInboxOpenChat] = useState(false);
  const [inboxHighlight, setInboxHighlight] = useState(false);
  const [inboxHintName, setInboxHintName] = useState<string | null>(null);
  const [inboxPulseCategory, setInboxPulseCategory] = useState<
    'new' | 'wait' | 'first' | null
  >(null);
  const [inboxDeclined, setInboxDeclined] = useState(false);
  const [inboxWaitingIncoming, setInboxWaitingIncoming] = useState(false);
  const [inboxPinActorIds, setInboxPinActorIds] = useState<string[]>([]);
  const [inboxUnreadMailbox, setInboxUnreadMailbox] = useState(false);
  /** Incrémenté à chaque navigation pour rejouer le focus même si l’acteur est identique. */
  const [inboxFocusKey, setInboxFocusKey] = useState(0);
  const unread = useUnreadMessages();
  const liveMatchCount = useLiveMatchCount();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);
  const profileLoadGenRef = useRef(0);
  /** Invalide Accueil / Découvrir / Matchs uniquement après une vraie sauvegarde de profil. */
  const [profileEpoch, setProfileEpoch] = useState(0);
  const [suggestionPrefsEpoch, setSuggestionPrefsEpoch] = useState(0);
  /** Bloc titre Découvrir : masqué au scroll, réaffiché seulement en haut de page. */
  const [discoverIntroCollapsed, setDiscoverIntroCollapsed] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visibilityUi, setVisibilityUi] = useState<
    'deactivated' | 'incognito' | null
  >(null);
  const [accountMenuRequestKey, setAccountMenuRequestKey] = useState(0);
  /** Incrémenté à chaque navigation menu → sous-section profil (rejoue le scroll). */
  const [profileFocusKey, setProfileFocusKey] = useState(0);

  usePresenceHeartbeat(
    Boolean(
      user &&
        profile &&
        !profile.deletion_requested_at &&
        visibilityUi !== 'deactivated'
    )
  );

  const applyDiscoverMode = useCallback((mode: DiscoverMode) => {
    setProfile((prev) => (prev ? { ...prev, discover_mode: mode } : prev));
  }, []);

  const viewerDiscoverMode = effectiveDiscoverMode(
    profile?.discover_mode,
    status,
    membershipLoading
  );

  const persistDiscoverPrefs = useCallback(() => {
    flushDiscoverPrefs(user?.id);
    setSuggestionPrefsEpoch((n) => n + 1);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    return subscribeSuggestionPrefs(user.id, () => {
      setSuggestionPrefsEpoch((n) => n + 1);
    });
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    if (tab !== 'home' && tab !== 'matches') return;
    void invalidateLiveMatchCount(user.id);
  }, [tab, user?.id]);

  const mountTab = useCallback((next: Tab) => {
    setMountedTabs((prev) => {
      if (prev.has(next)) return prev;
      const copy = new Set(prev);
      copy.add(next);
      return copy;
    });
  }, []);

  const openProfileSection = useCallback(
    (section?: 'profile' | 'password' | 'preferences') => {
      setProfileFocusKey((k) => k + 1);
      if (section === 'password' || section === 'preferences') {
        const url = new URL(window.location.href);
        url.searchParams.set('open', section);
        window.history.replaceState({}, '', url.pathname + url.search);
      }
      if (tab === 'discover') persistDiscoverPrefs();
      mountTab('profile');
      setTab('profile');
    },
    [mountTab, persistDiscoverPrefs, tab]
  );

  const openProfileForOffer = useCallback(() => {
    if (tab === 'discover') persistDiscoverPrefs();
    mountTab('profile');
    setTab('profile');
  }, [mountTab, persistDiscoverPrefs, tab]);

  useEffect(() => subscribeHighlightOffer(openProfileForOffer), [
    openProfileForOffer,
  ]);

  useEffect(() => subscribeColdMessageOffer(openProfileForOffer), [
    openProfileForOffer,
  ]);

  const openAccountStatusManager = useCallback(() => {
    if (tab === 'discover') persistDiscoverPrefs();
    if (tab !== 'home' && !confirmLeaveUnsavedProfile()) return;
    mountTab('home');
    setTab('home');
    setAccountMenuRequestKey((k) => k + 1);
  }, [mountTab, persistDiscoverPrefs, tab]);

  const applyVisibilityChoice = useCallback(
    async (choice: VisibilityChoice): Promise<string | null> => {
      if (!user) return t('common.sessionInvalid');
      const pauseErr = await setProfilePaused(user.id, choice === 'paused');
      if (pauseErr) return pauseErr;
      const incognitoErr = await setProfileIncognito(
        user.id,
        choice === 'incognito'
      );
      if (incognitoErr && choice === 'incognito') return incognitoErr;
      const deactivatedErr = await setProfileDeactivated(
        user.id,
        choice === 'deactivated'
      );
      if (deactivatedErr && choice === 'deactivated') return deactivatedErr;
      setPaused(choice === 'paused');
      if (choice === 'deactivated' || choice === 'incognito') {
        saveVisibilityUiMode(user.id, choice);
        setVisibilityUi(choice);
      } else {
        saveVisibilityUiMode(user.id, null);
        setVisibilityUi(null);
      }
      return null;
    },
    [user]
  );

  const loadViewerProfile = useCallback(async (options?: { silent?: boolean }) => {
    if (!user) return null;
    const silent = options?.silent === true;
    const gen = ++profileLoadGenRef.current;
    if (!silent) {
      setProfileLoading(true);
      setProfileLoadError(null);
    }
    const { data, error } = await fetchMyProfile();
    if (gen !== profileLoadGenRef.current) return null;
    if (error) {
      if (!silent) {
        setProfile(null);
        setProfileLoadError(
          userErrorMessage(error, t('common.profileLoadError'))
        );
        setProfileLoading(false);
      }
      return null;
    }
    const row = (data as Profile | null) ?? null;
    setProfile(row);
    if (!silent) setProfileLoading(false);
    return row;
  }, [user]);

  const reloadViewerProfile = useCallback(async (options?: { silent?: boolean }) => {
    const row = await loadViewerProfile(options);
    if (row) setProfileEpoch((n) => n + 1);
    return row;
  }, [loadViewerProfile]);

  const navHidden = useBottomNavAutoHide(tab);

  const openTab = useCallback(
    (next: Tab) => {
      if (next === tab) {
        if (next === 'home') {
          window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
        }
        return;
      }
      if (tab === 'discover' && next !== 'discover') {
        persistDiscoverPrefs();
      }
      if (!confirmLeaveUnsavedProfile()) return;
      mountTab(next);
      setTab(next);
    },
    [mountTab, persistDiscoverPrefs, tab]
  );

  const requestSignOut = () => {
    if (!confirmLeaveUnsavedProfile()) return;
    void signOut();
  };

  const prevTabRef = useRef(tab);
  useEffect(() => {
    const prev = prevTabRef.current;
    prevTabRef.current = tab;
    if (tab === 'home' && prev !== 'home') {
      window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
    }
  }, [tab]);

  useEffect(() => {
    if (!user) return;
    void loadViewerProfile();
    return () => {
      profileLoadGenRef.current += 1;
    };
  }, [user, loadViewerProfile]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void (async () => {
      const row = await fetchMyAccountFlags();
      if (!active) return;
      const isPaused = Boolean(row?.paused_at);
      const dbDeactivated = Boolean(row?.deactivated_at);
      const dbIncognito = Boolean(row?.incognito_at);
      setPaused(isPaused);
      if (isPaused) {
        saveVisibilityUiMode(user.id, null);
        setVisibilityUi(null);
        return;
      }
      if (dbDeactivated) {
        saveVisibilityUiMode(user.id, 'deactivated');
        setVisibilityUi('deactivated');
        return;
      }
      if (dbIncognito) {
        saveVisibilityUiMode(user.id, 'incognito');
        setVisibilityUi('incognito');
        return;
      }
      const ui = loadVisibilityUiMode(user.id);
      if (ui === 'deactivated') {
        void setProfileDeactivated(user.id, true);
        setVisibilityUi('deactivated');
        return;
      }
      if (ui === 'incognito') {
        void setProfileIncognito(user.id, true);
        setVisibilityUi('incognito');
        return;
      }
      setVisibilityUi(ui);
    })();
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (tab !== 'discover') {
      setDiscoverIntroCollapsed(false);
      return;
    }

    let ticking = false;
    /** Masquer après ce décalage ; ne réafficher qu’en haut de page. */
    const hideAfterY = 12;
    const showNearTopY = 8;

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;

        if (y <= showNearTopY) {
          setDiscoverIntroCollapsed(false);
        } else if (y > hideAfterY) {
          setDiscoverIntroCollapsed(true);
        }

        ticking = false;
      });
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [tab]);

  const isPostPhoneRequirementAccount =
    Boolean(user?.created_at) &&
    new Date(user!.created_at) >= new Date(PHONE_VERIFICATION_REQUIRED_SINCE);
  const needsPhoneVerification =
    Boolean(user) && !user?.phone_confirmed_at && isPostPhoneRequirementAccount;
  const needsProfile =
    !profileLoading &&
    !profileLoadError &&
    (!profile || parseProfileGender(profile.gender) == null);
  const needsTemperament =
    !profileLoading &&
    !profileLoadError &&
    Boolean(profile) &&
    parseProfileGender(profile?.gender) != null &&
    profile?.temperament == null;
  const needsLanguages =
    !profileLoading &&
    !profileLoadError &&
    Boolean(profile) &&
    parseProfileGender(profile?.gender) != null &&
    profile?.temperament != null &&
    profile?.languages == null;
  const displayName =
    profile?.display_name?.trim() ||
    user?.email?.split('@')[0] ||
    t('common.member');
  const accountDeleted = Boolean(profile?.deletion_requested_at);
  const accountStatuses = resolveAccountStatuses({
    paused,
    deactivated: !paused && visibilityUi === 'deactivated',
    incognito: !paused && visibilityUi === 'incognito',
  });

  const openMatches = (actorId?: string | null, opts?: OpenMatchesOpts) => {
    const {
      openChat,
      highlight,
      hintName,
      pulseCategory,
      declined,
      waitingIncoming,
      pinActorIds,
      unreadMailbox,
    } = normalizeOpenMatchesOpts(opts);
    setInboxActorId(actorId ?? null);
    setInboxOpenChat(openChat);
    setInboxHighlight(highlight);
    setInboxHintName(hintName);
    setInboxPulseCategory(pulseCategory);
    setInboxDeclined(declined);
    setInboxWaitingIncoming(waitingIncoming);
    setInboxPinActorIds(pinActorIds);
    setInboxUnreadMailbox(unreadMailbox);
    setInboxFocusKey((k) => k + 1);
    if (tab === 'discover') {
      persistDiscoverPrefs();
    }
    if (tab !== 'matches' && !confirmLeaveUnsavedProfile()) return;
    mountTab('matches');
    setTab('matches');
  };

  if (profileLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="w-10 h-10 rounded-full border-4 border-aypik-border border-t-aypik-navy animate-spin" />
      </div>
    );
  }

  if (needsPhoneVerification) {
    return <PhoneVerification />;
  }

  if (profileLoadError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-aypik-banner-bg">
        <div className="w-full max-w-md bg-white rounded-3xl border border-aypik-border shadow-xl shadow-aypik-navy/5 p-8 text-center space-y-4">
          <p className="text-gray-800 text-sm leading-relaxed">
            {profileLoadError}
          </p>
          <button
            type="button"
            onClick={() => void loadViewerProfile()}
            className="w-full py-3 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors"
          >
            {t('common.retry')}
          </button>
          <button
            type="button"
            onClick={requestSignOut}
            className="text-sm font-semibold text-gray-500 hover:text-gray-800 underline underline-offset-2"
          >
            {t('common.signOut')}
          </button>
        </div>
      </div>
    );
  }

  if (needsProfile) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-gray-50">
            <div className="w-10 h-10 rounded-full border-4 border-aypik-border border-t-aypik-navy animate-spin" />
          </div>
        }
      >
        <ProfileSetup
          onDone={async () => {
            await reloadViewerProfile();
          }}
        />
      </Suspense>
    );
  }

  if (accountDeleted) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-aypik-banner-bg">
        <div className="w-full max-w-md bg-white rounded-3xl border border-aypik-border shadow-xl shadow-aypik-navy/5 p-8 text-center space-y-4">
          <p className="text-gray-800 text-sm leading-relaxed">
            {t('common.accountDeleted')}
          </p>
          <button
            type="button"
            onClick={requestSignOut}
            className="w-full py-3 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors"
          >
            {t('common.signOut')}
          </button>
        </div>
      </div>
    );
  }

  if (profile && !isAdult(profile.birth_date)) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-aypik-banner-bg">
        <div className="w-full max-w-md bg-white rounded-3xl border border-aypik-border shadow-xl shadow-aypik-navy/5 p-8 text-center space-y-4">
          <p className="text-gray-800 text-sm leading-relaxed">
            {adultsOnlyMessage()}
          </p>
          <button
            type="button"
            onClick={requestSignOut}
            className="w-full py-3 rounded-xl bg-gray-900 text-white text-sm font-semibold hover:bg-gray-800 transition-colors"
          >
            {t('common.signOut')}
          </button>
        </div>
      </div>
    );
  }

  if (needsTemperament) {
    return (
      <TemperamentOnboarding
        gender={parseProfileGender(profile?.gender)}
        onDone={() => {
          void reloadViewerProfile();
        }}
      />
    );
  }

  if (needsLanguages) {
    return (
      <LanguagesOnboarding
        countryCode={profile?.country_code}
        onDone={() => {
          void reloadViewerProfile();
        }}
      />
    );
  }

  if (visibilityUi === 'deactivated') {
    return (
      <AccountPausedScreen
        onReactivate={() => applyVisibilityChoice('visible')}
      />
    );
  }

  return (
    <MatchesBoardProvider profileEpoch={profileEpoch}>
    <div
      className={`min-h-screen flex flex-col ${
        tab === 'home' ? 'bg-[#FFF8F6]' : 'bg-gray-50'
      }`}
    >
      <FounderInviteBanner
        founderNumber={
          membershipLoading || !status.is_founder ? null : status.founder_number
        }
        givenName={profile?.display_name?.trim() ?? ''}
      />
      <main className="flex-1 min-h-0">
        {mountedTabs.has('home') && (
          <div className={tab === 'home' ? 'min-h-full flex flex-col' : 'hidden'}>
            <HomeDashboard
              displayName={displayName}
              greetingNameColor={profile?.greeting_name_color}
              gender={profile?.gender}
              viewerProfile={profile}
              onHome={() => openTab('home')}
              onSignOut={requestSignOut}
              onOpenDiscover={() => openTab('discover')}
              onOpenMatches={openMatches}
              onOpenProfile={() => openProfileSection()}
              onOpenPassword={() => openProfileSection('password')}
              onOpenNotifications={() => openProfileSection('preferences')}
              unreadBySender={unread.bySender}
              profileEpoch={profileEpoch}
              suggestionPrefsEpoch={suggestionPrefsEpoch}
              notificationsActive={tab === 'home'}
              paused={paused}
              visibilityUi={visibilityUi}
              onVisibilityChange={applyVisibilityChoice}
              accountMenuRequestKey={accountMenuRequestKey}
              accountStatuses={accountStatuses}
              onAccountStatusClick={openAccountStatusManager}
              discoverMode={viewerDiscoverMode}
              onDiscoverModeChange={applyDiscoverMode}
              acceptsMessagesWithoutMatch={
                profile?.accepts_messages_without_match === true
              }
              messagesWithoutMatchNoticeSeen={
                profile?.messages_without_match_notice_seen === true
              }
              onAcceptMessagesWithoutMatch={(value) => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, accepts_messages_without_match: value }
                    : prev
                );
              }}
              onMessagesWithoutMatchNoticeSeen={() => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, messages_without_match_notice_seen: true }
                    : prev
                );
              }}
            />
          </div>
        )}
        {mountedTabs.has('discover') && (
          <div
            className={
              tab === 'discover' ? 'min-h-full flex flex-col' : 'hidden'
            }
          >
            <AppTabHeader
              variant="discover"
              onHome={() => openTab('home')}
              onOpenInbox={openMatches}
              notificationsActive={tab === 'discover'}
              accountStatuses={accountStatuses}
              onAccountStatusClick={openAccountStatusManager}
              displayName={displayName}
              onSignOut={requestSignOut}
              onOpenProfile={() => openProfileSection()}
              onOpenPassword={() => openProfileSection('password')}
              onOpenNotifications={() => openProfileSection('preferences')}
              paused={paused}
              visibilityUi={visibilityUi}
              onVisibilityChange={applyVisibilityChoice}
              accountMenuRequestKey={accountMenuRequestKey}
              discoverMode={viewerDiscoverMode}
              onDiscoverModeChange={applyDiscoverMode}
              acceptsMessagesWithoutMatch={
                profile?.accepts_messages_without_match === true
              }
              messagesWithoutMatchNoticeSeen={
                profile?.messages_without_match_notice_seen === true
              }
              onAcceptMessagesWithoutMatch={(value) => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, accepts_messages_without_match: value }
                    : prev
                );
              }}
              onMessagesWithoutMatchNoticeSeen={() => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, messages_without_match_notice_seen: true }
                    : prev
                );
              }}
            >
              <div
                className={`discover-intro${
                  discoverIntroCollapsed ? ' discover-intro--collapsed' : ''
                }`}
                aria-hidden={discoverIntroCollapsed}
              >
                <div className="discover-intro-inner">
                  <div className="discover-intro-motion pt-3 pb-2 sm:pb-2.5">
                    <h1 className="text-2xl font-bold text-gray-900 tracking-tight">
                      {t('discover.title')}
                    </h1>
                    <span
                      className="mt-1.5 block h-0.5 w-8 rounded-full bg-aypik-navy"
                      aria-hidden
                    />
                    <p className="mt-1.5 text-sm text-gray-500 leading-snug">
                      {t('discover.subtitle')}
                    </p>
                    <p className="mt-2 text-xs text-gray-500 leading-relaxed italic">
                      <em>
                        {t('discover.filtersApplyNote')}
                      </em>
                    </p>
                  </div>
                </div>
              </div>
            </AppTabHeader>
            <Suspense fallback={<TabLoadingFallback />}>
              <DiscoveryPage
                unreadBySender={unread.bySender}
                onOpenUnreadChat={(actorId) => openMatches(actorId, true)}
                profileEpoch={profileEpoch}
                pageActive={tab === 'discover'}
                myProfile={profile}
              />
            </Suspense>
          </div>
        )}
        {mountedTabs.has('matches') && (
          <div
            className={
              tab === 'matches' ? 'min-h-full flex flex-col' : 'hidden'
            }
          >
            <AppTabHeader
              onHome={() => openTab('home')}
              onOpenInbox={openMatches}
              notificationsActive={tab === 'matches'}
              accountStatuses={accountStatuses}
              onAccountStatusClick={openAccountStatusManager}
              displayName={displayName}
              onSignOut={requestSignOut}
              onOpenProfile={() => openProfileSection()}
              onOpenPassword={() => openProfileSection('password')}
              onOpenNotifications={() => openProfileSection('preferences')}
              paused={paused}
              visibilityUi={visibilityUi}
              onVisibilityChange={applyVisibilityChoice}
              accountMenuRequestKey={accountMenuRequestKey}
              discoverMode={viewerDiscoverMode}
              onDiscoverModeChange={applyDiscoverMode}
              acceptsMessagesWithoutMatch={
                profile?.accepts_messages_without_match === true
              }
              messagesWithoutMatchNoticeSeen={
                profile?.messages_without_match_notice_seen === true
              }
              onAcceptMessagesWithoutMatch={(value) => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, accepts_messages_without_match: value }
                    : prev
                );
              }}
              onMessagesWithoutMatchNoticeSeen={() => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, messages_without_match_notice_seen: true }
                    : prev
                );
              }}
            />
            <Suspense fallback={<TabLoadingFallback />}>
              <MatchesPage
                pageActive={tab === 'matches'}
                focusActorId={inboxActorId}
                focusOpenChat={inboxOpenChat}
                focusHighlight={inboxHighlight}
                focusHintName={inboxHintName}
                focusPulseCategory={inboxPulseCategory}
                focusDeclined={inboxDeclined}
                focusWaitingIncoming={inboxWaitingIncoming}
                focusPinActorIds={inboxPinActorIds}
                focusUnreadMailbox={inboxUnreadMailbox}
                focusKey={inboxFocusKey}
                profileEpoch={profileEpoch}
                viewerDiscoverMode={viewerDiscoverMode}
                onChatClosed={() => void unread.refresh()}
                onFocusActorConsumed={() => {
                  setInboxActorId(null);
                  setInboxOpenChat(false);
                  setInboxHighlight(false);
                  setInboxHintName(null);
                  setInboxPulseCategory(null);
                  setInboxDeclined(false);
                  setInboxWaitingIncoming(false);
                  setInboxPinActorIds([]);
                  setInboxUnreadMailbox(false);
                }}
              />
            </Suspense>
          </div>
        )}
        {tab === 'profile' && (
          <div className="min-h-full flex flex-col">
            <AppTabHeader
              onHome={() => openTab('home')}
              onOpenInbox={openMatches}
              notificationsActive={tab === 'profile'}
              accountStatuses={accountStatuses}
              onAccountStatusClick={openAccountStatusManager}
              displayName={displayName}
              onSignOut={requestSignOut}
              onOpenProfile={() => openProfileSection()}
              onOpenPassword={() => openProfileSection('password')}
              onOpenNotifications={() => openProfileSection('preferences')}
              paused={paused}
              visibilityUi={visibilityUi}
              onVisibilityChange={applyVisibilityChoice}
              accountMenuRequestKey={accountMenuRequestKey}
              discoverMode={viewerDiscoverMode}
              onDiscoverModeChange={applyDiscoverMode}
              acceptsMessagesWithoutMatch={
                profile?.accepts_messages_without_match === true
              }
              messagesWithoutMatchNoticeSeen={
                profile?.messages_without_match_notice_seen === true
              }
              onAcceptMessagesWithoutMatch={(value) => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, accepts_messages_without_match: value }
                    : prev
                );
              }}
              onMessagesWithoutMatchNoticeSeen={() => {
                setProfile((prev) =>
                  prev
                    ? { ...prev, messages_without_match_notice_seen: true }
                    : prev
                );
              }}
            />
            <Suspense fallback={<TabLoadingFallback />}>
              <ProfileSetup
                allowAccountDeletion
                profileFocusKey={profileFocusKey}
                onPhotoSaved={(url) => {
                  setProfile((prev) =>
                    prev ? { ...prev, photo_url: url } : prev
                  );
                }}
                onDone={async () => {
                  await reloadViewerProfile({ silent: true });
                }}
              />
            </Suspense>
          </div>
        )}
      </main>

      <SiteFooter compact blend={tab === 'home'} />

      <nav
        className={`app-bottom-nav bg-white/90 backdrop-blur-md border-t border-gray-100 sticky bottom-0 z-20${
          navHidden ? ' app-bottom-nav--hidden' : ''
        }`}
      >
        <div className="max-w-2xl mx-auto px-2 h-16 flex items-center justify-around">
          <NavButton
            icon={<Home className="w-5 h-5" />}
            label={t('common.nav.home')}
            active={tab === 'home'}
            onClick={() => openTab('home')}
          />
          <NavButton
            icon={<Compass className="w-5 h-5" />}
            label={t('common.nav.discover')}
            active={tab === 'discover'}
            onClick={() => openTab('discover')}
          />
          <NavButton
            icon={<Heart className="w-5 h-5" />}
            label={t('common.nav.matches')}
            active={tab === 'matches'}
            badge={liveMatchCount}
            onClick={() => openMatches()}
          />
          <NavButton
            icon={<User className="w-5 h-5" />}
            label={t('common.nav.profile')}
            active={tab === 'profile'}
            onClick={() => {
              if (tab === 'discover') {
                persistDiscoverPrefs();
              }
              setTab('profile');
            }}
          />
        </div>
      </nav>
    </div>
    </MatchesBoardProvider>
  );
}

/**
 * Auto-hide de la barre du bas (même composant sticky sur tous les viewports).
 * Scroll (haut ou bas) au-delà de 8px cumulés → cache.
 * Haut / bas de page, ou changement d’onglet → réaffiche.
 * lastY n’est mis à jour qu’au franchissement du seuil ou à une inversion
 * de direction, pour que les petits deltas (trackpad) s’accumulent.
 */
function useBottomNavAutoHide(resetKey: unknown) {
  const [hidden, setHidden] = useState(false);
  const lastY = useRef(0);
  const sampleY = useRef(0);

  useEffect(() => {
    setHidden(false);
    const startY = Math.max(0, window.scrollY);
    lastY.current = startY;
    sampleY.current = startY;
    let ticking = false;
    const edgePx = 32;

    const apply = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY);
      const viewportH = window.visualViewport?.height ?? window.innerHeight;
      const maxY = Math.max(
        0,
        document.documentElement.scrollHeight - viewportH
      );
      const atTop = y <= edgePx;
      const atBottom = y >= maxY - edgePx;
      const notScrollable = maxY < 16;

      if (notScrollable || atTop || atBottom) {
        lastY.current = y;
        sampleY.current = y;
        setHidden(false);
        return;
      }

      const fromOrigin = y - lastY.current;
      const fromSample = y - sampleY.current;
      sampleY.current = y;

      if (
        fromSample !== 0 &&
        fromOrigin !== 0 &&
        Math.sign(fromOrigin) !== Math.sign(fromSample)
      ) {
        lastY.current = y;
        return;
      }

      if (Math.abs(y - lastY.current) > 8) {
        lastY.current = y;
        setHidden(true);
      }
    };

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(apply);
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.visualViewport?.addEventListener('resize', onScroll);
    apply();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.visualViewport?.removeEventListener('resize', onScroll);
    };
  }, [resetKey]);

  return hidden;
}

/** Repli affiché pendant le chargement à la demande d’un onglet lourd. */
function TabLoadingFallback() {
  return (
    <div className="flex-1 flex items-center justify-center py-16">
      <div className="w-8 h-8 rounded-full border-4 border-aypik-border border-t-aypik-navy animate-spin" />
    </div>
  );
}

function NavButton({
  icon,
  label,
  active,
  onClick,
  badge = 0,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex flex-col items-center gap-0.5 px-3 sm:px-5 py-2 rounded-lg transition-all ${
        active ? 'text-aypik-navy' : 'text-gray-400 hover:text-gray-600'
      }`}
    >
      <span className="relative">
        {icon}
        {badge > 0 && (
          <UnreadBadge
            count={badge}
            className="absolute -top-1.5 -right-2 text-[9px] h-[1.05rem] min-w-[1.05rem]"
          />
        )}
      </span>
      <span className="text-[11px] sm:text-xs font-medium">{label}</span>
    </button>
  );
}
