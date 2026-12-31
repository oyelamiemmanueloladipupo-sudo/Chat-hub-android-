import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  CircleDot,
  Laptop,
  Megaphone,
  MessageSquare,
  Phone,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  ensureUserDocuments,
  loadCachedUserAccount,
  logCallRecord,
  saveCachedUserAccount,
  seedStarterWorkspace,
} from './lib/firestoreService';
import { signOutGoogleNative } from './lib/googleAuth';
import {
  BackupSnapshot,
  Broadcast,
  CallRecord,
  Chat,
  Community,
  Contact,
  NavTab,
  NotificationItem,
  Story,
  UserAccount,
} from './types';
import { AdminView } from './components/AdminView';
import { AppLockScreen } from './components/AppLockScreen';
import { Avatar } from './components/Avatar';
import { BrandMark } from './components/BrandMark';
import {
  getLockTimeoutMs,
  isBiometricAutoLockEnabled,
  isBiometricEnabled,
} from './lib/biometricAuth';
import { isFaceUnlockEnabled } from './lib/faceUnlock';
import {
  ChatAppearancePrefs,
  loadAppearancePrefs,
  saveAppearancePrefs,
} from './lib/chatThemes';
import { CallModal } from './components/CallModal';
import { CallsView } from './components/CallsView';
import { ChathubAiView } from './components/ChathubAiView';
import { ChatsView } from './components/ChatsView';
import { CommunitiesView } from './components/CommunitiesView';
import { ContactsView } from './components/ContactsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LinkDeviceModal } from './components/LinkDeviceModal';
import { SettingsView } from './components/SettingsView';
import { StoriesView } from './components/StoriesView';
import { WelcomeAuthView } from './components/WelcomeAuthView';

