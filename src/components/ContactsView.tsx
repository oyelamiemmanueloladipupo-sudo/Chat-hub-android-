import React, { useMemo, useState } from 'react';
import {
  Copy,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
  Smartphone,
  Trash2,
  UserPlus,
  Video,
} from 'lucide-react';
import { AVATAR_COLORS, buildSmsInviteHref } from '../lib/constants';
import { getCountryFromPhone } from '../lib/countries';
import {
  createChatRoom,
  deleteContactRecord,
  updateContactRecord,
} from '../lib/firestoreService';
import { Contact, UserAccount } from '../types';
import { Avatar } from './Avatar';
import { NewContactPage } from './NewContactPage';

interface ContactsViewProps {
  account: UserAccount;
  contacts: Contact[];
  onOpenChat: (chatId: string) => void;
  onStartCall: (peerName: string, peerColor: string, type: 'voice' | 'video') => void;
  onToast: (msg: string) => void;
}

type ContactTab = 'all' | 'on_chathub' | 'invite';

export const ContactsView: React.FC<ContactsViewProps> = ({
  account,
  contacts,
  onOpenChat,
  onStartCall,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ContactTab>('all');
  const [openAddPage, setOpenAddPage] = useState(false);
  const [startWithForm, setStartWithForm] = useState(false);

  const q = search.trim().toLowerCase();

  const matches = (c: Contact) => {
    if (!q) return true;
    const countryName = getCountryFromPhone(c.phone)?.name.toLowerCase() || '';
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      countryName.includes(q)
    );
  };

  const onChathubContacts = useMemo(
    () =>
      contacts
        .filter((c) => c.onChathub && matches(c))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts, q],
  );

  const inviteContacts = useMemo(
    () =>
      contacts
        .filter((c) => !c.onChathub && matches(c))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [contacts, q],
  );

  const totalOnApp = contacts.filter((c) => c.onChathub).length;
  const totalInvite = contacts.filter((c) => !c.onChathub).length;

  const handleMessageContact = async (c: Contact) => {
    try {
      const participantIds =
        c.targetUid && c.targetUid !== account.uid
          ? [account.uid, c.targetUid]
          : [account.uid];
      const chatId = await createChatRoom({
        type: 'direct',
        title: c.name,
        description: c.phone,
        avatarColor: AVATAR_COLORS[c.name.length % AVATAR_COLORS.length],
        createdBy: account.uid,
        participantIds,
        participantNames: [account.displayName, c.name],
        initialMessage: `Started chat with ${c.name}`,
      });
      onOpenChat(chatId);
    } catch {
      onToast('Could not start chat.');
    }
  };

  const handleCopyInvite = async (c: Contact) => {
    const url = window.location.origin;
    const text = `Join me on Chathub (${c.name}): ${url}`;
    try {
      await navigator.clipboard.writeText(text);
      await updateContactRecord(c.id, { invitedViaSms: true });
      onToast('Invite link copied to clipboard');
    } catch {
      onToast('Copy failed — use the SMS invite button instead.');
    }
  };

  // Dedicated full WhatsApp-style Add New Contact / Phone Contacts page
  if (openAddPage) {
    return (
      <NewContactPage
        account={account}
        contacts={contacts}
        startWithFormOpen={startWithForm}
        onBack={() => {
          setOpenAddPage(false);
          setStartWithForm(false);
        }}
        onOpenChat={onOpenChat}
        onStartCall={onStartCall}
        onToast={onToast}
      />
    );
  }

  const showOnApp = filter === 'all' || filter === 'on_chathub';
  const showInvite = filter === 'all' || filter === 'invite';

  const renderContactRow = (c: Contact) => {
    const color = AVATAR_COLORS[c.name.length % AVATAR_COLORS.length];
    const contactCountry = getCountryFromPhone(c.phone);
    return (
      <div
        key={c.id}
        className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={c.name} color={color} size="md" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {c.name}
            </p>
            <p className="text-xs font-mono text-slate-500 truncate">
              {contactCountry && (
                <span className="font-sans mr-1" title={contactCountry.name}>
                  {contactCountry.flag}
                </span>
              )}
              {c.phone} ·{' '}
              <span className="font-sans">
                {c.onChathub ? 'On Chathub' : c.invitedViaSms ? 'Invite sent' : 'Not on Chathub'}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!c.onChathub && (
            <>
              <a
                href={buildSmsInviteHref(c.phone, c.name)}
                onClick={() => void updateContactRecord(c.id, { invitedViaSms: true })}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 text-white px-3 py-2 text-xs font-semibold hover:bg-blue-700"
              >
                <Send className="h-3.5 w-3.5" />
                Invite
              </a>
              <button
                type="button"
                onClick={() => void handleCopyInvite(c)}
                title="Copy invite link"
                className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Copy className="h-4 w-4" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleMessageContact(c)}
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
          <button
            type="button"
            onClick={() => {
              void deleteContactRecord(c.id);
              onToast('Contact removed');
            }}
            title="Delete contact"
            className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Contacts
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              See your phone contacts on Chathub or invite friends anywhere worldwide.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStartWithForm(false);
                setOpenAddPage(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[42px]"
            >
              <Smartphone className="h-4 w-4 text-emerald-600" />
              Phone Contacts
            </button>
            <button
              type="button"
              onClick={() => {
                setStartWithForm(true);
                setOpenAddPage(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-700 min-h-[42px]"
            >
              <Plus className="h-4 w-4" />
              Add New Contact
            </button>
          </div>
        </div>

        <div className="relative">
          <Search className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contacts, countries, or phone numbers"
            className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 max-w-md">
          {(
            [
              { id: 'all', label: `All (${contacts.length})` },
              { id: 'on_chathub', label: `On Chathub (${totalOnApp})` },
              { id: 'invite', label: `Invite (${totalInvite})` },
            ] as Array<{ id: ContactTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`flex-1 py-2 px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                filter === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {contacts.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center">
            <UserPlus className="h-10 w-10 text-blue-600 mx-auto mb-3" />
            <p className="font-display text-base font-bold text-slate-900 dark:text-white">
              No contacts saved yet
            </p>
            <p className="mt-1 text-sm text-slate-500 max-w-sm mx-auto">
              Open the Add New Contact page to sync your phone contacts, see who is already on
              Chathub, and invite friends by SMS.
            </p>
            <button
              type="button"
              onClick={() => {
                setStartWithForm(false);
                setOpenAddPage(true);
              }}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Smartphone className="h-4 w-4" />
              Open Phone Contacts &amp; Invite
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            {showOnApp && onChathubContacts.length > 0 && (
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Contacts on Chathub ({onChathubContacts.length})
                </h3>
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {onChathubContacts.map(renderContactRow)}
                </div>
              </section>
            )}

            {showInvite && inviteContacts.length > 0 && (
              <section className="space-y-2">
                <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Invite to Chathub ({inviteContacts.length})
                </h3>
                <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
                  {inviteContacts.map(renderContactRow)}
                </div>
              </section>
            )}

            {((showOnApp && onChathubContacts.length === 0) &&
              (showInvite && inviteContacts.length === 0)) && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                No contacts match your search or filter.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
