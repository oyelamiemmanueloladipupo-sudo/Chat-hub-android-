import React, { useState } from 'react';
import { MessageSquare, Plus, Users, X } from 'lucide-react';
import { BRAND_ASSETS } from '../lib/constants';
import {
  createChatRoom,
  createCommunityRecord,
  toggleCommunityMembership,
} from '../lib/firestoreService';
import { Community, UserAccount } from '../types';

interface CommunitiesViewProps {
  account: UserAccount;
  communities: Community[];
  onOpenChat: (chatId: string) => void;
  onToast: (msg: string) => void;
}

export const CommunitiesView: React.FC<CommunitiesViewProps> = ({
  account,
  communities,
  onOpenChat,
  onToast,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Technology');
  const [description, setDescription] = useState('');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await createCommunityRecord({
        name: name.trim(),
        description: description.trim() || 'A Chathub community for announcements and groups.',
        category,
        coverUrl: BRAND_ASSETS.communityTechHub,
        ownerId: account.uid,
        ownerName: account.displayName,
      });
      setName('');
      setDescription('');
      setShowCreate(false);
      onToast('Community created');
    } catch {
      onToast('Could not create community.');
    }
  };

  const handleOpenAnnouncements = async (comm: Community) => {
    try {
      const chatId = await createChatRoom({
        type: 'community_announce',
        title: `${comm.name} Announcements`,
        description: comm.description,
        avatarColor: '#1D4ED8',
        createdBy: account.uid,
        participantIds: [account.uid],
        participantNames: [account.displayName],
        initialMessage: `Welcome to ${comm.name} announcements.`,
        communityId: comm.id,
      });
      onOpenChat(chatId);
    } catch {
      onToast('Could not open community channel.');
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Communities
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Bring related groups and announcement channels together under one roof.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[42px]"
          >
            <Plus className="h-4 w-4" />
            New Community
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5">
          {communities.length === 0 ? (
            <div className="md:col-span-2 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center">
              <Users className="h-10 w-10 text-blue-600 mx-auto mb-3" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Start your first community
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Organize clubs, teams, neighborhoods, and announcements cleanly.
              </p>
            </div>
          ) : (
            communities.map((comm) => {
              const joined = comm.memberIds.includes(account.uid);
              return (
                <article
                  key={comm.id}
                  className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm flex flex-col"
                >
                  <div className="relative h-40 w-full bg-gradient-to-br from-blue-600 to-blue-800 overflow-hidden">
                    {comm.coverUrl && (
                      <img
                        src={comm.coverUrl}
                        alt={comm.name}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 text-white">
                      <p className="text-[11px] font-semibold text-blue-200">
                        {comm.category} · <span className="tabular-nums">{comm.memberCount}</span> member{comm.memberCount === 1 ? '' : 's'}
                      </p>
                      <h3 className="font-display text-lg font-bold truncate">{comm.name}</h3>
                    </div>
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {comm.description}
                    </p>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleOpenAnnouncements(comm)}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                      >
                        <MessageSquare className="h-4 w-4" />
                        Open Channel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void toggleCommunityMembership(
                            comm.id,
                            account.uid,
                            comm.memberIds,
                            comm.memberCount,
                          );
                          onToast(joined ? 'Left community' : 'Joined community');
                        }}
                        className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {joined ? 'Joined' : 'Join'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Create Community
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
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
              placeholder="Community name"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            >
              <option>Technology</option>
              <option>Business</option>
              <option>Education</option>
              <option>Neighborhood</option>
              <option>Creators</option>
              <option>Faith & Family</option>
            </select>
            <textarea
              rows={3}
              maxLength={360}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what members share here..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700"
            >
              Create Community
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
