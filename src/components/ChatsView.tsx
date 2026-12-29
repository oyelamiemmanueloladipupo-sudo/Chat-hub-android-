import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  ArrowLeft,
  BarChart3,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  MapPin,
  Mic,
  Palette,
  Paperclip,
  Phone,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Square,
  Star,
  Timer,
  Trash2,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AVATAR_COLORS,
  formatBytes,
  formatDuration,
  formatTimeAgo,
  REACTION_EMOJIS,
} from '../lib/constants';
import {
  createChatRoom,
  sendChatMessage,
  updateChatPreferences,
  updateMessageFields,
} from '../lib/firestoreService';
import {
  ChatAppearancePrefs,
  getBubbleStyle,
  getChatTheme,
  getMessageSize,
} from '../lib/chatThemes';
import { getCountryFromPhone } from '../lib/countries';
import { blobToCompactDataUrl } from '../lib/mediaStore';
import { Chat, Contact, Message, UserAccount } from '../types';
import { Avatar } from './Avatar';
import { CameraCaptureMeta, CameraModal } from './CameraModal';
import { PhotoEditorModal, PhotoEditResult } from './PhotoEditorModal';
import { ThemePickerModal } from './ThemePickerModal';

interface ChatsViewProps {
  account: UserAccount;
  chats: Chat[];
  contacts: Contact[];
  activeChatId: string | null;
  appearancePrefs: ChatAppearancePrefs;
  darkMode: boolean;
  onChangeAppearancePrefs: (next: ChatAppearancePrefs) => void;
  onSelectChat: (chatId: string | null) => void;
  onStartCall: (peerName: string, peerColor: string, type: 'voice' | 'video') => void;
  onToast: (msg: string) => void;
}

type ChatFilter = 'all' | 'groups' | 'pinned';

