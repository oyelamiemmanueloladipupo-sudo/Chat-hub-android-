import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FileUp,
  MessageSquare,
  Phone,
  RefreshCw,
  Search,
  Send,
  Share2,
  Smartphone,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import { db } from '../firebase';
import { AVATAR_COLORS, buildSmsInviteHref } from '../lib/constants';
import {
  Country,
  detectUserCountry,
  formatInternationalPhone,
  getCountryFromPhone,
} from '../lib/countries';
import {
  createChatRoom,
  createContactRecord,
  updateContactRecord,
} from '../lib/firestoreService';
import {
  ImportedPhoneContact,
  isContactPickerSupported,
  parseContactsImportFile,
  phoneMatchKey,
  pickPhoneContactsNative,
} from '../lib/phoneContacts';
import { Contact, UserAccount } from '../types';
import { Avatar } from './Avatar';
import { CountryPhoneInput } from './CountryPhoneInput';

interface DiscoverableProfile {
  uid: string;
  displayName: string;
  about?: string;
  avatarColor?: string;
  avatarUrl?: string;
  isOnline?: boolean;
}

interface NewContactPageProps {
  account: UserAccount;
  contacts: Contact[];
  startWithFormOpen?: boolean;
  onBack: () => void;
  onOpenChat: (chatId: string) => void;
  onStartCall: (peerName: string, peerColor: string, type: 'voice' | 'video') => void;
  onToast: (msg: string) => void;
}

type ContactFilter = 'all' | 'on_chathub' | 'invite';

