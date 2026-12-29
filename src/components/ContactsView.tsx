import React, { useState } from 'react';
import {
  Copy,
  MessageSquare,
  Phone,
  Plus,
  Search,
  Send,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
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
  deleteContactRecord,
  updateContactRecord,
} from '../lib/firestoreService';
import { Contact, UserAccount } from '../types';
import { Avatar } from './Avatar';
import { CountryPhoneInput } from './CountryPhoneInput';

interface ContactsViewProps {
  account: UserAccount;
  contacts: Contact[];
  onOpenChat: (chatId: string) => void;
  onStartCall: (peerName: string, peerColor: string, type: 'voice' | 'video') => void;
  onToast: (msg: string) => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  account,
  contacts,
  onOpenChat,
  onStartCall,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [country, setCountry] = useState<Country>(() => detectUserCountry());
  const [phone, setPhone] = useState('');
  const [onChathub, setOnChathub] = useState(false);
  const [notes, setNotes] = useState('');

  const filtered = contacts.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const countryName = getCountryFromPhone(c.phone)?.name.toLowerCase() || '';
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.toLowerCase().includes(q) ||
      countryName.includes(q)
    );
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) return;
    const internationalPhone = formatInternationalPhone(phone, country);
    try {
      await createContactRecord({
        ownerId: account.uid,
        name: name.trim(),
        phone: internationalPhone || phone.trim(),
        onChathub,
        invitedViaSms: !onChathub,
        notes: notes.trim(),
      });
      setShowAdd(false);
      setName('');
      setPhone('');
      setNotes('');
      setOnChathub(false);
      onToast(onChathub ? 'Contact saved' : 'Contact saved — ready to invite by SMS');
    } catch {
      onToast('Could not save contact.');
    }
  };

  const handleMessageContact = async (c: Contact) => {
    try {
      const chatId = await createChatRoom({
        type: 'direct',
        title: c.name,
        description: c.phone,
        avatarColor: AVATAR_COLORS[c.name.length % AVATAR_COLORS.length],
        createdBy: account.uid,
        participantIds: [account.uid],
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

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Contacts
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Add friends in any country worldwide or invite them by international SMS link.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            New Contact
          </button>
        </div>

        <div className="relative mt-5">
          <Search className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contacts, countries, or phone numbers"
            className="w-full rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 pl-10 pr-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="mt-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-12 text-center">
              <UserPlus className="h-10 w-10 text-blue-600 mx-auto mb-3" />
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                No contacts saved yet
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Save a number and send an SMS invite link if they aren&apos;t on Chathub yet.
              </p>
            </div>
          ) : (
            filtered.map((c) => {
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
                          {c.onChathub ? 'On Chathub' : c.invitedViaSms ? 'Invite ready' : 'Not on Chathub'}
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
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-3 py-2 text-xs font-semibold hover:bg-blue-100"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Invite SMS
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
            })
          )}
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Add New Contact
              </h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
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
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={onChathub}
                onChange={(e) => setOnChathub(e.target.checked)}
              />
              Already using Chathub
            </label>
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700"
            >
              {onChathub ? 'Save Contact' : 'Save & Prepare SMS Invite'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
