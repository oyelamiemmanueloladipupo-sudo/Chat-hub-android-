import React, { useState } from 'react';
import {
  Check,
  Copy,
  Laptop,
  Monitor,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';

interface LaptopGuideModalProps {
  onClose: () => void;
  onStartLink?: () => void;
  actionLabel?: string;
}

export const LaptopGuideModal: React.FC<LaptopGuideModalProps> = ({
  onClose,
  onStartLink,
  actionLabel = 'Link a Laptop Now',
}) => {
  const [copied, setCopied] = useState(false);
  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://chathub.app';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback: ignore if clipboard blocked
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-6 py-5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Laptop className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
                How to Connect with a Laptop
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No download needed · Works on Windows, Mac &amp; Chromebook
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close guide"
            className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {/* Copyable Laptop URL */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
              <Monitor className="h-3.5 w-3.5 text-blue-600" />
              Open this Chathub link in your laptop browser:
            </p>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-mono text-slate-700 dark:text-slate-300 truncate">
                {appUrl}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 min-h-[36px]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          </div>

          {/* Step-by-step instructions */}
          <ol className="space-y-4">
            <li className="flex items-start gap-3">
              <span className="h-7 w-7 shrink-0 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                1
              </span>
              <div className="text-sm leading-relaxed">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Laptop className="h-4 w-4 text-blue-600" />
                  Open Chathub on your laptop
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Visit the link above in Chrome, Edge, Safari, or Firefox, then click{' '}
                  <strong>Link laptop with QR</strong> on the welcome screen.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="h-7 w-7 shrink-0 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                2
              </span>
              <div className="text-sm leading-relaxed">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <QrCode className="h-4 w-4 text-blue-600" />
                  Keep the QR code and pairing code visible
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Your laptop screen displays a live QR code, a <strong>Session ID</strong>, and a{' '}
                  <strong>6-character pairing code</strong>.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="h-7 w-7 shrink-0 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                3
              </span>
              <div className="text-sm leading-relaxed">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-blue-600" />
                  Approve from your phone
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  On your signed-in phone, open{' '}
                  <strong>Settings → Linked Devices → Link a Laptop Device</strong>. Scan the QR
                  code or type the Session ID and 6-character code, then tap{' '}
                  <strong>Approve Laptop Link</strong>.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="h-7 w-7 shrink-0 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                4
              </span>
              <div className="text-sm leading-relaxed">
                <p className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Start chatting on the big screen
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Your laptop links automatically in seconds and stays synced with your messages,
                  stories, communities, and chathub.ai.
                </p>
              </div>
            </li>
          </ol>

          {/* Troubleshooting tips */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
            <p className="font-semibold text-slate-800 dark:text-slate-200">Quick tips</p>
            <p>• If the QR code says expired or isn&apos;t found, click <strong>Refresh Code</strong> on the laptop screen.</p>
            <p>• Camera permission blocked? Type the Session ID and 6-character code manually — it works just as fast.</p>
            <p>• Always sign out on shared or public computers after chatting.</p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
          >
            Close
          </button>
          {onStartLink && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onStartLink();
              }}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700 min-h-[40px]"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
