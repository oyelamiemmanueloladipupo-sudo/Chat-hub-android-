import React, { useState } from 'react';
import { Megaphone, ShieldCheck, Trash2 } from 'lucide-react';
import { formatTimeAgo } from '../lib/constants';
import { createBroadcast, deleteBroadcast, deleteStoryPost } from '../lib/firestoreService';
import { ADMIN_PHONE, Broadcast, CallRecord, Chat, Community, Story, UserAccount } from '../types';

interface AdminViewProps {
  account: UserAccount;
  chats: Chat[];
  stories: Story[];
  communities: Community[];
  calls: CallRecord[];
  broadcasts: Broadcast[];
  onToast: (msg: string) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  account,
  chats,
  stories,
  communities,
  calls,
  broadcasts,
  onToast,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<'normal' | 'important'>('important');
  const [publishing, setPublishing] = useState(false);

  const canWriteBroadcast = account.role === 'admin';

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setPublishing(true);
    try {
      await createBroadcast({
        title: title.trim(),
        body: body.trim(),
        authorId: account.uid,
        authorName: account.displayName,
        priority,
      });
      setTitle('');
      setBody('');
      onToast('Official broadcast published to all Chathub users');
    } catch {
      onToast('Admin Firestore permission is required to publish global broadcasts.');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
              <ShieldCheck className="h-4 w-4" />
              Admin Console · {ADMIN_PHONE}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-slate-900 dark:text-white">
              Chathub Administration
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Monitor activity, send official announcements, and moderate stories.
            </p>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Active Chats', value: chats.length },
            { label: 'Stories Published', value: stories.length },
            { label: 'Communities', value: communities.length },
            { label: 'Calls Logged', value: calls.length },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5"
            >
              <p className="text-xs font-medium text-slate-500">{stat.label}</p>
              <p className="mt-1.5 font-display text-3xl font-bold text-slate-900 dark:text-white tabular-nums">
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        {/* Broadcast Composer */}
        <form
          onSubmit={(e) => void handlePublish(e)}
          className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Megaphone className="h-5 w-5 text-blue-600" />
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Official Platform Broadcast
            </h3>
          </div>
          {!canWriteBroadcast && (
            <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 rounded-xl px-3.5 py-2.5">
              Sign in with the verified owner Gmail account linked to admin privileges to publish global broadcasts.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Announcement title"
              className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as 'normal' | 'important')}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            >
              <option value="important">Important</option>
              <option value="normal">Standard</option>
            </select>
          </div>
          <textarea
            rows={3}
            required
            maxLength={600}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write an update for all Chathub users..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={publishing}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {publishing ? 'Publishing...' : 'Publish Broadcast'}
          </button>
        </form>

        {/* Active Broadcasts */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
            Published Broadcasts ({broadcasts.length})
          </h3>
          {broadcasts.length === 0 ? (
            <p className="text-sm text-slate-500">No announcements published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {broadcasts.map((b) => (
                <div key={b.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {b.title}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        · {b.priority} · {formatTimeAgo(b.createdAt?.toDate?.())}
                      </span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{b.body}</p>
                  </div>
                  {canWriteBroadcast && (
                    <button
                      type="button"
                      onClick={() => void deleteBroadcast(b.id)}
                      className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Stories Moderation */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
            Stories Moderation ({stories.length})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {stories.slice(0, 12).map((s) => (
              <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {s.authorName}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {s.caption || 'Photo story'} · {s.likesCount} likes
                  </p>
                </div>
                {(canWriteBroadcast || s.authorId === account.uid) && (
                  <button
                    type="button"
                    onClick={() => {
                      void deleteStoryPost(s.id);
                      onToast('Story removed by admin');
                    }}
                    className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