export const ChatsView: React.FC<ChatsViewProps> = ({
  account,
  chats,
  contacts,
  activeChatId,
  appearancePrefs,
  darkMode,
  onChangeAppearancePrefs,
  onSelectChat,
  onStartCall,
  onToast,
}) => {
  const activeTheme = useMemo(() => getChatTheme(appearancePrefs.themeId), [appearancePrefs.themeId]);
  const activeBubble = useMemo(() => getBubbleStyle(appearancePrefs.bubbleStyle), [appearancePrefs.bubbleStyle]);
  const activeSize = useMemo(() => getMessageSize(appearancePrefs.messageSize), [appearancePrefs.messageSize]);
  const wallpaperStyle = useMemo<React.CSSProperties>(
    () => ({
      backgroundColor: darkMode ? activeTheme.wallpaperDark : activeTheme.wallpaperLight,
      backgroundImage: darkMode ? activeTheme.patternDark : activeTheme.patternLight,
      backgroundSize: activeTheme.patternSize || '22px 22px',
    }),
    [activeTheme, darkMode],
  );
  const [filter, setFilter] = useState<ChatFilter>('all');
  const [searchText, setSearchText] = useState('');
  const [msgSearch, setMsgSearch] = useState('');
  const [showMsgSearch, setShowMsgSearch] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [viewOnceToggle, setViewOnceToggle] = useState(false);

  // Modals
  const [showNewModal, setShowNewModal] = useState<'direct' | 'group' | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [showCamera, setShowCamera] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleTime, setScheduleTime] = useState('');
  const [showChatInfo, setShowChatInfo] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<{ url: string; title: string } | null>(null);
  const [pendingEditPhoto, setPendingEditPhoto] = useState<{ src: string; fileName: string } | null>(null);

  // Voice recording
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) || null,
    [chats, activeChatId],
  );

  // Real-time messages listener for the selected chat
  useEffect(() => {
    if (!activeChatId) {
      setMessages([]);
      return;
    }
    const q = query(
      collection(db, 'chats', activeChatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(150),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Message, 'id'>),
        }));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `chats/${activeChatId}/messages`),
    );
    return unsub;
  }, [activeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeChatId]);

  const filteredChats = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return [...chats]
      .filter((c) => {
        if (filter === 'groups' && c.type !== 'group') return false;
        if (filter === 'pinned' && !c.pinned) return false;
        if (!q) return true;
        return (
          c.title.toLowerCase().includes(q) ||
          (c.lastMessage || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        const ta = a.updatedAt?.toMillis?.() || 0;
        const tb = b.updatedAt?.toMillis?.() || 0;
        return tb - ta;
      });
  }, [chats, filter, searchText]);

  const visibleMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.fileName || '').toLowerCase().includes(q) ||
        (m.pollQuestion || '').toLowerCase().includes(q),
    );
  }, [messages, msgSearch]);

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeChat) return;
    const text = draft.trim();
    if (!text) return;

    setDraft('');
    try {
      if (editingMsg) {
        await updateMessageFields(activeChat.id, editingMsg.id, { text, edited: true });
        setEditingMsg(null);
        onToast('Message updated');
        return;
      }
      await sendChatMessage({
        chatId: activeChat.id,
        senderId: account.uid,
        senderName: account.displayName,
        type: 'text',
        text,
        replyToId: replyTo?.id,
        replyToPreview: replyTo?.text.slice(0, 120),
      });
      setReplyTo(null);
    } catch {
      onToast('Could not send message.');
    }
  };

  const handleScheduleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat || !draft.trim() || !scheduleTime) return;
    const text = draft.trim();
    setDraft('');
    setShowScheduleModal(false);
    try {
      await sendChatMessage({
        chatId: activeChat.id,
        senderId: account.uid,
        senderName: account.displayName,
        type: 'text',
        text,
        scheduledFor: new Date(scheduleTime).toLocaleString(),
      });
      setScheduleTime('');
      onToast('Scheduled message saved to thread');
    } catch {
      onToast('Failed to schedule message.');
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setShowAttachMenu(false);
    if (!file || !activeChat) return;

    const isImg = file.type.startsWith('image/');
    const isVid = file.type.startsWith('video/');
    try {
      if (isImg) {
        const reader = new FileReader();
        reader.onload = () => {
          const src = String(reader.result || '');
          if (src) {
            setPendingEditPhoto({ src, fileName: file.name });
          }
        };
        reader.onerror = () => onToast('Could not open image for editing.');
        reader.readAsDataURL(file);
        return;
      } else if (isVid) {
        await sendChatMessage({
          chatId: activeChat.id,
          senderId: account.uid,
          senderName: account.displayName,
          type: 'video',
          text: `Video clip attached: ${file.name}`,
          fileName: file.name,
          fileSize: formatBytes(file.size),
        });
        onToast('Video attachment sent');
      } else {
        await sendChatMessage({
          chatId: activeChat.id,
          senderId: account.uid,
          senderName: account.displayName,
          type: 'file',
          text: `Shared file: ${file.name}`,
          fileName: file.name,
          fileSize: formatBytes(file.size),
        });
        onToast('File sent');
      }
    } catch {
      onToast('Could not attach file.');
    }
  };

  const handleCameraCaptured = async (
    dataUrl: string,
    fileName: string,
    meta?: CameraCaptureMeta,
  ) => {
    if (!activeChat) return;
    const isOnce = meta?.viewOnce ?? viewOnceToggle;
    const label = meta?.caption?.trim() || (isOnce ? 'View-once photo' : 'Camera photo');
    try {
      await sendChatMessage({
        chatId: activeChat.id,
        senderId: account.uid,
        senderName: account.displayName,
        type: 'image',
        text: label,
        mediaUrl: dataUrl,
        fileName,
        viewOnce: isOnce,
      });
      setViewOnceToggle(false);
      onToast(meta?.isHd ? 'HD photo sent' : 'Photo sent');
    } catch {
      onToast('Could not send camera photo.');
    }
  };

  const handlePhotoEditorSave = async (result: PhotoEditResult) => {
    setPendingEditPhoto(null);
    await handleCameraCaptured(result.dataUrl, result.fileName, {
      caption: result.caption,
      viewOnce: result.viewOnce,
      isHd: result.isHd,
    });
  };

  const handleSendLocation = () => {
    setShowAttachMenu(false);
    if (!activeChat) return;
    if (!navigator.geolocation) {
      onToast('Location is unavailable in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude.toFixed(4);
        const lng = pos.coords.longitude.toFixed(4);
        await sendChatMessage({
          chatId: activeChat.id,
          senderId: account.uid,
          senderName: account.displayName,
          type: 'location',
          text: `Shared live location: ${lat}, ${lng}`,
        });
        onToast('Location shared');
      },
      () => {
        onToast('Location permission was denied.');
      },
    );
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChat) return;
    const q = pollQuestion.trim();
    const opts = pollOptions.map((o) => o.trim()).filter(Boolean).slice(0, 6);
    if (!q || opts.length < 2) {
      onToast('Enter a question and at least 2 options.');
      return;
    }
    setShowPollModal(false);
    setPollQuestion('');
    setPollOptions(['', '']);
    await sendChatMessage({
      chatId: activeChat.id,
      senderId: account.uid,
      senderName: account.displayName,
      type: 'poll',
      text: q,
      pollQuestion: q,
      pollOptions: opts,
    });
    onToast('Poll sent');
  };

  const handleVotePoll = async (msg: Message, optionIndex: number) => {
    if (!activeChat || !msg.pollOptions) return;
    const counts = [...(msg.pollVoteCounts || msg.pollOptions.map(() => 0))];
    counts[optionIndex] = (counts[optionIndex] || 0) + 1;
    await updateMessageFields(activeChat.id, msg.id, { pollVoteCounts: counts });
  };

  const startVoiceRecording = async () => {
    if (!activeChat) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onToast('Voice recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const compactAudio = await blobToCompactDataUrl(blob, 230000);
        await sendChatMessage({
          chatId: activeChat.id,
          senderId: account.uid,
          senderName: account.displayName,
          type: 'voice',
          text: `Voice note (${formatDuration(duration)})`,
          mediaUrl: compactAudio || undefined,
          durationSec: duration,
          fileSize: formatBytes(blob.size),
        });
        onToast('Voice message sent');
      };
      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);
      recorder.start();
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      onToast('Microphone permission denied.');
    }
  };

  const stopVoiceRecording = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleCreateChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const isGroup = showNewModal === 'group';
    const pickedNames = contacts
      .filter((c) => selectedContactIds.includes(c.id))
      .map((c) => c.name);
    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    try {
      const id = await createChatRoom({
        type: isGroup ? 'group' : 'direct',
        title,
        description: newDesc.trim() || (isGroup ? 'Chathub group conversation' : ''),
        avatarColor: color,
        createdBy: account.uid,
        participantIds: [account.uid],
        participantNames: [account.displayName, ...pickedNames],
        initialMessage: isGroup
          ? `${account.displayName} created group "${title}"`
          : `Started conversation with ${title}`,
      });
      setShowNewModal(null);
      setNewTitle('');
      setNewDesc('');
      setSelectedContactIds([]);
      onSelectChat(id);
      onToast(isGroup ? 'Group created' : 'Chat started');
    } catch {
      onToast('Could not create chat.');
    }
  };

  const handleExportChat = () => {
    if (!activeChat) return;
    const lines = [
      `Chathub Export — ${activeChat.title}`,
      `Exported on ${new Date().toLocaleString()}`,
      '----------------------------------------',
      ...messages.map(
        (m) => `[${m.createdAt?.toDate?.()?.toLocaleString() || 'Now'}] ${m.senderName}: ${m.text}`,
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chathub_${activeChat.title.replace(/\s+/g, '_').toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Chat exported as text file');
  };

  const starredMessages = useMemo(() => messages.filter((m) => m.starred), [messages]);
  const pinnedMsg = useMemo(() => messages.find((m) => m.pinned) || null, [messages]);

  return (
    <div className="flex h-full w-full overflow-hidden bg-white dark:bg-slate-950">
      {/* Left Pane: Chat List */}
      <aside
        className={`${
          activeChatId ? 'hidden md:flex' : 'flex'
        } w-full md:w-80 lg:w-96 shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950`}
      >
        <div className="px-4 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Chats
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowNewModal('group')}
                title="New group"
                className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-600 transition-colors"
              >
                <Users className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setShowNewModal('direct')}
                title="New chat"
                className="h-10 w-10 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition-colors"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="relative mt-3">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search chats or messages"
              className="w-full rounded-xl bg-slate-100 dark:bg-slate-900 pl-9 pr-3 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="mt-3 flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
            {(['all', 'groups', 'pinned'] as ChatFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-900">
          {filteredChats.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No conversations yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tap + to start a new chat or create a group.
              </p>
              <button
                type="button"
                onClick={() => setShowNewModal('direct')}
                className="mt-4 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Start a Chat
              </button>
            </div>
          ) : (
            filteredChats.map((chat) => {
              const selected = chat.id === activeChatId;
              return (
                <button
                  key={chat.id}
                  type="button"
                  onClick={() => onSelectChat(chat.id)}
                  className={`w-full px-4 py-3.5 flex items-center gap-3 text-left transition-colors min-h-[68px] ${
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/70'
                  }`}
                >
                  <Avatar name={chat.title} color={chat.avatarColor || '#2563EB'} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                        {chat.title}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                        {formatTimeAgo(chat.updatedAt?.toDate?.())}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {chat.lastMessage}
                      </p>
                      <div className="flex items-center gap-1 shrink-0 text-slate-400">
                        {chat.type === 'group' && (
                          <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                            Group
                          </span>
                        )}
                        {chat.muted && <VolumeX className="h-3.5 w-3.5" />}
                        {chat.pinned && <Pin className="h-3.5 w-3.5 text-blue-600" />}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Pane: Active Thread */}
      <section
        className={`${
          activeChatId ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col min-w-0 bg-slate-50 dark:bg-slate-950`}
      >
        {!activeChat ? (
          <div
            className="flex-1 flex flex-col items-center justify-center p-8 text-center transition-colors"
            style={wallpaperStyle}
          >
            <div className="max-w-sm rounded-3xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
              <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Chathub for every screen
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Pick a conversation on the left, or start a new chat or group with voice notes, camera shots, polls, and scheduled messages.
              </p>
              <button
                type="button"
                onClick={() => setShowNewModal('direct')}
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                New Conversation
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Thread Header */}
            <header className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => onSelectChat(null)}
                  aria-label="Back to chats"
                  className="md:hidden h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowChatInfo(true)}
                  className="flex items-center gap-2.5 min-w-0 text-left"
                >
                  <Avatar
                    name={activeChat.title}
                    color={activeChat.avatarColor || '#2563EB'}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                      {activeChat.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {activeChat.type === 'group' ? 'Group' : 'Direct'}
                      {activeChat.disappearingSeconds ? ` · Disappearing ${activeChat.disappearingSeconds / 3600}h` : ''}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onStartCall(activeChat.title, activeChat.avatarColor || '#2563EB', 'voice')}
                  title="Voice call"
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-600"
                >
                  <Phone className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(activeChat.title, activeChat.avatarColor || '#2563EB', 'video')}
                  title="Video call"
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-600"
                >
                  <Video className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowThemeModal(true)}
                  title="Message theme"
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 hover:text-blue-600"
                >
                  <Palette className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMsgSearch((s) => !s)}
                  title="Search messages"
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Search className="h-4 w-4" />
                </button>
              </div>
            </header>

            {showMsgSearch && (
              <div className="px-4 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={msgSearch}
                  onChange={(e) => setMsgSearch(e.target.value)}
                  placeholder="Search inside this conversation..."
                  className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    setMsgSearch('');
                    setShowMsgSearch(false);
                  }}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  Close
                </button>
              </div>
            )}

            {pinnedMsg && (
              <div className="px-4 py-2 bg-blue-50/90 dark:bg-blue-950/60 border-b border-blue-100 dark:border-blue-900 flex items-center justify-between gap-2 text-xs text-blue-900 dark:text-blue-200">
                <div className="flex items-center gap-2 truncate">
                  <Pin className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span className="truncate font-medium">{pinnedMsg.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void updateMessageFields(activeChat.id, pinnedMsg.id, { pinned: false })}
                  className="text-blue-700 dark:text-blue-300 hover:underline shrink-0"
                >
                  Unpin
                </button>
              </div>
            )}

            {/* Message Stream */}
            <div
              className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 space-y-2.5 transition-colors"
              style={wallpaperStyle}
            >
              {visibleMessages.map((msg) => {
                const mine = msg.senderId === account.uid;
                const isSystem = msg.type === 'system';

                if (isSystem) {
                  return (
                    <div key={msg.id} className="flex justify-center my-2">
                      <p className="max-w-md text-center text-xs text-slate-600 dark:text-slate-300 bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-1.5">
                        {msg.text}
                      </p>
                    </div>
                  );
                }

                const showActions = selectedMsgId === msg.id;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      onClick={() => setSelectedMsgId(showActions ? null : msg.id)}
                      className={`group relative max-w-[85%] sm:max-w-[70%] px-3.5 py-2.5 shadow-sm cursor-pointer transition-all ${
                        mine
                          ? activeBubble.mineClass
                          : `${activeBubble.theirsClass} border border-slate-200/70 dark:border-slate-800`
                      }`}
                      style={
                        mine
                          ? {
                              background: activeTheme.outgoingBg,
                              color: activeTheme.outgoingText,
                            }
                          : {
                              backgroundColor: darkMode
                                ? activeTheme.incomingBgDark
                                : activeTheme.incomingBgLight,
                              color: darkMode
                                ? activeTheme.incomingTextDark
                                : activeTheme.incomingTextLight,
                            }
                      }
                    >
                      {!mine && activeChat.type === 'group' && (
                        <p className="text-[11px] font-bold text-blue-600 dark:text-blue-400 mb-0.5">
                          {msg.senderName}
                        </p>
                      )}

                      {msg.replyToPreview && (
                        <div
                          className={`mb-1.5 rounded-lg px-2.5 py-1.5 text-xs border ${
                            mine
                              ? 'bg-black/15 border-white/25 text-white/95'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <p className="truncate">{msg.replyToPreview}</p>
                        </div>
                      )}

                      {msg.deletedForAll ? (
                        <p
                          className={`text-xs italic ${mine ? '' : 'text-slate-400'}`}
                          style={mine ? { color: activeTheme.outgoingMeta } : undefined}
                        >
                          This message was deleted
                        </p>
                      ) : msg.type === 'image' && msg.mediaUrl ? (
                        msg.viewOnce && msg.viewed ? (
                          <p
                            className={`text-xs italic flex items-center gap-1.5 ${mine ? '' : 'text-slate-500'}`}
                            style={mine ? { color: activeTheme.outgoingMeta } : undefined}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View-once photo opened
                          </p>
                        ) : (
                          <div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxMedia({ url: msg.mediaUrl!, title: msg.fileName || 'Photo' });
                                if (msg.viewOnce && !msg.viewed) {
                                  void updateMessageFields(activeChat.id, msg.id, { viewed: true });
                                }
                              }}
                              className="block rounded-xl overflow-hidden max-w-[260px]"
                            >
                              {msg.viewOnce ? (
                                <div className="flex items-center gap-2 px-4 py-3 bg-white/15 rounded-xl text-xs font-semibold">
                                  <Eye className="h-4 w-4" />
                                  Tap to open view-once photo
                                </div>
                              ) : (
                                <img
                                  src={msg.mediaUrl}
                                  alt={msg.fileName || 'Sent photo'}
                                  className="w-full max-h-60 object-cover"
                                />
                              )}
                            </button>
                            {msg.fileName && !msg.viewOnce && (
                              <p
                                className={`mt-1 text-[11px] ${mine ? '' : 'text-slate-500'}`}
                                style={mine ? { color: activeTheme.outgoingMeta } : undefined}
                              >
                                {msg.fileName}
                              </p>
                            )}
                          </div>
                        )
                      ) : msg.type === 'voice' ? (
                        <div className="min-w-[190px]">
                          {msg.mediaUrl ? (
                            <audio controls src={msg.mediaUrl} className="w-full h-9" />
                          ) : (
                            <div className="flex items-center gap-2 text-xs font-medium">
                              <Mic className="h-4 w-4" />
                              <span>Voice message · {formatDuration(msg.durationSec || 0)}</span>
                            </div>
                          )}
                        </div>
                      ) : msg.type === 'file' || msg.type === 'video' ? (
                        <div className="flex items-center gap-2.5 text-sm">
                          <div className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${mine ? 'bg-black/15' : 'bg-blue-50 dark:bg-blue-950 text-blue-600'}`}>
                            {msg.type === 'video' ? <Video className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium truncate">{msg.fileName || msg.text}</p>
                            {msg.fileSize && (
                              <p
                                className={`text-[11px] tabular-nums ${mine ? '' : 'text-slate-500'}`}
                                style={mine ? { color: activeTheme.outgoingMeta } : undefined}
                              >
                                {msg.fileSize}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : msg.type === 'poll' && msg.pollOptions ? (
                        <div className="min-w-[220px] space-y-2">
                          <p className="font-display text-sm font-bold flex items-center gap-1.5">
                            <BarChart3 className="h-4 w-4 shrink-0" />
                            {msg.pollQuestion || msg.text}
                          </p>
                          <div className="space-y-1.5">
                            {(() => {
                              const counts = msg.pollVoteCounts || msg.pollOptions.map(() => 0);
                              const total = counts.reduce((acc, n) => acc + n, 0) || 1;
                              return msg.pollOptions.map((opt, idx) => {
                                const c = counts[idx] || 0;
                                const pct = Math.round((c / total) * 100);
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleVotePoll(msg, idx);
                                    }}
                                    className={`w-full text-left rounded-lg px-2.5 py-1.5 text-xs transition-colors overflow-hidden relative border ${
                                      mine
                                        ? 'border-white/30 bg-black/15 hover:bg-black/25 text-white'
                                        : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2 relative z-10">
                                      <span className="font-medium truncate">{opt}</span>
                                      <span className="tabular-nums opacity-85">
                                        {c} ({pct}%)
                                      </span>
                                    </div>
                                  </button>
                                );
                              });
                            })()}
                          </div>
                        </div>
                      ) : msg.type === 'location' ? (
                        <div className="flex items-center gap-2 text-sm">
                          <MapPin className="h-4 w-4 shrink-0" />
                          <span>{msg.text}</span>
                        </div>
                      ) : (
                        <p className={`${activeSize.textClass} leading-relaxed whitespace-pre-wrap break-words`}>
                          {msg.text}
                        </p>
                      )}

                      <div
                        className={`mt-1 flex items-center justify-end gap-1.5 text-[10px] tabular-nums ${
                          mine ? '' : 'text-slate-400'
                        }`}
                        style={mine ? { color: activeTheme.outgoingMeta } : undefined}
                      >
                        {msg.scheduledFor && (
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-2.5 w-2.5" />
                            Scheduled
                          </span>
                        )}
                        {msg.starred && <Star className="h-2.5 w-2.5 fill-current" />}
                        {msg.pinned && <Pin className="h-2.5 w-2.5" />}
                        {msg.edited && <span>edited</span>}
                        <span>{formatTimeAgo(msg.createdAt?.toDate?.())}</span>
                        {mine &&
                          (account.readReceipts !== false ? (
                            <CheckCheck className="h-3 w-3" />
                          ) : (
                            <Check className="h-3 w-3" />
                          ))}
                      </div>

                      {msg.reactionSummary && (
                        <div className="mt-1 flex justify-end">
                          <span className="rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-xs shadow-sm text-slate-900 dark:text-white">
                            {msg.reactionSummary}
                          </span>
                        </div>
                      )}
                    </div>

                    {showActions && !msg.deletedForAll && (
                      <div className="mt-1 flex flex-wrap items-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-2 py-1 shadow-sm">
                        {REACTION_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              void updateMessageFields(activeChat.id, msg.id, {
                                reactionSummary: emoji,
                              });
                              setSelectedMsgId(null);
                            }}
                            className="h-7 w-7 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-sm"
                          >
                            {emoji}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(msg);
                            setSelectedMsgId(null);
                          }}
                          title="Reply"
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Reply className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void updateMessageFields(activeChat.id, msg.id, {
                              starred: !msg.starred,
                            });
                            setSelectedMsgId(null);
                          }}
                          title="Star"
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Star className={`h-3.5 w-3.5 ${msg.starred ? 'text-amber-500 fill-amber-500' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void updateMessageFields(activeChat.id, msg.id, {
                              pinned: !msg.pinned,
                            });
                            setSelectedMsgId(null);
                          }}
                          title="Pin"
                          className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pin className="h-3.5 w-3.5" />
                        </button>
                        {mine && msg.type === 'text' && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(msg);
                              setDraft(msg.text);
                              setSelectedMsgId(null);
                            }}
                            title="Edit"
                            className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {mine && (
                          <button
                            type="button"
                            onClick={() => {
                              void updateMessageFields(activeChat.id, msg.id, {
                                deletedForAll: true,
                                text: 'Deleted message',
                              });
                              setSelectedMsgId(null);
                            }}
                            title="Delete for everyone"
                            className="h-7 w-7 rounded-lg flex items-center justify-center text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>

            {/* Reply / Editing Strip */}
            {(replyTo || editingMsg) && (
              <div className="px-4 py-2 bg-blue-50 dark:bg-blue-950/60 border-t border-blue-100 dark:border-blue-900 flex items-center justify-between gap-3">
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-blue-700 dark:text-blue-300">
                    {editingMsg ? 'Editing message' : `Replying to ${replyTo?.senderName}`}
                  </p>
                  <p className="truncate text-slate-600 dark:text-slate-300">
                    {editingMsg ? editingMsg.text : replyTo?.text}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                    setEditingMsg(null);
                    setDraft('');
                  }}
                  aria-label="Cancel"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-white/70"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Composer */}
            <div className="relative px-3 sm:px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 pb-safe">
              {showAttachMenu && (
                <div className="absolute bottom-full left-3 mb-2 w-60 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-lg p-2 grid grid-cols-2 gap-1.5 z-20">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <Paperclip className="h-5 w-5 text-blue-600" />
                    Files & Media
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowCamera(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <Camera className="h-5 w-5 text-blue-600" />
                    Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowPollModal(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <BarChart3 className="h-5 w-5 text-blue-600" />
                    Live Poll
                  </button>
                  <button
                    type="button"
                    onClick={handleSendLocation}
                    className="flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <MapPin className="h-5 w-5 text-blue-600" />
                    Location
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewOnceToggle((v) => !v);
                      setShowAttachMenu(false);
                      onToast(viewOnceToggle ? 'View-once off' : 'Next photo will be View-Once');
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-semibold ${
                      viewOnceToggle
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40'
                    }`}
                  >
                    <Eye className="h-5 w-5" />
                    View Once
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachMenu(false);
                      setShowScheduleModal(true);
                    }}
                    className="flex flex-col items-center gap-1 rounded-xl p-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                  >
                    <Clock className="h-5 w-5 text-blue-600" />
                    Schedule
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,.pdf,.doc,.docx,.txt,.zip"
                className="hidden"
                onChange={(e) => void handleFileSelected(e)}
              />

              <form onSubmit={(e) => void handleSendText(e)} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAttachMenu((s) => !s)}
                  aria-label="Attach"
                  className="h-11 w-11 shrink-0 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Paperclip className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowCamera(true)}
                  aria-label="Open camera"
                  className="h-11 w-11 shrink-0 rounded-xl hidden sm:flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Camera className="h-5 w-5" />
                </button>

                {recording ? (
                  <div className="flex-1 flex items-center justify-between rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-2.5 text-sm font-semibold text-red-700 dark:text-red-300">
                    <span className="inline-flex items-center gap-2">
                      <Mic className="h-4 w-4" />
                      Recording voice note...
                    </span>
                    <span className="font-mono tabular-nums">{formatDuration(recordSec)}</span>
                  </div>
                ) : (
                  <input
                    type="text"
                    maxLength={2000}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={viewOnceToggle ? 'Type caption or send view-once photo...' : 'Type a message...'}
                    className="flex-1 min-w-0 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[44px]"
                  />
                )}

                {draft.trim() ? (
                  <button
                    type="submit"
                    aria-label="Send message"
                    className="h-11 w-11 shrink-0 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition-colors"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                ) : recording ? (
                  <button
                    type="button"
                    onClick={stopVoiceRecording}
                    aria-label="Stop and send voice note"
                    className="h-11 w-11 shrink-0 rounded-xl bg-red-600 text-white flex items-center justify-center hover:bg-red-700 transition-colors"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startVoiceRecording()}
                    aria-label="Record voice message"
                    className="h-11 w-11 shrink-0 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition-colors"
                  >
                    <Mic className="h-4 w-4" />
                  </button>
                )}
              </form>
            </div>
          </>
        )}
      </section>

      {/* Camera Modal */}
      {showCamera && (
        <CameraModal
          title="Chathub Camera"
          showCaption
          showViewOnce
          initialViewOnce={viewOnceToggle}
          submitLabel="Send"
          onCapture={(dataUrl, name, meta) => void handleCameraCaptured(dataUrl, name, meta)}
          onClose={() => setShowCamera(false)}
        />
      )}

      {/* Photo Editor for Gallery Picks & Lightbox Re-edits */}
      {pendingEditPhoto && (
        <PhotoEditorModal
          imageSrc={pendingEditPhoto.src}
          fileName={pendingEditPhoto.fileName}
          title="Edit & Send Photo"
          showCaption
          showViewOnce
          initialViewOnce={viewOnceToggle}
          submitLabel="Send"
          onSave={(res) => void handlePhotoEditorSave(res)}
          onCancel={() => setPendingEditPhoto(null)}
        />
      )}

      {/* New Chat / Group Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handleCreateChat(e)}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {showNewModal === 'group' ? 'New Group' : 'New Chat'}
              </h3>
              <button
                type="button"
                onClick={() => setShowNewModal(null)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {showNewModal === 'group' ? 'Group Name' : 'Contact or Chat Name'}
              </label>
              <input
                type="text"
                required
                maxLength={100}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={showNewModal === 'group' ? 'e.g. Project Builders' : 'e.g. Sarah Johnson'}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {showNewModal === 'group' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Group Description
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="What is this group about?"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {contacts.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                      Add saved contacts
                    </p>
                    <div className="max-h-36 overflow-y-auto space-y-1">
                      {contacts.map((c) => {
                        const checked = selectedContactIds.includes(c.id);
                        return (
                          <label
                            key={c.id}
                            className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedContactIds((prev) =>
                                  checked ? prev.filter((id) => id !== c.id) : [...prev, c.id],
                                )
                              }
                            />
                            <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                              {c.name}
                            </span>
                            <span className="ml-auto text-xs font-mono text-slate-400">
                              {getCountryFromPhone(c.phone)?.flag ? `${getCountryFromPhone(c.phone)?.flag} ` : ''}
                              {c.phone}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 min-h-[46px]"
            >
              {showNewModal === 'group' ? 'Create Group' : 'Start Chat'}
            </button>
          </form>
        </div>
      )}

      {/* Poll Modal */}
      {showPollModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handleCreatePoll(e)}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Create Live Poll
              </h3>
              <button
                type="button"
                onClick={() => setShowPollModal(false)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              maxLength={200}
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Ask a question..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            {pollOptions.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                maxLength={80}
                value={opt}
                onChange={(e) =>
                  setPollOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                }
                placeholder={`Option ${idx + 1}`}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            ))}
            {pollOptions.length < 6 && (
              <button
                type="button"
                onClick={() => setPollOptions((p) => [...p, ''])}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                + Add another option
              </button>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700"
            >
              Post Poll
            </button>
          </form>
        </div>
      )}

      {/* Schedule Modal */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handleScheduleSend(e)}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Schedule Message
              </h3>
              <button
                type="button"
                onClick={() => setShowScheduleModal(false)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write your scheduled message..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <input
              type="datetime-local"
              required
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700"
            >
              Schedule Note
            </button>
          </form>
        </div>
      )}

      {/* Chat Info Drawer */}
      {showChatInfo && activeChat && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm">
          <div className="w-full max-w-sm h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 p-6 overflow-y-auto flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Conversation Info
              </h3>
              <button
                type="button"
                onClick={() => setShowChatInfo(false)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-6 flex flex-col items-center text-center">
              <Avatar name={activeChat.title} color={activeChat.avatarColor || '#2563EB'} size="xl" />
              <h4 className="mt-3 font-display text-xl font-bold text-slate-900 dark:text-white">
                {activeChat.title}
              </h4>
              <p className="mt-1 text-xs text-slate-500">
                {activeChat.description || 'End-to-end synced Chathub thread'}
              </p>
            </div>

            <div className="mt-6 space-y-2 border-t border-slate-100 dark:border-slate-800 pt-5">
              <button
                type="button"
                onClick={() => void updateChatPreferences(activeChat.id, { pinned: !activeChat.pinned })}
                className="w-full flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Pin className="h-4 w-4 text-blue-600" />
                  Pin conversation
                </span>
                <span className="text-xs text-slate-500">{activeChat.pinned ? 'On' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() => void updateChatPreferences(activeChat.id, { muted: !activeChat.muted })}
                className="w-full flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  <VolumeX className="h-4 w-4 text-blue-600" />
                  Mute notifications
                </span>
                <span className="text-xs text-slate-500">{activeChat.muted ? 'Muted' : 'Off'}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateChatPreferences(activeChat.id, {
                    disappearingSeconds: activeChat.disappearingSeconds ? 0 : 86400,
                  })
                }
                className="w-full flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Timer className="h-4 w-4 text-blue-600" />
                  Disappearing messages
                </span>
                <span className="text-xs text-slate-500">
                  {activeChat.disappearingSeconds ? '24h' : 'Off'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleExportChat}
                className="w-full flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Download className="h-4 w-4 text-blue-600" />
                  Export chat (.txt)
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowChatInfo(false);
                  setShowThemeModal(true);
                }}
                className="w-full flex items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Palette className="h-4 w-4 text-blue-600" />
                  Message theme
                </span>
                <span className="text-xs text-slate-500">{activeTheme.name}</span>
              </button>
            </div>

            {starredMessages.length > 0 && (
              <div className="mt-6 border-t border-slate-100 dark:border-slate-800 pt-5">
                <h5 className="text-xs font-bold text-slate-500 mb-3">
                  Starred Messages ({starredMessages.length})
                </h5>
                <div className="space-y-2">
                  {starredMessages.map((sm) => (
                    <div
                      key={sm.id}
                      className="rounded-xl bg-slate-50 dark:bg-slate-800/70 p-3 text-xs text-slate-700 dark:text-slate-300"
                    >
                      <p className="font-semibold text-blue-600">{sm.senderName}</p>
                      <p className="mt-0.5">{sm.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox for images */}
      {lightboxMedia && (
        <div
          onClick={() => setLightboxMedia(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4"
        >
          <img
            src={lightboxMedia.url}
            alt={lightboxMedia.title}
            className="max-h-[76vh] max-w-full rounded-2xl object-contain"
          />
          <p className="mt-3 text-sm text-white/80 text-center">{lightboxMedia.title}</p>
          <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => {
                setPendingEditPhoto({
                  src: lightboxMedia.url,
                  fileName: `chathub_edit_${Date.now()}.jpg`,
                });
                setLightboxMedia(null);
              }}
              className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white"
            >
              Edit &amp; Resend
            </button>
            <button
              type="button"
              onClick={() => setLightboxMedia(null)}
              className="px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Message Themes Modal */}
      {showThemeModal && (
        <ThemePickerModal
          prefs={appearancePrefs}
          darkMode={darkMode}
          onChange={onChangeAppearancePrefs}
          onClose={() => setShowThemeModal(false)}
        />
      )}
    </div>
  );
};
