import { Timestamp } from 'firebase/firestore';

export type NavTab = 'chats' | 'ai' | 'stories' | 'communities' | 'calls' | 'contacts' | 'settings' | 'admin';

export type MessageType =
  | 'text'
  | 'image'
  | 'video'
  | 'file'
  | 'voice'
  | 'poll'
  | 'location'
  | 'system';

export const LIMITS = {
  DISPLAY_NAME_MAX: 80,
  ABOUT_MAX: 200,
  PHONE_MAX: 32,
  CHAT_TITLE_MAX: 100,
  CHAT_DESC_MAX: 300,
  MESSAGE_TEXT_MAX: 2000,
  STORY_CAPTION_MAX: 500,
  COMMENT_TEXT_MAX: 400,
  COMMUNITY_NAME_MAX: 80,
  COMMUNITY_DESC_MAX: 360,
  MEDIA_URL_MAX: 260000,
  BROADCAST_TITLE_MAX: 120,
  BROADCAST_BODY_MAX: 600,
} as const;

export const ADMIN_PHONE = '08109977018';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'jacknicolas293@gmail.com';

export interface UserAccount {
  uid: string;
  displayName: string;
  phone: string;
  phoneVerified: boolean;
  email?: string;
  about?: string;
  avatarColor?: string;
  avatarUrl?: string;
  role: 'user' | 'admin';
  isAdminPhone?: boolean;
  notificationsEnabled?: boolean;
  readReceipts?: boolean;
  disappearingDefault?: number;
  themeMode?: 'light' | 'dark';
  chatLockPin?: string;
  lastBackupLabel?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  about?: string;
  avatarColor: string;
  avatarUrl?: string;
  isOnline?: boolean;
  isDiscoverable: boolean;
  isVerified?: boolean;
  updatedAt?: Timestamp;
}

export interface Contact {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  onChathub: boolean;
  targetUid?: string;
  invitedViaSms: boolean;
  notes?: string;
  createdAt?: Timestamp;
}

export interface Chat {
  id: string;
  type: 'direct' | 'group' | 'community_announce';
  title: string;
  description?: string;
  avatarColor?: string;
  createdBy: string;
  participantIds: string[];
  participantNames?: string[];
  lastMessage: string;
  lastSenderId?: string;
  pinned?: boolean;
  muted?: boolean;
  disappearingSeconds?: number;
  communityId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  mediaUrl?: string;
  fileName?: string;
  fileSize?: string;
  durationSec?: number;
  replyToId?: string;
  replyToPreview?: string;
  starred?: boolean;
  pinned?: boolean;
  edited?: boolean;
  deletedForAll?: boolean;
  viewOnce?: boolean;
  viewed?: boolean;
  pollQuestion?: string;
  pollOptions?: string[];
  pollVoteCounts?: number[];
  reactionSummary?: string;
  scheduledFor?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Story {
  id: string;
  authorId: string;
  authorName: string;
  authorColor?: string;
  visibility: 'public';
  mediaType: 'text' | 'image' | 'video';
  mediaUrl?: string;
  bgStyle?: string;
  caption: string;
  likesCount: number;
  commentsCount: number;
  resharesCount: number;
  savesCount: number;
  resharedFromAuthor?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StoryComment {
  id: string;
  storyId: string;
  authorId: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp;
}

export interface Community {
  id: string;
  name: string;
  description: string;
  category: string;
  coverUrl?: string;
  ownerId: string;
  ownerName: string;
  isPublic: boolean;
  memberIds: string[];
  memberCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CallRecord {
  id: string;
  callerId: string;
  callerName: string;
  receiverId?: string;
  receiverName: string;
  type: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  durationSec: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DeviceLink {
  sessionId: string;
  pairingCode: string;
  status: 'pending' | 'linked' | 'revoked';
  deviceLabel: string;
  linkedUid?: string;
  linkedName?: string;
  linkedPhone?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BackupSnapshot {
  id: string;
  ownerId: string;
  label: string;
  chatsCount: number;
  messagesCount: number;
  contactsCount: number;
  storiesCount: number;
  sizeLabel: string;
  includeMedia?: boolean;
  createdAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: 'message' | 'call' | 'story' | 'community' | 'system' | 'admin';
  read: boolean;
  createdAt?: Timestamp;
}

export interface Broadcast {
  id: string;
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  priority: 'normal' | 'important';
  isPublished: boolean;
  createdAt?: Timestamp;
}
