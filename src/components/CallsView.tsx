import React, { useState } from 'react';
import { Phone, PhoneCall, Video } from 'lucide-react';
import { formatDuration, formatTimeAgo } from '../lib/constants';
import { CallRecord } from '../types';
import { Avatar } from './Avatar';

interface CallsViewProps {
  calls: CallRecord[];
  onStartCall: (peerName: string, peerColor: string, type: 'voice' | 'video') => void;
}

export const CallsView: React.FC<CallsViewProps> = ({ calls, onStartCall }) => {
  const [dialName, setDialName] = useState('');

  const handleDial = (type: 'voice' | 'video') => {
    const target = dialName.trim() || 'Chathub Friend';
    onStartCall(target, '#2563EB', type);
    setDialName('');
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Calls
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Start crisp voice or video calls and track your call history.
        </p>

        <div className="mt-5 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={dialName}
            onChange={(e) => setDialName(e.target.value)}
            placeholder="Enter name or phone number to call"
            className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleDial('voice')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px]"
            >
              <Phone className="h-4 w-4" />
              Voice Call
            </button>
            <button
              type="button"
              onClick={() => handleDial('video')}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-4 py-2.5 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 min-h-[44px]"
            >
              <Video className="h-4 w-4" />
              Video Call
            </button>
          </div>
        </div>

        <h3 className="mt-7 mb-3 text-xs font-bold text-slate-500">Recent Calls</h3>
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {calls.length === 0 ? (
            <div className="p-12 text-center">
              <PhoneCall className="h-10 w-10 text-blue-600 mx-auto mb-3" />
              <p className="font-display text-base font-bold text-slate-900 dark:text-white">
                No recent calls
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Place a voice or video call from above or from any chat thread.
              </p>
            </div>
          ) : (
            calls.map((c) => (
              <div key={c.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={c.receiverName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {c.receiverName}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums">
                      {c.type === 'video' ? 'Video' : 'Voice'} · {formatDuration(c.durationSec)} ·{' '}
                      {formatTimeAgo(c.createdAt?.toDate?.())}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStartCall(c.receiverName, '#2563EB', c.type)}
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                >
                  {c.type === 'video' ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
