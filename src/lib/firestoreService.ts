import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { BRAND_ASSETS, generatePairingCode, isAdminPhoneNumber, safeId } from './constants';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  LIMITS,
  MessageType,
  UserAccount,
} from '../types';

function isOfflineError(error: unknown): boolean {
  if (!error) return false;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  const code = (error as { code?: string })?.code?.toLowerCase() || '';
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore') ||
    msg.includes('network')
  );
}

function getCachedAccountKey(uid: string): string {
  return `chathub_cached_account_${uid}`;
}

export function loadCachedUserAccount(uid: string): UserAccount | null {
  try {
    const raw = localStorage.getItem(getCachedAccountKey(uid));
    if (!raw) return null;
    return JSON.parse(raw) as UserAccount;
  } catch {
    return null;
  }
}

export function saveCachedUserAccount(acct: UserAccount): void {
  try {
    localStorage.setItem(getCachedAccountKey(acct.uid), JSON.stringify(acct));
  } catch {
    // Ignore storage quota errors
  }
}

export async function ensureUserDocuments(params: {
  uid: string;
  email: string;
  displayName: string;
  phone: string;
  phoneVerified: boolean;
  avatarColor?: string;
  avatarUrl?: string;
}): Promise<UserAccount> {
  const userRef = doc(db, 'users', params.uid);
  const profileRef = doc(db, 'userProfiles', params.uid);
  const isBootstrappedAdmin = params.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
  const adminPhoneFlag = isAdminPhoneNumber(params.phone);

  try {
    const snap = await getDoc(userRef);
    const cleanName = (params.displayName || 'Chathub User').trim().slice(0, LIMITS.DISPLAY_NAME_MAX);
    const cleanPhone = (params.phone || '').trim().slice(0, LIMITS.PHONE_MAX);
    const cleanEmail = (params.email || '').trim().slice(0, 160);
    const color = params.avatarColor || '#2563EB';

    if (!snap.exists()) {
      const accountPayload = {
        uid: params.uid,
        displayName: cleanName,
        phone: cleanPhone,
        phoneVerified: params.phoneVerified,
        email: cleanEmail,
        about: adminPhoneFlag
          ? 'Chathub Administrator · Emmanuel tech'
          : 'Available on Chathub',
        avatarColor: color,
        ...(params.avatarUrl ? { avatarUrl: params.avatarUrl.slice(0, LIMITS.MEDIA_URL_MAX) } : {}),
        role: isBootstrappedAdmin ? 'admin' : 'user',
        isAdminPhone: adminPhoneFlag,
        notificationsEnabled: true,
        readReceipts: true,
        disappearingDefault: 0,
        themeMode: 'light' as const,
        lastBackupLabel: 'Not backed up yet',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, accountPayload);

      await setDoc(profileRef, {
        uid: params.uid,
        displayName: cleanName,
        about: accountPayload.about,
        avatarColor: color,
        ...(params.avatarUrl ? { avatarUrl: params.avatarUrl.slice(0, LIMITS.MEDIA_URL_MAX) } : {}),
        isOnline: true,
        isDiscoverable: true,
        isVerified: isBootstrappedAdmin || adminPhoneFlag,
        updatedAt: serverTimestamp(),
      });

      const created = {
        ...accountPayload,
        role: accountPayload.role as 'user' | 'admin',
      } as unknown as UserAccount;
      saveCachedUserAccount(created);
      return created;
    }

    const existing = snap.data() as UserAccount;
    const nextPhone = cleanPhone || existing.phone || '';
    const nextAdminPhone = isAdminPhoneNumber(nextPhone) || Boolean(existing.isAdminPhone);

    const cleanAvatarUrl = params.avatarUrl !== undefined ? params.avatarUrl.slice(0, LIMITS.MEDIA_URL_MAX) : undefined;
    const userUpdates: Record<string, unknown> = {
      displayName: cleanName || existing.displayName,
      phone: nextPhone,
      phoneVerified: params.phoneVerified || existing.phoneVerified,
      email: cleanEmail || existing.email || '',
      isAdminPhone: nextAdminPhone,
      updatedAt: serverTimestamp(),
    };
    if (cleanAvatarUrl) userUpdates.avatarUrl = cleanAvatarUrl;
    await updateDoc(userRef, userUpdates);

    const profileSnap = await getDoc(profileRef);
    if (!profileSnap.exists()) {
      await setDoc(profileRef, {
        uid: params.uid,
        displayName: cleanName || existing.displayName,
        about: existing.about || 'Available on Chathub',
        avatarColor: existing.avatarColor || color,
        ...(cleanAvatarUrl || existing.avatarUrl ? { avatarUrl: cleanAvatarUrl || existing.avatarUrl } : {}),
        isOnline: true,
        isDiscoverable: true,
        isVerified: existing.role === 'admin' || nextAdminPhone,
        updatedAt: serverTimestamp(),
      });
    } else {
      const profileUpdate: Record<string, unknown> = {
        displayName: cleanName || existing.displayName,
        isOnline: true,
        updatedAt: serverTimestamp(),
      };
      if (cleanAvatarUrl) profileUpdate.avatarUrl = cleanAvatarUrl;
      await updateDoc(profileRef, profileUpdate);
    }

    const hydrated: UserAccount = {
      ...existing,
      displayName: cleanName || existing.displayName,
      phone: nextPhone,
      phoneVerified: params.phoneVerified || existing.phoneVerified,
      email: cleanEmail || existing.email || '',
      avatarUrl: cleanAvatarUrl || existing.avatarUrl,
      isAdminPhone: nextAdminPhone,
    };
    saveCachedUserAccount(hydrated);
    return hydrated;
  } catch (error) {
    if (isOfflineError(error)) {
      const cached = loadCachedUserAccount(params.uid);
      if (cached) return cached;
      const fallback: UserAccount = {
        uid: params.uid,
        displayName: (params.displayName || 'Chathub User').trim().slice(0, LIMITS.DISPLAY_NAME_MAX),
        phone: (params.phone || '').trim().slice(0, LIMITS.PHONE_MAX),
        phoneVerified: params.phoneVerified,
        email: (params.email || '').trim().slice(0, 160),
        about: adminPhoneFlag ? 'Chathub Administrator · Emmanuel tech' : 'Available on Chathub',
        avatarColor: params.avatarColor || '#2563EB',
        avatarUrl: params.avatarUrl ? params.avatarUrl.slice(0, LIMITS.MEDIA_URL_MAX) : undefined,
        role: isBootstrappedAdmin ? 'admin' : 'user',
        isAdminPhone: adminPhoneFlag,
        notificationsEnabled: true,
        readReceipts: true,
        disappearingDefault: 0,
        themeMode: 'light',
        lastBackupLabel: 'Not backed up yet',
      };
      saveCachedUserAccount(fallback);
      return fallback;
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${params.uid}`);
  }
}

export async function updateUserAccountSettings(
  uid: string,
  updates: Partial<{
    displayName: string;
    about: string;
    avatarColor: string;
    avatarUrl: string;
    phone: string;
    phoneVerified: boolean;
    isAdminPhone: boolean;
    notificationsEnabled: boolean;
    readReceipts: boolean;
    disappearingDefault: number;
    themeMode: 'light' | 'dark';
    chatLockPin: string;
    lastBackupLabel: string;
  }>,
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) clean.displayName = updates.displayName.slice(0, LIMITS.DISPLAY_NAME_MAX);
    if (updates.about !== undefined) clean.about = updates.about.slice(0, LIMITS.ABOUT_MAX);
    if (updates.avatarColor !== undefined) clean.avatarColor = updates.avatarColor.slice(0, 32);
    if (updates.avatarUrl !== undefined) clean.avatarUrl = updates.avatarUrl.slice(0, LIMITS.MEDIA_URL_MAX);
    if (updates.phone !== undefined) clean.phone = updates.phone.slice(0, LIMITS.PHONE_MAX);
    if (updates.phoneVerified !== undefined) clean.phoneVerified = updates.phoneVerified;
    if (updates.isAdminPhone !== undefined) clean.isAdminPhone = updates.isAdminPhone;
    if (updates.notificationsEnabled !== undefined) clean.notificationsEnabled = updates.notificationsEnabled;
    if (updates.readReceipts !== undefined) clean.readReceipts = updates.readReceipts;
    if (updates.disappearingDefault !== undefined) clean.disappearingDefault = updates.disappearingDefault;
    if (updates.themeMode !== undefined) clean.themeMode = updates.themeMode;
    if (updates.chatLockPin !== undefined) clean.chatLockPin = updates.chatLockPin.slice(0, 16);
    if (updates.lastBackupLabel !== undefined) clean.lastBackupLabel = updates.lastBackupLabel.slice(0, 80);

    await updateDoc(doc(db, 'users', uid), clean);

    const profileUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) profileUpdates.displayName = clean.displayName;
    if (updates.about !== undefined) profileUpdates.about = clean.about;
    if (updates.avatarColor !== undefined) profileUpdates.avatarColor = clean.avatarColor;
    if (updates.avatarUrl !== undefined) profileUpdates.avatarUrl = clean.avatarUrl;
    if (Object.keys(profileUpdates).length > 1) {
      await updateDoc(doc(db, 'userProfiles', uid), profileUpdates);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function createContactRecord(params: {
  ownerId: string;
  name: string;
  phone: string;
  onChathub: boolean;
  invitedViaSms: boolean;
  notes?: string;
  targetUid?: string;
}): Promise<string> {
  const id = safeId('contact');
  try {
    await setDoc(doc(db, 'contacts', id), {
      ownerId: params.ownerId,
      name: params.name.trim().slice(0, 80),
      phone: params.phone.trim().slice(0, 32),
      onChathub: params.onChathub,
      invitedViaSms: params.invitedViaSms,
      notes: (params.notes || '').trim().slice(0, 240),
      targetUid: (params.targetUid || '').trim().slice(0, 128),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `contacts/${id}`);
  }
}

export async function updateContactRecord(
  contactId: string,
  updates: Partial<{ name: string; phone: string; invitedViaSms: boolean; onChathub: boolean; notes: string }>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'contacts', contactId), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `contacts/${contactId}`);
  }
}

export async function deleteContactRecord(contactId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'contacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `contacts/${contactId}`);
  }
}

export async function createChatRoom(params: {
  type: 'direct' | 'group' | 'community_announce';
  title: string;
  description?: string;
  avatarColor?: string;
  createdBy: string;
  participantIds: string[];
  participantNames?: string[];
  initialMessage?: string;
  communityId?: string;
  disappearingSeconds?: number;
}): Promise<string> {
  const id = safeId('chat');
  const uniqueIds = Array.from(new Set([params.createdBy, ...params.participantIds])).slice(0, 50);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'chats', id), {
      type: params.type,
      title: params.title.trim().slice(0, LIMITS.CHAT_TITLE_MAX),
      description: (params.description || '').trim().slice(0, LIMITS.CHAT_DESC_MAX),
      avatarColor: params.avatarColor || '#2563EB',
      createdBy: params.createdBy,
      participantIds: uniqueIds,
      participantNames: (params.participantNames || []).slice(0, 50),
      lastMessage: (params.initialMessage || 'Conversation started').slice(0, 300),
      lastSenderId: params.createdBy,
      pinned: false,
      muted: false,
      disappearingSeconds: params.disappearingSeconds || 0,
      communityId: (params.communityId || '').slice(0, 128),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.initialMessage) {
      const msgId = safeId('msg');
      batch.set(doc(db, 'chats', id, 'messages', msgId), {
        chatId: id,
        senderId: params.createdBy,
        senderName: 'Chathub',
        type: 'system' as MessageType,
        text: params.initialMessage.slice(0, LIMITS.MESSAGE_TEXT_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `chats/${id}`);
  }
}

export async function sendChatMessage(params: {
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
  viewOnce?: boolean;
  pollQuestion?: string;
  pollOptions?: string[];
  scheduledFor?: string;
}): Promise<string> {
  const msgId = safeId('msg');
  const summaryLabel =
    params.type === 'image'
      ? 'Photo'
      : params.type === 'video'
        ? 'Video'
        : params.type === 'voice'
          ? `Voice note (${params.durationSec || 0}s)`
          : params.type === 'file'
            ? params.fileName || 'Document'
            : params.type === 'poll'
              ? `Poll: ${params.pollQuestion || params.text}`
              : params.type === 'location'
                ? 'Shared location'
                : params.text;

  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      chatId: params.chatId,
      senderId: params.senderId,
      senderName: params.senderName.trim().slice(0, 80) || 'User',
      type: params.type,
      text: params.text.slice(0, LIMITS.MESSAGE_TEXT_MAX),
      starred: false,
      pinned: false,
      edited: false,
      deletedForAll: false,
      viewOnce: Boolean(params.viewOnce),
      viewed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.mediaUrl && params.mediaUrl.length <= LIMITS.MEDIA_URL_MAX) {
      payload.mediaUrl = params.mediaUrl;
    }
    if (params.fileName) payload.fileName = params.fileName.slice(0, 160);
    if (params.fileSize) payload.fileSize = params.fileSize.slice(0, 40);
    if (typeof params.durationSec === 'number') payload.durationSec = params.durationSec;
    if (params.replyToId) payload.replyToId = params.replyToId.slice(0, 128);
    if (params.replyToPreview) payload.replyToPreview = params.replyToPreview.slice(0, 160);
    if (params.pollQuestion) payload.pollQuestion = params.pollQuestion.slice(0, 200);
    if (params.pollOptions && params.pollOptions.length > 0) {
      payload.pollOptions = params.pollOptions.slice(0, 6);
      payload.pollVoteCounts = params.pollOptions.slice(0, 6).map(() => 0);
    }
    if (params.scheduledFor) payload.scheduledFor = params.scheduledFor.slice(0, 40);

    batch.set(doc(db, 'chats', params.chatId, 'messages', msgId), payload);
    batch.update(doc(db, 'chats', params.chatId), {
      lastMessage: summaryLabel.slice(0, 300),
      lastSenderId: params.senderId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${params.chatId}/messages/${msgId}`);
  }
}