function ChathubShell() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [loadingAccount, setLoadingAccount] = useState(false);

  const [tab, setTab] = useState<NavTab>('chats');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [activeCall, setActiveCall] = useState<{
    peerName: string;
    peerColor: string;
    type: 'voice' | 'video';
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dismissBroadcastId, setDismissBroadcastId] = useState<string | null>(null);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const hiddenAtRef = React.useRef<number | null>(null);
  const hasCheckedLaunchLockRef = React.useRef(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chathub_theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [appearancePrefs, setAppearancePrefs] = useState<ChatAppearancePrefs>(() =>
    loadAppearancePrefs(),
  );

  const handleChangeAppearancePrefs = (next: ChatAppearancePrefs) => {
    setAppearancePrefs(next);
    saveAppearancePrefs(next);
  };

  // Live Firestore collections
  const [chats, setChats] = useState<Chat[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);

  const initialLinkSessionId = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('linkSession');
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('chathub_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const cachedAcct = loadCachedUserAccount(user.uid);
        if (cachedAcct) {
          setAccount(cachedAcct);
          if (
            !hasCheckedLaunchLockRef.current &&
            isBiometricAutoLockEnabled(user.uid) &&
            (isBiometricEnabled(user.uid) ||
              isFaceUnlockEnabled(user.uid) ||
              Boolean(cachedAcct.chatLockPin))
          ) {
            setIsAppLocked(true);
          }
          hasCheckedLaunchLockRef.current = true;
          setAuthReady(true);
        } else {
          setLoadingAccount(true);
        }
        try {
          const savedPhone = localStorage.getItem('chathub_phone') || '';
          const savedName = localStorage.getItem('chathub_name') || user.displayName || 'Chathub User';
          const savedAvatar = localStorage.getItem('chathub_avatar') || '';
          const acct = await ensureUserDocuments({
            uid: user.uid,
            email: user.email || '',
            displayName: savedName,
            phone: savedPhone,
            phoneVerified: Boolean(savedPhone),
            avatarUrl: savedAvatar || undefined,
          });
          setAccount(acct);
          saveCachedUserAccount(acct);
          if (
            !hasCheckedLaunchLockRef.current &&
            isBiometricAutoLockEnabled(user.uid) &&
            (isBiometricEnabled(user.uid) ||
              isFaceUnlockEnabled(user.uid) ||
              Boolean(acct.chatLockPin))
          ) {
            setIsAppLocked(true);
          }
          hasCheckedLaunchLockRef.current = true;
          if (savedAvatar) localStorage.removeItem('chathub_avatar');
          await seedStarterWorkspace(user.uid, acct.displayName);
          if (initialLinkSessionId) {
            setShowLinkModal(true);
          }
        } catch (err) {
          console.warn('Account hydration deferred while reconnecting:', err);
          showToast('Connection slow — using cached profile while reconnecting.');
        } finally {
          setLoadingAccount(false);
        }
      } else {
        setAccount(null);
        setChats([]);
        setContacts([]);
        setStories([]);
        setCommunities([]);
        setCalls([]);
        setBackups([]);
        setNotifications([]);
        setBroadcasts([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, [initialLinkSessionId]);

  // Auto-lock when returning from background (with timeout & brief-picker grace window)
  useEffect(() => {
    if (!account) return;
    const handleVisibility = () => {
      const hasAnyLock =
        isBiometricEnabled(account.uid) ||
        isFaceUnlockEnabled(account.uid) ||
        Boolean(account.chatLockPin);
      if (!hasAnyLock || !isBiometricAutoLockEnabled(account.uid)) {
        hiddenAtRef.current = null;
        return;
      }
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAtRef.current !== null) {
        const awayMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        const threshold = Math.max(1500, getLockTimeoutMs(account.uid));
        if (awayMs >= threshold) {
          setIsAppLocked(true);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [account]);

  // Subscribe to real-time Firestore collections when signed in
  const uid = firebaseUser?.uid;
  useEffect(() => {
    if (!authReady || !uid || !account) return;

    const unsubChats = onSnapshot(
      query(
        collection(db, 'chats'),
        where('participantIds', 'array-contains', uid),
        limit(60),
      ),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Chat, 'id'>),
        }));
        setChats(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chats'),
    );

    const unsubContacts = onSnapshot(
      query(collection(db, 'contacts'), where('ownerId', '==', uid), limit(100)),
      (snap) => {
        setContacts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Contact, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'contacts'),
    );

    const unsubStories = onSnapshot(
      query(
        collection(db, 'stories'),
        where('visibility', '==', 'public'),
        orderBy('createdAt', 'desc'),
        limit(40),
      ),
      (snap) => {
        setStories(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Story, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'stories'),
    );

    const unsubCommunities = onSnapshot(
      query(collection(db, 'communities'), where('isPublic', '==', true), limit(40)),
      (snap) => {
        setCommunities(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Community, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'communities'),
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'calls'),
        where('callerId', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(40),
      ),
      (snap) => {
        setCalls(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CallRecord, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'calls'),
    );

    const unsubBackups = onSnapshot(
      query(collection(db, 'backups'), where('ownerId', '==', uid), limit(20)),
      (snap) => {
        setBackups(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<BackupSnapshot, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'backups'),
    );

    const unsubNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', uid), limit(25)),
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<NotificationItem, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
    );

    const unsubBroadcasts = onSnapshot(
      query(collection(db, 'broadcasts'), where('isPublished', '==', true), limit(15)),
      (snap) => {
        setBroadcasts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<Broadcast, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'broadcasts'),
    );

    return () => {
      unsubChats();
      unsubContacts();
      unsubStories();
      unsubCommunities();
      unsubCalls();
      unsubBackups();
      unsubNotifs();
      unsubBroadcasts();
    };
  }, [authReady, uid, Boolean(account)]);

  const handleCompleteAuth = async (params: {
    phone: string;
    displayName: string;
    phoneVerified: boolean;
    avatarUrl?: string;
  }) => {
    if (params.phone) localStorage.setItem('chathub_phone', params.phone);
    if (params.displayName) localStorage.setItem('chathub_name', params.displayName);
    if (params.avatarUrl) localStorage.setItem('chathub_avatar', params.avatarUrl);
    const user = auth.currentUser;
    if (!user) return;
    setLoadingAccount(true);
    try {
      const acct = await ensureUserDocuments({
        uid: user.uid,
        email: user.email || '',
        displayName: params.displayName || user.displayName || 'Chathub User',
        phone: params.phone,
        phoneVerified: params.phoneVerified,
        avatarUrl: params.avatarUrl,
      });
      setAccount(acct);
      if (params.avatarUrl) localStorage.removeItem('chathub_avatar');
      await seedStarterWorkspace(user.uid, acct.displayName);
      showToast(`Welcome to Chathub, ${acct.displayName}!`);
    } finally {
      setLoadingAccount(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogleNative();
    await signOut(auth);
    localStorage.removeItem('chathub_phone');
    localStorage.removeItem('chathub_name');
    setAccount(null);
    setActiveChatId(null);
    setTab('chats');
  };

  const handleEndCall = async (durationSec: number) => {
    const ended = activeCall;
    setActiveCall(null);
    if (!ended || !account) return;
    try {
      await logCallRecord({
        callerId: account.uid,
        callerName: account.displayName,
        receiverName: ended.peerName,
        type: ended.type,
        status: durationSec > 0 ? 'ended' : 'missed',
        durationSec,
      });
      showToast(`Call ended (${ended.type})`);
    } catch {
      // Non-fatal
    }
  };

  if (!authReady || loadingAccount) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-blue-600 to-blue-800 text-white p-6">
        <div className="rounded-3xl bg-white p-2 shadow-xl mb-5">
          <BrandMark size="lg" />
        </div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Chathub</h1>
        <p className="mt-2 text-sm text-blue-100">Loading your workspace...</p>
        <p className="fixed bottom-6 text-xs text-blue-100/80">developed by Emmanuel tech</p>
      </div>
    );
  }

  if (!firebaseUser || !account) {
    return (
      <WelcomeAuthView
        onCompleteAuth={handleCompleteAuth}
        initialLinkSessionId={initialLinkSessionId}
      />
    );
  }

  const showAdmin = account.role === 'admin' || Boolean(account.isAdminPhone);
  const topBroadcast = broadcasts.find((b) => b.id !== dismissBroadcastId) || null;
  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    { id: 'chats', label: 'Chats', icon: <MessageSquare className="h-5 w-5" /> },
    { id: 'ai', label: 'chathub.ai', icon: <Sparkles className="h-5 w-5" /> },
    { id: 'stories', label: 'Stories', icon: <CircleDot className="h-5 w-5" /> },
    { id: 'communities', label: 'Communities', icon: <Users className="h-5 w-5" /> },
    { id: 'contacts', label: 'Contacts', icon: <UserPlus className="h-5 w-5" /> },
    { id: 'calls', label: 'Calls', icon: <Phone className="h-5 w-5" /> },
    ...(showAdmin ? [{ id: 'admin' as NavTab, label: 'Admin', icon: <ShieldCheck className="h-5 w-5" /> }] : []),
    { id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" /> },
  ];

  const mobileTabs: NavTab[] = ['chats', 'ai', 'stories', 'communities', 'settings'];

  return (
    <div className="h-screen w-full flex flex-col md:flex-row overflow-hidden bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop & Tablet Left Navigation Rail */}
      <aside className="hidden md:flex md:w-20 lg:w-60 shrink-0 flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 py-4 px-2.5 lg:px-3.5">
        <div>
          <div className="flex items-center justify-center lg:justify-start px-1.5 mb-6">
            <BrandMark size="sm" showWordmark={false} className="lg:hidden" />
            <BrandMark size="sm" showWordmark className="hidden lg:inline-flex" />
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center justify-center lg:justify-start gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors min-h-[44px] ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.icon}
                  <span className="hidden lg:inline truncate">{item.label}</span>
                  {item.id === 'settings' && unreadNotifCount > 0 && (
                    <span className="hidden lg:inline ml-auto text-[11px] font-mono tabular-nums">
                      {unreadNotifCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setTab('settings')}
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 rounded-xl px-2 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Avatar
              name={account.displayName}
              color={account.avatarColor || '#2563EB'}
              src={account.avatarUrl}
              size="sm"
            />
            <div className="hidden lg:block min-w-0 text-left">
              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {account.displayName}
              </p>
              <p className="text-[11px] font-mono text-slate-500 truncate">
                {account.phone || 'Profile'}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setShowLinkModal(true)}
            className="w-full flex items-center justify-center lg:justify-start gap-2.5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 transition-colors min-h-[42px]"
          >
            <Laptop className="h-4 w-4 shrink-0" />
            <span className="hidden lg:inline truncate">Link Device (QR)</span>
          </button>
          <p className="hidden lg:block px-2 text-[10px] text-slate-400 text-center">
            developed by Emmanuel tech
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Mobile Top App Bar (compact, hides when inside an open chat thread) */}
        {!(tab === 'chats' && activeChatId) && (
          <header className="md:hidden h-14 shrink-0 flex items-center justify-between px-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
            <BrandMark size="sm" showWordmark />
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTab('calls')}
                aria-label="Calls"
                className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Phone className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setTab('contacts')}
                aria-label="Contacts"
                className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <UserPlus className="h-5 w-5" />
              </button>
              {showAdmin && (
                <button
                  type="button"
                  onClick={() => setTab('admin')}
                  aria-label="Admin"
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                >
                  <ShieldCheck className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowLinkModal(true)}
                aria-label="Link laptop"
                className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Laptop className="h-5 w-5" />
              </button>
            </div>
          </header>
        )}

        {/* Official Admin Broadcast Banner */}
        {topBroadcast && (
          <div className="shrink-0 px-4 py-2 bg-blue-600 text-white flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone className="h-4 w-4 shrink-0" />
              <p className="truncate">
                <strong>{topBroadcast.title}:</strong> {topBroadcast.body}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDismissBroadcastId(topBroadcast.id)}
              aria-label="Dismiss announcement"
              className="h-6 w-6 rounded-lg flex items-center justify-center hover:bg-white/20 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 min-h-0 overflow-hidden">
          {tab === 'chats' && (
            <ChatsView
              account={account}
              chats={chats}
              contacts={contacts}
              activeChatId={activeChatId}
              appearancePrefs={appearancePrefs}
              darkMode={darkMode}
              onChangeAppearancePrefs={handleChangeAppearancePrefs}
              onSelectChat={setActiveChatId}
              onStartCall={(peerName, peerColor, type) =>
                setActiveCall({ peerName, peerColor, type })
              }
              onToast={showToast}
            />
          )}
          {tab === 'ai' && (
            <ChathubAiView account={account} onToast={showToast} />
          )}
          {tab === 'stories' && (
            <StoriesView account={account} stories={stories} onToast={showToast} />
          )}
          {tab === 'communities' && (
            <CommunitiesView
              account={account}
              communities={communities}
              onOpenChat={(chatId) => {
                setActiveChatId(chatId);
                setTab('chats');
              }}
              onToast={showToast}
            />
          )}
          {tab === 'contacts' && (
            <ContactsView
              account={account}
              contacts={contacts}
              onOpenChat={(chatId) => {
                setActiveChatId(chatId);
                setTab('chats');
              }}
              onStartCall={(peerName, peerColor, type) =>
                setActiveCall({ peerName, peerColor, type })
              }
              onToast={showToast}
            />
          )}
          {tab === 'calls' && (
            <CallsView
              calls={calls}
              onStartCall={(peerName, peerColor, type) =>
                setActiveCall({ peerName, peerColor, type })
              }
            />
          )}
          {tab === 'settings' && (
            <SettingsView
              account={account}
              chats={chats}
              contacts={contacts}
              stories={stories}
              backups={backups}
              notifications={notifications}
              darkMode={darkMode}
              appearancePrefs={appearancePrefs}
              onChangeAppearancePrefs={handleChangeAppearancePrefs}
              onToggleDark={() => setDarkMode((d) => !d)}
              onOpenLinkModal={() => setShowLinkModal(true)}
              onLockNow={() => setIsAppLocked(true)}
              onAccountUpdated={(partial) =>
                setAccount((prev) => {
                  if (!prev) return prev;
                  const next = { ...prev, ...partial };
                  saveCachedUserAccount(next);
                  return next;
                })
              }
              onSignOut={() => void handleSignOut()}
              onToast={showToast}
            />
          )}
          {tab === 'admin' && showAdmin && (
            <AdminView
              account={account}
              chats={chats}
              stories={stories}
              communities={communities}
              calls={calls}
              broadcasts={broadcasts}
              onToast={showToast}
            />
          )}
        </main>

        {/* Mobile Bottom Tab Navigation (hidden inside active chat thread for full typing room) */}
        {!(tab === 'chats' && activeChatId) && (
          <nav className="md:hidden shrink-0 h-16 grid grid-cols-5 items-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe">
            {mobileTabs.map((tId) => {
              const item = navItems.find((n) => n.id === tId);
              if (!item) return null;
              const active = tab === tId;
              return (
                <button
                  key={tId}
                  type="button"
                  onClick={() => setTab(tId)}
                  className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${
                    active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {item.icon}
                  <span className="text-[10px] font-semibold mt-1">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
          <WifiOff className="h-4 w-4" />
          Offline — showing cached data
        </div>
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-5 right-4 z-50 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-semibold shadow-lg max-w-xs">
          {toast}
        </div>
      )}

      {/* Active Call Modal */}
      {activeCall && (
        <CallModal
          peerName={activeCall.peerName}
          peerColor={activeCall.peerColor}
          type={activeCall.type}
          onEnd={(sec) => void handleEndCall(sec)}
        />
      )}

      {/* Link Laptop Device QR Modal */}
      {showLinkModal && (
        <LinkDeviceModal
          uid={account.uid}
          displayName={account.displayName}
          phone={account.phone}
          initialSessionId={initialLinkSessionId || ''}
          onClose={() => setShowLinkModal(false)}
          onSuccess={(msg) => showToast(msg)}
        />
      )}

      {/* Fingerprint / PIN Security Lock Screen */}
      {isAppLocked && (
        <AppLockScreen
          uid={account.uid}
          displayName={account.displayName}
          savedPin={account.chatLockPin || ''}
          onUnlock={() => setIsAppLocked(false)}
          onSignOut={() => {
            setIsAppLocked(false);
            void handleSignOut();
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ChathubShell />
    </ErrorBoundary>
  );
}
