export type ChatThemeId =
  | 'chathub'
  | 'ocean'
  | 'emerald'
  | 'midnight'
  | 'royal'
  | 'rose'
  | 'sunset'
  | 'teal'
  | 'sage'
  | 'berry'
  | 'carbon'
  | 'sky';

export type BubbleStyleId = 'classic' | 'soft' | 'sharp';
export type MessageSizeId = 'compact' | 'default' | 'large';

export interface ChatTheme {
  id: ChatThemeId;
  name: string;
  tagline: string;
  swatch: string;
  outgoingBg: string;
  outgoingText: string;
  outgoingMeta: string;
  incomingBgLight: string;
  incomingBgDark: string;
  incomingTextLight: string;
  incomingTextDark: string;
  wallpaperLight: string;
  wallpaperDark: string;
  patternLight: string;
  patternDark: string;
  patternSize?: string;
}

export const CHAT_THEMES: ChatTheme[] = [
  {
    id: 'chathub',
    name: 'Chathub Blue',
    tagline: 'Signature blue & crisp dots',
    swatch: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
    outgoingBg: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(219, 234, 254, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#0F172A',
    incomingTextLight: '#0F172A',
    incomingTextDark: '#F1F5F9',
    wallpaperLight: '#F4F7FB',
    wallpaperDark: '#0B1120',
    patternLight: 'radial-gradient(rgba(37, 99, 235, 0.09) 1px, transparent 1px)',
    patternDark: 'radial-gradient(rgba(96, 165, 250, 0.09) 1px, transparent 1px)',
    patternSize: '22px 22px',
  },
  {
    id: 'ocean',
    name: 'Ocean Tide',
    tagline: 'Deep azure to coastal cyan',
    swatch: 'linear-gradient(135deg, #0369A1 0%, #0891B2 100%)',
    outgoingBg: 'linear-gradient(135deg, #0369A1 0%, #0891B2 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(207, 250, 254, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#082F49',
    incomingTextLight: '#0C4A6E',
    incomingTextDark: '#E0F2FE',
    wallpaperLight: '#F0F9FF',
    wallpaperDark: '#061A29',
    patternLight: 'radial-gradient(rgba(8, 145, 178, 0.12) 1.25px, transparent 1.25px)',
    patternDark: 'radial-gradient(rgba(56, 189, 248, 0.12) 1.25px, transparent 1.25px)',
    patternSize: '24px 24px',
  },
  {
    id: 'emerald',
    name: 'Emerald Classic',
    tagline: 'Crisp forest messenger green',
    swatch: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
    outgoingBg: 'linear-gradient(135deg, #059669 0%, #047857 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(209, 250, 229, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#064E3B',
    incomingTextLight: '#0F172A',
    incomingTextDark: '#ECFDF5',
    wallpaperLight: '#ECFDF5',
    wallpaperDark: '#051E17',
    patternLight: 'radial-gradient(rgba(5, 150, 105, 0.11) 1px, transparent 1px)',
    patternDark: 'radial-gradient(rgba(52, 211, 153, 0.11) 1px, transparent 1px)',
    patternSize: '20px 20px',
  },
  {
    id: 'midnight',
    name: 'Midnight Slate',
    tagline: 'Low-glare charcoal & steel',
    swatch: 'linear-gradient(135deg, #334155 0%, #0F172A 100%)',
    outgoingBg: 'linear-gradient(135deg, #334155 0%, #1E293B 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(203, 213, 225, 0.9)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#1E293B',
    incomingTextLight: '#0F172A',
    incomingTextDark: '#F8FAFC',
    wallpaperLight: '#EEF2F6',
    wallpaperDark: '#090D16',
    patternLight:
      'linear-gradient(rgba(51, 65, 85, 0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(51, 65, 85, 0.05) 1px, transparent 1px)',
    patternDark:
      'linear-gradient(rgba(148, 163, 184, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 163, 184, 0.06) 1px, transparent 1px)',
    patternSize: '26px 26px',
  },
  {
    id: 'royal',
    name: 'Royal Indigo',
    tagline: 'Rich indigo editorial tone',
    swatch: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
    outgoingBg: 'linear-gradient(135deg, #4F46E5 0%, #3730A3 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(224, 231, 255, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#1E1B4B',
    incomingTextLight: '#1E1B4B',
    incomingTextDark: '#EEF2FF',
    wallpaperLight: '#F3F4FF',
    wallpaperDark: '#0F0D26',
    patternLight: 'radial-gradient(rgba(79, 70, 229, 0.1) 1px, transparent 1px)',
    patternDark: 'radial-gradient(rgba(129, 140, 248, 0.12) 1px, transparent 1px)',
    patternSize: '22px 22px',
  },
  {
    id: 'rose',
    name: 'Coral Rose',
    tagline: 'Warm crimson & soft blush',
    swatch: 'linear-gradient(135deg, #E11D48 0%, #BE123C 100%)',
    outgoingBg: 'linear-gradient(135deg, #E11D48 0%, #BE123C 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(255, 228, 230, 0.94)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#3B0F1E',
    incomingTextLight: '#1F2937',
    incomingTextDark: '#FFF1F2',
    wallpaperLight: '#FFF5F7',
    wallpaperDark: '#1A080F',
    patternLight: 'radial-gradient(rgba(225, 29, 72, 0.09) 1.2px, transparent 1.2px)',
    patternDark: 'radial-gradient(rgba(251, 113, 133, 0.11) 1.2px, transparent 1.2px)',
    patternSize: '22px 22px',
  },
  {
    id: 'sunset',
    name: 'Amber Sunset',
    tagline: 'Golden glow & warm stone',
    swatch: 'linear-gradient(135deg, #EA580C 0%, #D97706 100%)',
    outgoingBg: 'linear-gradient(135deg, #EA580C 0%, #C2410C 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(255, 237, 213, 0.94)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#3B1D0E',
    incomingTextLight: '#1C1917',
    incomingTextDark: '#FFF7ED',
    wallpaperLight: '#FFF8F1',
    wallpaperDark: '#190E08',
    patternLight: 'radial-gradient(rgba(234, 88, 12, 0.1) 1px, transparent 1px)',
    patternDark: 'radial-gradient(rgba(251, 146, 60, 0.11) 1px, transparent 1px)',
    patternSize: '24px 24px',
  },
  {
    id: 'teal',
    name: 'Harbor Teal',
    tagline: 'Calm lagoon with grid lines',
    swatch: 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)',
    outgoingBg: 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(204, 251, 241, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#112E2C',
    incomingTextLight: '#134E4A',
    incomingTextDark: '#F0FDFA',
    wallpaperLight: '#F0FDFA',
    wallpaperDark: '#061A19',
    patternLight:
      'linear-gradient(rgba(13, 148, 136, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(13, 148, 136, 0.06) 1px, transparent 1px)',
    patternDark:
      'linear-gradient(rgba(45, 212, 191, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(45, 212, 191, 0.06) 1px, transparent 1px)',
    patternSize: '28px 28px',
  },
  {
    id: 'sage',
    name: 'Botanical Sage',
    tagline: 'Muted olive & serene paper',
    swatch: 'linear-gradient(135deg, #4D7C0F 0%, #3F6212 100%)',
    outgoingBg: 'linear-gradient(135deg, #4D7C0F 0%, #3F6212 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(236, 252, 203, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#1F2B11',
    incomingTextLight: '#1A2E05',
    incomingTextDark: '#F7FEE7',
    wallpaperLight: '#F6F9F1',
    wallpaperDark: '#0E1408',
    patternLight: 'radial-gradient(rgba(77, 124, 15, 0.1) 1px, transparent 1px)',
    patternDark: 'radial-gradient(rgba(163, 230, 53, 0.09) 1px, transparent 1px)',
    patternSize: '22px 22px',
  },
  {
    id: 'berry',
    name: 'Plum Berry',
    tagline: 'Bold magenta-plum contrast',
    swatch: 'linear-gradient(135deg, #A21CAF 0%, #701A75 100%)',
    outgoingBg: 'linear-gradient(135deg, #A21CAF 0%, #701A75 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(250, 232, 255, 0.92)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#301036',
    incomingTextLight: '#3B0764',
    incomingTextDark: '#FDF4FF',
    wallpaperLight: '#FCF5FF',
    wallpaperDark: '#16071A',
    patternLight:
      'repeating-linear-gradient(-45deg, rgba(162, 28, 175, 0.035), rgba(162, 28, 175, 0.035) 1px, transparent 1px, transparent 14px)',
    patternDark:
      'repeating-linear-gradient(-45deg, rgba(232, 121, 249, 0.045), rgba(232, 121, 249, 0.045) 1px, transparent 1px, transparent 14px)',
    patternSize: '20px 20px',
  },
  {
    id: 'carbon',
    name: 'Carbon Mono',
    tagline: 'Pure monochrome minimalism',
    swatch: 'linear-gradient(135deg, #18181B 0%, #3F3F46 100%)',
    outgoingBg: 'linear-gradient(135deg, #18181B 0%, #27272A 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(212, 212, 216, 0.9)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#18181B',
    incomingTextLight: '#18181B',
    incomingTextDark: '#F4F4F5',
    wallpaperLight: '#F4F4F5',
    wallpaperDark: '#09090B',
    patternLight: 'radial-gradient(rgba(24, 24, 27, 0.08) 1px, transparent 1px)',
    patternDark: 'radial-gradient(rgba(244, 244, 245, 0.08) 1px, transparent 1px)',
    patternSize: '18px 18px',
  },
  {
    id: 'sky',
    name: 'Sky Breeze',
    tagline: 'Airy sky blue & crisp light',
    swatch: 'linear-gradient(135deg, #0284C7 0%, #38BDF8 100%)',
    outgoingBg: 'linear-gradient(135deg, #0284C7 0%, #0EA5E9 100%)',
    outgoingText: '#FFFFFF',
    outgoingMeta: 'rgba(224, 242, 254, 0.95)',
    incomingBgLight: '#FFFFFF',
    incomingBgDark: '#0C2B42',
    incomingTextLight: '#0F172A',
    incomingTextDark: '#F0F9FF',
    wallpaperLight: '#F2FAFF',
    wallpaperDark: '#071724',
    patternLight: 'radial-gradient(rgba(14, 165, 233, 0.11) 1.1px, transparent 1.1px)',
    patternDark: 'radial-gradient(rgba(56, 189, 248, 0.11) 1.1px, transparent 1.1px)',
    patternSize: '24px 24px',
  },
];

export const BUBBLE_STYLES: { id: BubbleStyleId; label: string; mineClass: string; theirsClass: string }[] = [
  { id: 'classic', label: 'Classic', mineClass: 'rounded-2xl rounded-br-sm', theirsClass: 'rounded-2xl rounded-bl-sm' },
  { id: 'soft', label: 'Pill Soft', mineClass: 'rounded-[1.6rem]', theirsClass: 'rounded-[1.6rem]' },
  { id: 'sharp', label: 'Editorial', mineClass: 'rounded-lg rounded-br-none', theirsClass: 'rounded-lg rounded-bl-none' },
];

export const MESSAGE_SIZES: { id: MessageSizeId; label: string; textClass: string }[] = [
  { id: 'compact', label: 'Compact', textClass: 'text-[13px]' },
  { id: 'default', label: 'Default', textClass: 'text-sm' },
  { id: 'large', label: 'Large', textClass: 'text-[15.5px]' },
];

export function getChatTheme(id?: string): ChatTheme {
  return CHAT_THEMES.find((t) => t.id === id) || CHAT_THEMES[0];
}

export function getBubbleStyle(id?: string) {
  return BUBBLE_STYLES.find((b) => b.id === id) || BUBBLE_STYLES[0];
}

export function getMessageSize(id?: string) {
  return MESSAGE_SIZES.find((s) => s.id === id) || MESSAGE_SIZES[1];
}

export interface ChatAppearancePrefs {
  themeId: ChatThemeId;
  bubbleStyle: BubbleStyleId;
  messageSize: MessageSizeId;
}

const STORAGE_KEY = 'chathub_appearance_prefs';

export function loadAppearancePrefs(): ChatAppearancePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ChatAppearancePrefs>;
      return {
        themeId: getChatTheme(parsed.themeId).id,
        bubbleStyle: getBubbleStyle(parsed.bubbleStyle).id,
        messageSize: getMessageSize(parsed.messageSize).id,
      };
    }
  } catch {
    // Use defaults
  }
  return { themeId: 'chathub', bubbleStyle: 'classic', messageSize: 'default' };
}

export function saveAppearancePrefs(prefs: ChatAppearancePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage error
  }
}
