import React from 'react';
import { Check, Palette, X } from 'lucide-react';
import {
  BUBBLE_STYLES,
  CHAT_THEMES,
  ChatAppearancePrefs,
  getBubbleStyle,
  getChatTheme,
  getMessageSize,
  MESSAGE_SIZES,
} from '../lib/chatThemes';

interface ThemePickerContentProps {
  prefs: ChatAppearancePrefs;
  darkMode: boolean;
  onChange: (next: ChatAppearancePrefs) => void;
}

export const ThemePickerContent: React.FC<ThemePickerContentProps> = ({
  prefs,
  darkMode,
  onChange,
}) => {
  const activeTheme = getChatTheme(prefs.themeId);
  const activeBubble = getBubbleStyle(prefs.bubbleStyle);
  const activeSize = getMessageSize(prefs.messageSize);

  return (
    <div className="space-y-5">
      {/* Live Message Preview */}
      <div
        className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 transition-colors"
        style={{
          backgroundColor: darkMode ? activeTheme.wallpaperDark : activeTheme.wallpaperLight,
          backgroundImage: darkMode ? activeTheme.patternDark : activeTheme.patternLight,
          backgroundSize: activeTheme.patternSize || '22px 22px',
        }}
      >
        <div className="flex justify-start">
          <div
            className={`${activeBubble.theirsClass} px-3.5 py-2 max-w-[78%] shadow-sm border border-slate-200/60 dark:border-slate-800`}
            style={{
              backgroundColor: darkMode ? activeTheme.incomingBgDark : activeTheme.incomingBgLight,
              color: darkMode ? activeTheme.incomingTextDark : activeTheme.incomingTextLight,
            }}
          >
            <p className={`${activeSize.textClass} leading-snug`}>
              This theme looks super clean on Chathub!
            </p>
            <p className="mt-1 text-[10px] opacity-60 text-right tabular-nums">10:42 AM</p>
          </div>
        </div>
        <div className="flex justify-end">
          <div
            className={`${activeBubble.mineClass} px-3.5 py-2 max-w-[78%] shadow-sm`}
            style={{
              background: activeTheme.outgoingBg,
              color: activeTheme.outgoingText,
            }}
          >
            <p className={`${activeSize.textClass} leading-snug`}>
              Yes! Using {activeTheme.name} right now.
            </p>
            <p
              className="mt-1 text-[10px] text-right tabular-nums"
              style={{ color: activeTheme.outgoingMeta }}
            >
              10:43 AM
            </p>
          </div>
        </div>
      </div>

      {/* 12 Themes Grid */}
      <div>
        <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2.5">
          Choose a theme ({CHAT_THEMES.length})
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {CHAT_THEMES.map((theme) => {
            const selected = prefs.themeId === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => onChange({ ...prefs, themeId: theme.id })}
                className={`group rounded-2xl border p-2.5 text-left transition-all ${
                  selected
                    ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40 ring-1 ring-blue-600'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-700'
                }`}
              >
                <div
                  className="h-11 w-full rounded-xl relative flex items-center justify-center overflow-hidden"
                  style={{ background: theme.swatch }}
                >
                  {selected && (
                    <span className="h-6 w-6 rounded-full bg-white text-blue-700 flex items-center justify-center shadow">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs font-bold text-slate-900 dark:text-white truncate">
                  {theme.name}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {theme.tagline}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bubble Shape & Text Size */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
            Bubble Shape
          </p>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {BUBBLE_STYLES.map((style) => (
              <button
                key={style.id}
                type="button"
                onClick={() => onChange({ ...prefs, bubbleStyle: style.id })}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  prefs.bubbleStyle === style.id
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {style.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
            Message Text Size
          </p>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            {MESSAGE_SIZES.map((sz) => (
              <button
                key={sz.id}
                type="button"
                onClick={() => onChange({ ...prefs, messageSize: sz.id })}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  prefs.messageSize === sz.id
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

interface ThemePickerModalProps {
  prefs: ChatAppearancePrefs;
  darkMode: boolean;
  onChange: (next: ChatAppearancePrefs) => void;
  onClose: () => void;
}

export const ThemePickerModal: React.FC<ThemePickerModalProps> = ({
  prefs,
  darkMode,
  onChange,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl max-h-[90vh] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Palette className="h-5 w-5 text-blue-600" />
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Message Themes
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close themes"
            className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <ThemePickerContent prefs={prefs} darkMode={darkMode} onChange={onChange} />
        </div>

        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