export const NewContactPage: React.FC<NewContactPageProps> = ({
  account,
  contacts,
  startWithFormOpen = false,
  onBack,
  onOpenChat,
  onStartCall,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ContactFilter>('all');
  const [showManualForm, setShowManualForm] = useState(startWithFormOpen);

  // Manual form state
  const [name, setName] = useState('');
  const [country, setCountry] = useState<Country>(() => detectUserCountry());
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [onChathub, setOnChathub] = useState(false);
  const [saving, setSaving] = useState(false);

  // Import & discovery state
  const [syncing, setSyncing] = useState(false);
  const [discoverable, setDiscoverable] = useState<DiscoverableProfile[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const pickerSupported = useMemo(() => isContactPickerSupported(), []);

  const loadDirectory = async () => {
    setLoadingDirectory(true);
    try {
      const q = query(
        collection(db, 'userProfiles'),
        where('isDiscoverable', '==', true),
        limit(80),
      );
      const snap = await getDocs(q);
      const list: DiscoverableProfile[] = snap.docs
        .map((d) => d.data() as DiscoverableProfile)
        .filter((p) => p && p.uid && p.uid !== account.uid && p.displayName);
      setDiscoverable(list);
    } catch {
      // Offline or restricted — keep UI working smoothly with local saved contacts
    } finally {
      setLoadingDirectory(false);
    }
  };

  useEffect(() => {
    void loadDirectory();
  }, [account.uid]);

  const existingPhoneKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const c of contacts) {
      keys.add(phoneMatchKey(c.phone));
    }
    return keys;
  }, [contacts]);

  const existingTargetUids = useMemo(() => {
    const set = new Set<string>();
    for (const c of contacts) {
      if (c.targetUid) set.add(c.targetUid);
    }
    return set;
  }, [contacts]);

  const qLower = search.trim().toLowerCase();

  const matchesSearch = (label: string, phoneVal = '') => {
    if (!qLower) return true;
    const countryName = phoneVal ? getCountryFromPhone(phoneVal)?.name.toLowerCase() || '' : '';
    return (
      label.toLowerCase().includes(qLower) ||
      phoneVal.toLowerCase().includes(qLower) ||
      countryName.includes(qLower)
    );
  };

  const onAppContacts = useMemo(
    () =>
      contacts
        .filter((c) => c.onChathub && matchesSearch(c.name, c.phone))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts, qLower],
  );

  const inviteContacts = useMemo(
    () =>
      contacts
        .filter((c) => !c.onChathub && matchesSearch(c.name, c.phone))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts, qLower],
  );

  const morePeopleOnApp = useMemo(
    () =>
      discoverable
        .filter(
          (p) =>
            !existingTargetUids.has(p.uid) &&
            !contacts.some((c) => c.onChathub && c.name.toLowerCase() === p.displayName.toLowerCase()) &&
            matchesSearch(p.displayName, p.about || ''),
        )
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [discoverable, existingTargetUids, contacts, qLower],
  );

  const totalOnApp = contacts.filter((c) => c.onChathub).length + morePeopleOnApp.length;
  const totalInvite = contacts.filter((c) => !c.onChathub).length;

  const importContactsList = async (items: ImportedPhoneContact[]) => {
    if (items.length === 0) {
      onToast('No phone numbers found to import.');
      return;
    }
    setSyncing(true);
    let added = 0;
    let skipped = 0;
    const seenBatch = new Set<string>(existingPhoneKeys);

    // Cap batch size reasonably so browser stays snappy
    const batch = items.slice(0, 150);
    for (const item of batch) {
      const key = phoneMatchKey(item.phone);
      if (!key || seenBatch.has(key)) {
        skipped++;
        continue;
      }
      seenBatch.add(key);

      // Check if phone formatted internationally matches current country if missing +
      const formatted = item.phone.startsWith('+')
        ? item.phone
        : formatInternationalPhone(item.phone, country) || item.phone;

      // Cross-check discoverable profiles by exact display name match as a helpful hint
      const matchedProfile = discoverable.find(
        (p) => p.displayName.toLowerCase() === item.name.toLowerCase(),
      );

      try {
        await createContactRecord({
          ownerId: account.uid,
          name: item.name,
          phone: formatted,
          onChathub: Boolean(matchedProfile),
          targetUid: matchedProfile?.uid,
          invitedViaSms: false,
          notes: 'Imported from phone contacts',
        });
        added++;
      } catch {
        skipped++;
      }
    }

    setSyncing(false);
    if (added > 0) {
      onToast(
        `Imported ${added} phone contact${added === 1 ? '' : 's'}${
          skipped > 0 ? ` (${skipped} already saved)` : ''
        }`,
      );
    } else {
      onToast('All selected contacts are already in Chathub.');
    }
  };

  const handleSyncPhoneContacts = async () => {
    setSyncing(true);
    const res = await pickPhoneContactsNative();
    setSyncing(false);
    if (!res.ok) {
      onToast(res.error || 'Could not access phone contacts.');
      return;
    }
    await importContactsList(res.contacts);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseContactsImportFile(file);
      await importContactsList(parsed);
    } catch {
      onToast('Could not read that contacts file. Use a .vcf or .csv export.');
    }
  };

  const handleManualSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const intl = formatInternationalPhone(phone, country) || phone.trim();
    const key = phoneMatchKey(intl);
    if (existingPhoneKeys.has(key)) {
      onToast('That phone number is already in your contacts.');
      return;
    }
    setSaving(true);
    try {
      await createContactRecord({
        ownerId: account.uid,
        name: name.trim(),
        phone: intl,
        onChathub,
        invitedViaSms: !onChathub,
        notes: notes.trim(),
      });
      setName('');
      setPhone('');
      setNotes('');
      setOnChathub(false);
      setShowManualForm(false);
      onToast(onChathub ? 'Contact saved to Chathub' : 'Contact saved — ready to invite');
    } catch {
      onToast('Could not save contact.');
    } finally {
      setSaving(false);
    }
  };

  const handleMessageContact = async (c: { name: string; phone?: string; targetUid?: string; color?: string }) => {
    try {
      const participantIds =
        c.targetUid && c.targetUid !== account.uid
          ? [account.uid, c.targetUid]
          : [account.uid];
      const chatId = await createChatRoom({
        type: 'direct',
        title: c.name,
        description: c.phone || 'Chathub contact',
        avatarColor: c.color || AVATAR_COLORS[c.name.length % AVATAR_COLORS.length],
        createdBy: account.uid,
        participantIds,
        participantNames: [account.displayName, c.name],
        initialMessage: `Started chat with ${c.name}`,
      });
      onOpenChat(chatId);
    } catch {
      onToast('Could not open chat.');
    }
  };

  const handleAddDiscoverableAndChat = async (p: DiscoverableProfile) => {
    try {
      await createContactRecord({
        ownerId: account.uid,
        name: p.displayName,
        phone: 'Chathub User',
        onChathub: true,
        targetUid: p.uid,
        invitedViaSms: false,
        notes: p.about || 'Chathub member',
      });
      await handleMessageContact({
        name: p.displayName,
        phone: 'Chathub User',
        targetUid: p.uid,
        color: p.avatarColor,
      });
    } catch {
      onToast('Could not start chat with this user.');
    }
  };

  const handleShareGeneralInvite = async () => {
    const url = window.location.origin;
    const text = `Hey! Join me on Chathub for fast messaging, stories, and voice/video calls: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Join me on Chathub', text, url });
        return;
      } catch {
        // User canceled share sheet or unavailable — fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Chathub invite link copied to clipboard');
    } catch {
      onToast('Copy failed — share this link manually: ' + url);
    }
  };

  const handleShareContactInvite = async (c: Contact) => {
    const url = window.location.origin;
    const text = `Hi ${c.name}, let's chat on Chathub! Open here: ${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Invite to Chathub', text, url });
        await updateContactRecord(c.id, { invitedViaSms: true });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      await updateContactRecord(c.id, { invitedViaSms: true });
      onToast(`Invite link copied for ${c.name}`);
    } catch {
      onToast('Use the SMS Invite button to send directly.');
    }
  };

  const showOnAppSection = filter === 'all' || filter === 'on_chathub';
  const showInviteSection = filter === 'all' || filter === 'invite';

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950">
      {/* WhatsApp-style Top Header */}
      <header className="shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to contacts"
              className="h-10 w-10 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                Add New Contact
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {contacts.length} saved · {totalOnApp} on Chathub · {totalInvite} to invite
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loadingDirectory || syncing}
            onClick={() => void loadDirectory()}
            title="Refresh Chathub contacts"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDirectory ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </header>

      {/* Scrollable Page Body */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 space-y-5">
          {/* Search Input */}
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone number, or country"
              className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-10 pr-9 py-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* WhatsApp-style Quick Action Rows */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="w-full px-4 sm:px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <div className="h-11 w-11 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                <UserPlus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  New contact
                </p>
                <p className="text-xs text-slate-500">
                  Enter name and phone number from any country
                </p>
              </div>
              <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                {showManualForm ? 'Hide' : 'Add'}
              </span>
            </button>

            {/* Collapsible Manual Add Contact Form */}
            {showManualForm && (
              <form
                onSubmit={(e) => void handleManualSave(e)}
                className="px-4 sm:px-5 py-4 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
              >
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <CountryPhoneInput
                  country={country}
                  onCountryChange={setCountry}
                  value={phone}
                  onChange={setPhone}
                  required
                  placeholder="Phone number"
                  showPreview
                />
                <input
                  type="text"
                  maxLength={240}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Note (optional)"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onChathub}
                    onChange={(e) => setOnChathub(e.target.checked)}
                  />
                  This contact is already using Chathub
                </label>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 rounded-xl bg-blue-600 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 min-h-[42px]"
                  >
                    {saving
                      ? 'Saving...'
                      : onChathub
                        ? 'Save Contact'
                        : 'Save & Add to Invite List'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowManualForm(false)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-900 min-h-[42px]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <button
              type="button"
              disabled={syncing}
              onClick={() => {
                if (pickerSupported) {
                  void handleSyncPhoneContacts();
                } else {
                  importFileRef.current?.click();
                }
              }}
              className="w-full px-4 sm:px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors disabled:opacity-60"
            >
              <div className="h-11 w-11 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <Smartphone className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {syncing ? 'Importing phone contacts...' : 'Sync phone contacts'}
                </p>
                <p className="text-xs text-slate-500">
                  {pickerSupported
                    ? 'Open your phonebook to select contacts and see who is on Chathub'
                    : 'Upload your exported phonebook (.vcf or .csv) to load all contacts'}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={syncing}
              onClick={() => importFileRef.current?.click()}
              className="w-full px-4 sm:px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors disabled:opacity-60"
            >
              <div className="h-11 w-11 rounded-full bg-slate-100 dark:bg-slate-800 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <FileUp className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Import contacts file (.vcf / .csv)
                </p>
                <p className="text-xs text-slate-500">
                  Export from Android Contacts, iCloud, or Google Contacts
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleShareGeneralInvite()}
              className="w-full px-4 sm:px-5 py-3.5 flex items-center gap-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <div className="h-11 w-11 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Share2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  Share invite link
                </p>
                <p className="text-xs text-slate-500">
                  Invite friends anywhere to join you on Chathub
                </p>
              </div>
            </button>

            <input
              ref={importFileRef}
              type="file"
              accept=".vcf,.vcard,.csv,text/vcard,text/x-vcard,text/csv"
              className="hidden"
              onChange={(e) => void handleImportFile(e)}
            />
          </div>

          {/* Segmented Filter Tabs */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 max-w-md">
            {(
              [
                { id: 'all', label: `All (${contacts.length + morePeopleOnApp.length})` },
                { id: 'on_chathub', label: `On Chathub (${totalOnApp})` },
                { id: 'invite', label: `Invite (${totalInvite})` },
              ] as Array<{ id: ContactFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Section 1: Contacts on Chathub */}
          {showOnAppSection && onAppContacts.length > 0 && (
            <section className="space-y-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Contacts on Chathub ({onAppContacts.length})
              </h3>
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {onAppContacts.map((c) => {
                  const color = AVATAR_COLORS[c.name.length % AVATAR_COLORS.length];
                  const ctry = getCountryFromPhone(c.phone);
                  return (
                    <div
                      key={c.id}
                      className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          void handleMessageContact({
                            name: c.name,
                            phone: c.phone,
                            targetUid: c.targetUid,
                            color,
                          })
                        }
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        <Avatar name={c.name} color={color} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {ctry ? `${ctry.flag} ` : ''}
                            <span className="font-mono">{c.phone}</span> · On Chathub
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleMessageContact({
                              name: c.name,
                              phone: c.phone,
                              targetUid: c.targetUid,
                              color,
                            })
                          }
                          title="Message"
                          className="h-9 w-9 rounded-xl flex items-center justify-center text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          <MessageSquare className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(c.name, color, 'voice')}
                          title="Voice call"
                          className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Phone className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartCall(c.name, color, 'video')}
                          title="Video call"
                          className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Video className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 2: More People on Chathub (Real Firestore User Profiles) */}
          {showOnAppSection && morePeopleOnApp.length > 0 && (
            <section className="space-y-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                People on Chathub ({morePeopleOnApp.length})
              </h3>
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {morePeopleOnApp.map((p) => {
                  const color = p.avatarColor || AVATAR_COLORS[p.displayName.length % AVATAR_COLORS.length];
                  return (
                    <div
                      key={p.uid}
                      className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          name={p.displayName}
                          color={color}
                          src={p.avatarUrl || undefined}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {p.displayName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {p.about || 'Hey there! I am using Chathub.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleAddDiscoverableAndChat(p)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 min-h-[36px]"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        Add &amp; Chat
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 3: Invite to Chathub (Contacts NOT using the app yet) */}
          {showInviteSection && inviteContacts.length > 0 && (
            <section className="space-y-2">
              <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Invite to Chathub ({inviteContacts.length})
              </h3>
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                {inviteContacts.map((c) => {
                  const color = AVATAR_COLORS[c.name.length % AVATAR_COLORS.length];
                  const ctry = getCountryFromPhone(c.phone);
                  return (
                    <div
                      key={c.id}
                      className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar name={c.name} color={color} size="md" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {c.name}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {ctry ? `${ctry.flag} ` : ''}
                            <span className="font-mono">{c.phone}</span> ·{' '}
                            {c.invitedViaSms ? 'Invited' : 'Not on Chathub yet'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          title="Mark as already using Chathub"
                          onClick={() => {
                            void updateContactRecord(c.id, { onChathub: true });
                            onToast(`${c.name} moved to Contacts on Chathub`);
                          }}
                          className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="hidden sm:inline">On app</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleShareContactInvite(c)}
                          title="Share or copy invite"
                          className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <a
                          href={buildSmsInviteHref(c.phone, c.name)}
                          onClick={() => void updateContactRecord(c.id, { invitedViaSms: true })}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 text-white px-3.5 py-2 text-xs font-bold hover:bg-blue-700 whitespace-nowrap min-h-[36px]"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Invite
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Empty State */}
          {((showOnAppSection && onAppContacts.length === 0 && morePeopleOnApp.length === 0) &&
            (showInviteSection && inviteContacts.length === 0)) && (
            <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
              <Users className="h-10 w-10 text-blue-600 mx-auto mb-3" />
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                {search ? 'No matching contacts found' : 'Bring your phone contacts into Chathub'}
              </p>
              <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
                {search
                  ? 'Try a different name, country, or number — or add them as a new contact above.'
                  : 'Sync from your phonebook or import a .vcf / .csv file to see everyone on Chathub and invite friends with one tap.'}
              </p>
              {!search && (
                <button
                  type="button"
                  onClick={() => setShowManualForm(true)}
                  className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Add First Contact
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
