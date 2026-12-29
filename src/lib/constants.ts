export const BRAND_ASSETS = {
  appIcon: '/src/assets/images/chathub_app_icon_1798276331432.jpg',
  storyCitySunset: '/src/assets/images/story_city_sunset_1798276329763.jpg',
  storyCoffeeWorkspace: '/src/assets/images/story_coffee_workspace_1798276331174.jpg',
  storyCoastalWalk: '/src/assets/images/story_coastal_walk_1798276330894.jpg',
  communityTechHub: '/src/assets/images/community_tech_hub_1798276330541.jpg',
} as const;

export const AVATAR_COLORS = [
  '#2563EB',
  '#1D4ED8',
  '#0284C7',
  '#0891B2',
  '#4F46E5',
  '#0F766E',
  '#1E40AF',
  '#334155',
] as const;

export const STORY_BACKGROUNDS = [
  { id: 'royal', label: 'Royal Blue', css: 'linear-gradient(135deg, #1E40AF 0%, #2563EB 55%, #3B82F6 100%)' },
  { id: 'midnight', label: 'Deep Ocean', css: 'linear-gradient(135deg, #0F172A 0%, #1E3A8A 60%, #1D4ED8 100%)' },
  { id: 'sky', label: 'Sky Dawn', css: 'linear-gradient(135deg, #0369A1 0%, #0EA5E9 65%, #38BDF8 100%)' },
  { id: 'indigo', label: 'Slate Indigo', css: 'linear-gradient(135deg, #312E81 0%, #4338CA 60%, #2563EB 100%)' },
  { id: 'teal', label: 'Harbor', css: 'linear-gradient(135deg, #115E59 0%, #0D9488 60%, #0284C7 100%)' },
] as const;

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🔥', '👏', '😮'] as const;

export function formatPhone(phone: string): string {
  return phone.replace(/[^\d+]/g, '').trim();
}

export function isAdminPhoneNumber(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits === '08109977018' || digits === '2348109977018' || digits.endsWith('8109977018');
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

export function formatTimeAgo(date?: Date | null): string {
  if (!date) return 'Now';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diffSec < 172800) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function safeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function generatePairingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildSmsInviteHref(phone: string, name: string): string {
  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://chathub.app';
  const body = `Hi ${name || 'there'}, join me on Chathub for fast messages, stories, and voice & video calls: ${appUrl}`;
  return `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(body)}`;
}

export function toE164Phone(raw: string, defaultCountryCode = '+234'): string {
  const trimmed = raw.trim().replace(/[^\d+]/g, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('+')) return trimmed;
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00') && digits.length > 4) {
    return `+${digits.slice(2)}`;
  }
  const national =
    defaultCountryCode !== '+39' && digits.startsWith('0') && digits.length > 6
      ? digits.slice(1)
      : digits;
  return `${defaultCountryCode}${national}`;
}

export function buildSmsVerificationHref(phone: string, code: string): string {
  const body = `Your Chathub verification code is ${code}. Do not share this code with anyone.`;
  return `sms:${encodeURIComponent(phone)}?body=${encodeURIComponent(body)}`;
}