export async function updateMessageFields(
  chatId: string,
  messageId: string,
  updates: Partial<{
    text: string;
    edited: boolean;
    deletedForAll: boolean;
    starred: boolean;
    pinned: boolean;
    reactionSummary: string;
    viewed: boolean;
    pollVoteCounts: number[];
  }>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId, 'messages', messageId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}/messages/${messageId}`);
  }
}

export async function updateChatPreferences(
  chatId: string,
  updates: Partial<{ pinned: boolean; muted: boolean; disappearingSeconds: number; title: string; description: string }>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `chats/${chatId}`);
  }
}

export async function createStoryPost(params: {
  authorId: string;
  authorName: string;
  authorColor?: string;
  mediaType: 'text' | 'image' | 'video';
  mediaUrl?: string;
  bgStyle?: string;
  caption: string;
  resharedFromAuthor?: string;
}): Promise<string> {
  const id = safeId('story');
  try {
    const payload: Record<string, unknown> = {
      authorId: params.authorId,
      authorName: params.authorName.trim().slice(0, 80) || 'Chathub User',
      authorColor: params.authorColor || '#2563EB',
      visibility: 'public',
      mediaType: params.mediaType,
      bgStyle: (params.bgStyle || 'royal').slice(0, 64),
      caption: params.caption.slice(0, LIMITS.STORY_CAPTION_MAX),
      likesCount: 0,
      commentsCount: 0,
      resharesCount: 0,
      savesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.mediaUrl && params.mediaUrl.length <= LIMITS.MEDIA_URL_MAX) {
      payload.mediaUrl = params.mediaUrl;
    }
    if (params.resharedFromAuthor) {
      payload.resharedFromAuthor = params.resharedFromAuthor.slice(0, 80);
    }
    await setDoc(doc(db, 'stories', id), payload);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stories/${id}`);
  }
}

export async function bumpStoryCounter(
  storyId: string,
  field: 'likesCount' | 'commentsCount' | 'resharesCount' | 'savesCount',
  delta: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'stories', storyId), {
      [field]: increment(delta),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stories/${storyId}`);
  }
}

export async function addStoryComment(params: {
  storyId: string;
  authorId: string;
  authorName: string;
  text: string;
}): Promise<string> {
  const commentId = safeId('cmt');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'stories', params.storyId, 'comments', commentId), {
      storyId: params.storyId,
      authorId: params.authorId,
      authorName: params.authorName.trim().slice(0, 80) || 'User',
      text: params.text.trim().slice(0, LIMITS.COMMENT_TEXT_MAX),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'stories', params.storyId), {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return commentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stories/${params.storyId}/comments/${commentId}`);
  }
}

export async function deleteStoryPost(storyId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stories/${storyId}`);
  }
}

export async function createCommunityRecord(params: {
  name: string;
  description: string;
  category: string;
  coverUrl?: string;
  ownerId: string;
  ownerName: string;
}): Promise<string> {
  const id = safeId('comm');
  try {
    await setDoc(doc(db, 'communities', id), {
      name: params.name.trim().slice(0, LIMITS.COMMUNITY_NAME_MAX),
      description: params.description.trim().slice(0, LIMITS.COMMUNITY_DESC_MAX),
      category: params.category.trim().slice(0, 40) || 'General',
      coverUrl: (params.coverUrl || '').slice(0, 500),
      ownerId: params.ownerId,
      ownerName: params.ownerName.trim().slice(0, 80),
      isPublic: true,
      memberIds: [params.ownerId],
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `communities/${id}`);
  }
}

export async function toggleCommunityMembership(
  communityId: string,
  uid: string,
  currentMemberIds: string[],
  currentCount: number,
): Promise<void> {
  const isMember = currentMemberIds.includes(uid);
  const nextIds = isMember
    ? currentMemberIds.filter((m) => m !== uid)
    : Array.from(new Set([...currentMemberIds, uid])).slice(0, 100);
  if (nextIds.length === 0) return;
  const nextCount = isMember ? Math.max(1, currentCount - 1) : currentCount + 1;
  try {
    await updateDoc(doc(db, 'communities', communityId), {
      memberIds: nextIds,
      memberCount: nextCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `communities/${communityId}`);
  }
}

export async function logCallRecord(params: {
  callerId: string;
  callerName: string;
  receiverId?: string;
  receiverName: string;
  type: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'missed' | 'declined';
  durationSec: number;
}): Promise<string> {
  const id = safeId('call');
  try {
    await setDoc(doc(db, 'calls', id), {
      callerId: params.callerId,
      callerName: params.callerName.trim().slice(0, 80),
      receiverId: (params.receiverId || '').slice(0, 128),
      receiverName: params.receiverName.trim().slice(0, 80),
      type: params.type,
      status: params.status,
      durationSec: Math.max(0, Math.floor(params.durationSec)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `calls/${id}`);
  }
}

export async function createDeviceLinkSession(deviceLabel = 'Laptop Browser'): Promise<{
  sessionId: string;
  pairingCode: string;
}> {
  const sessionId = safeId('link');
  const pairingCode = generatePairingCode();
  try {
    await setDoc(doc(db, 'deviceLinks', sessionId), {
      sessionId,
      pairingCode,
      status: 'pending',
      deviceLabel: deviceLabel.slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { sessionId, pairingCode };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `deviceLinks/${sessionId}`);
  }
}

export async function approveDeviceLink(params: {
  sessionId: string;
  linkedUid: string;
  linkedName: string;
  linkedPhone: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'deviceLinks', params.sessionId), {
      status: 'linked',
      linkedUid: params.linkedUid,
      linkedName: params.linkedName.slice(0, 80),
      linkedPhone: params.linkedPhone.slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `deviceLinks/${params.sessionId}`);
  }
}

export async function createBackupSnapshot(params: {
  ownerId: string;
  label: string;
  chatsCount: number;
  messagesCount: number;
  contactsCount: number;
  storiesCount: number;
  includeMedia: boolean;
}): Promise<string> {
  const id = safeId('bkp');
  const approxKb = Math.max(
    12,
    params.chatsCount * 8 +
      params.messagesCount * 2 +
      params.contactsCount * 1 +
      params.storiesCount * 14 +
      (params.includeMedia ? 420 : 0),
  );
  const sizeLabel = approxKb > 1024 ? `${(approxKb / 1024).toFixed(1)} MB` : `${approxKb} KB`;
  try {
    await setDoc(doc(db, 'backups', id), {
      ownerId: params.ownerId,
      label: params.label.trim().slice(0, 100),
      chatsCount: params.chatsCount,
      messagesCount: params.messagesCount,
      contactsCount: params.contactsCount,
      storiesCount: params.storiesCount,
      sizeLabel,
      includeMedia: params.includeMedia,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', params.ownerId), {
      lastBackupLabel: `${new Date().toLocaleDateString()} · ${sizeLabel}`,
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `backups/${id}`);
  }
}

export async function createNotificationItem(params: {
  userId: string;
  title: string;
  body: string;
  category: 'message' | 'call' | 'story' | 'community' | 'system' | 'admin';
}): Promise<void> {
  const id = safeId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      userId: params.userId,
      title: params.title.slice(0, 120),
      body: params.body.slice(0, 320),
      category: params.category,
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function createBroadcast(params: {
  title: string;
  body: string;
  authorId: string;
  authorName: string;
  priority: 'normal' | 'important';
}): Promise<string> {
  const id = safeId('bcast');
  try {
    await setDoc(doc(db, 'broadcasts', id), {
      title: params.title.trim().slice(0, LIMITS.BROADCAST_TITLE_MAX),
      body: params.body.trim().slice(0, LIMITS.BROADCAST_BODY_MAX),
      authorId: params.authorId,
      authorName: params.authorName.trim().slice(0, 80),
      priority: params.priority,
      isPublished: true,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `broadcasts/${id}`);
  }
}

export async function deleteBroadcast(broadcastId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'broadcasts', broadcastId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `broadcasts/${broadcastId}`);
  }
}

const activeSeeds = new Set<string>();

/**
 * Seeds starter Chathub content ONCE per user (triggered from an explicit button or first-time setup).
 */
export async function seedStarterWorkspace(uid: string, displayName: string): Promise<void> {
  if (activeSeeds.has(uid)) return;
  activeSeeds.add(uid);
  try {
    const existingChats = await getDocs(
      query(collection(db, 'chats'), where('participantIds', 'array-contains', uid), limit(1)),
    );
    if (!existingChats.empty) return;

    const welcomeChatId = safeId('chat');
    const teamChatId = safeId('chat');
    const story1Id = safeId('story');
    const story2Id = safeId('story');
    const story3Id = safeId('story');
    const commId = safeId('comm');

    const batch = writeBatch(db);

    // 1. Welcome chat with Emmanuel tech
    batch.set(doc(db, 'chats', welcomeChatId), {
      type: 'direct',
      title: 'Emmanuel tech',
      description: 'Official Chathub updates and welcome guide',
      avatarColor: '#1D4ED8',
      createdBy: uid,
      participantIds: [uid],
      participantNames: [displayName, 'Emmanuel tech'],
      lastMessage: 'Welcome to Chathub! Try voice notes, polls, camera, stories, and QR laptop sync.',
      lastSenderId: uid,
      pinned: true,
      muted: false,
      disappearingSeconds: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', welcomeChatId, 'messages', safeId('msg')), {
      chatId: welcomeChatId,
      senderId: uid,
      senderName: 'Emmanuel tech',
      type: 'system',
      text: 'Welcome to Chathub! Send messages, voice notes, photos, videos, files, live polls, or scheduled messages right here.',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Starter group chat
    batch.set(doc(db, 'chats', teamChatId), {
      type: 'group',
      title: 'Weekend Hangout Group',
      description: 'Plan meetups, vote in polls, and share snapshots',
      avatarColor: '#0284C7',
      createdBy: uid,
      participantIds: [uid],
      participantNames: [displayName],
      lastMessage: 'Poll: Where should we meet on Saturday?',
      lastSenderId: uid,
      pinned: false,
      muted: false,
      disappearingSeconds: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'chats', teamChatId, 'messages', safeId('msg')), {
      chatId: teamChatId,
      senderId: uid,
      senderName: displayName,
      type: 'poll',
      text: 'Where should we meet on Saturday?',
      pollQuestion: 'Where should we meet on Saturday?',
      pollOptions: ['Waterfront Lounge', 'City Innovation Hub', 'Beach Boardwalk'],
      pollVoteCounts: [2, 4, 1],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 3. Starter stories using generated assets
    batch.set(doc(db, 'stories', story1Id), {
      authorId: uid,
      authorName: 'Emmanuel tech',
      authorColor: '#1D4ED8',
      visibility: 'public',
      mediaType: 'image',
      mediaUrl: BRAND_ASSETS.storyCitySunset,
      bgStyle: 'royal',
      caption: 'Golden hour over the harbor — welcome to Chathub!',
      likesCount: 12,
      commentsCount: 0,
      resharesCount: 3,
      savesCount: 4,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stories', story2Id), {
      authorId: uid,
      authorName: displayName,
      authorColor: '#2563EB',
      visibility: 'public',
      mediaType: 'image',
      mediaUrl: BRAND_ASSETS.storyCoffeeWorkspace,
      bgStyle: 'sky',
      caption: 'Linked my laptop via QR code — messaging feels effortless across screens.',
      likesCount: 7,
      commentsCount: 0,
      resharesCount: 1,
      savesCount: 2,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stories', story3Id), {
      authorId: uid,
      authorName: 'Chathub Updates',
      authorColor: '#0F766E',
      visibility: 'public',
      mediaType: 'image',
      mediaUrl: BRAND_ASSETS.storyCoastalWalk,
      bgStyle: 'midnight',
      caption: 'Evening coastal walk. Drop a comment or reshare to your story feed!',
      likesCount: 19,
      commentsCount: 0,
      resharesCount: 5,
      savesCount: 6,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 4. Starter community
    batch.set(doc(db, 'communities', commId), {
      name: 'Emmanuel Tech Builders',
      description: 'Official community for app tips, product releases, mobile & web builders, and Q&A.',
      category: 'Technology',
      coverUrl: BRAND_ASSETS.communityTechHub,
      ownerId: uid,
      ownerName: displayName,
      isPublic: true,
      memberIds: [uid],
      memberCount: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 5. Welcome notification
    batch.set(doc(db, 'notifications', safeId('notif')), {
      userId: uid,
      title: 'Welcome to Chathub',
      body: 'Your account is ready. Link your laptop via QR code or invite friends by SMS anytime.',
      category: 'system',
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    if (isOfflineError(error)) {
      console.warn('Skipping starter workspace seed while Firestore is offline.');
      return;
    }
    handleFirestoreError(error, OperationType.WRITE, 'seedStarterWorkspace');
  } finally {
    activeSeeds.delete(uid);
  }
}
