import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clapperboard,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Languages,
  Loader2,
  Palette,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { compressImageToDataUrl } from '../lib/mediaStore';
import { UserAccount } from '../types';
import { CameraModal } from './CameraModal';
import { MotionClipPlayer, MotionSpec } from './MotionClipPlayer';

const API_BASE = ((import.meta.env.VITE_API_BASE_URL as string | undefined) || '').replace(/\/$/, '');

type AiTab = 'chat' | 'art' | 'motion' | 'tools';

interface AiSource {
  url: string;
  title?: string;
}

interface AiMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  imagePreview?: string;
  sources?: AiSource[];
  ts: number;
}

interface SvgArtwork {
  title: string;
  description: string;
  svg: string;
  aspectRatio: '1:1' | '16:9' | '9:16';
}

interface ChathubAiViewProps {
  account: UserAccount;
  onToast: (msg: string) => void;
}

const STARTER_PROMPTS = [
  'Explain how Wi-Fi works simply',
  'Plan a 3-day budget trip to Nairobi',
  'Write a polite birthday message for my boss',
  'Latest news in football today',
];

const LANGUAGES = [
  'English',
  'French',
  'Spanish',
  'Arabic',
  'Portuguese',
  'Yoruba',
  'Igbo',
  'Hausa',
  'Swahili',
  'Hindi',
  'Chinese (Simplified)',
  'Japanese',
  'Korean',
  'German',
  'Italian',
  'Turkish',
  'Russian',
  'Dutch',
];

const TONES = ['Professional', 'Friendly', 'Concise', 'Funny', 'Formal', 'Persuasive'];

function svgToDataUrl(svg: string): string {
  const utf8 = unescape(encodeURIComponent(svg));
  return `data:image/svg+xml;base64,${btoa(utf8)}`;
}

export const ChathubAiView: React.FC<ChathubAiViewProps> = ({ account, onToast }) => {
  const historyKey = `chathub_ai_messages_${account.uid}`;
  const [aiTab, setAiTab] = useState<AiTab>('chat');

  // Chat state
  const [messages, setMessages] = useState<AiMessage[]>(() => {
    try {
      const raw = localStorage.getItem(historyKey);
      if (raw) return JSON.parse(raw) as AiMessage[];
    } catch {
      // Ignore
    }
    return [];
  });
  const [input, setInput] = useState('');
  const [useSearch, setUseSearch] = useState(true);
  const [attachedImg, setAttachedImg] = useState<string>('');
  const [showCamera, setShowCamera] = useState(false);
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  // Free Illustration / Logo Studio state
  const [artPrompt, setArtPrompt] = useState('');
  const [artStyle, setArtStyle] = useState<'gradient' | 'flat' | 'minimal' | 'poster' | 'logo'>('gradient');
  const [artRatio, setArtRatio] = useState<'1:1' | '16:9' | '9:16'>('1:1');
  const [artLoading, setArtLoading] = useState(false);
  const [artwork, setArtwork] = useState<SvgArtwork | null>(null);

  // Free Motion Video Clip Studio state
  const [motionPrompt, setMotionPrompt] = useState('');
  const [motionRatio, setMotionRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [motionLoading, setMotionLoading] = useState(false);
  const [motionSpec, setMotionSpec] = useState<MotionSpec | null>(null);

  // Smart Tools state
  const [toolMode, setToolMode] = useState<'translate' | 'rewrite' | 'summarize' | 'caption'>('translate');
  const [toolInput, setToolInput] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('French');
  const [tone, setTone] = useState('Professional');
  const [toolOutput, setToolOutput] = useState('');
  const [toolLoading, setToolLoading] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(historyKey, JSON.stringify(messages.slice(-40)));
    } catch {
      // Ignore quota errors
    }
  }, [messages, historyKey]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  const handleAttachGallery = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compact = await compressImageToDataUrl(file, 900, 0.78);
    if (compact) {
      setAttachedImg(compact);
    } else {
      onToast('Could not read that photo.');
    }
  };

  const handleSendChat = async (customPrompt?: string) => {
    const promptText = (customPrompt ?? input).trim();
    if (!promptText || sending) return;

    const imgForSend = attachedImg;
    const userMsg: AiMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: promptText,
      imagePreview: imgForSend || undefined,
      ts: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAttachedImg('');
    setSending(true);

    try {
      const mimeMatch = imgForSend.match(/^data:([^;]+);base64,/);
      const res = await fetch(`${API_BASE}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptText,
          history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          imageBase64: imgForSend || undefined,
          imageMimeType: mimeMatch?.[1] || undefined,
          useSearch,
          mode: 'chat',
        }),
      });
      const data = (await res.json()) as { text?: string; sources?: AiSource[]; error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Request failed');
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'model',
          text: data.text || '',
          sources: data.sources || [],
          ts: Date.now(),
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      onToast(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'model',
          text: `Sorry, I couldn't complete that right now: ${msg}`,
          ts: Date.now(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleGenerateArt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artPrompt.trim() || artLoading) return;
    setArtLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/ai/svg`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: artPrompt.trim(),
          style: artStyle,
          aspectRatio: artRatio,
        }),
      });
      const data = (await res.json()) as {
        title?: string;
        description?: string;
        svg?: string;
        error?: string;
      };
      if (!res.ok || data.error || !data.svg) {
        throw new Error(data.error || 'Could not generate artwork.');
      }
      setArtwork({
        title: data.title || artPrompt.trim(),
        description: data.description || '',
        svg: data.svg,
        aspectRatio: artRatio,
      });
      onToast('Illustration created by chathub.ai');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Artwork generation failed.');
    } finally {
      setArtLoading(false);
    }
  };

  const handleDownloadSvg = () => {
    if (!artwork) return;
    const blob = new Blob([artwork.svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artwork.title.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'chathub_art'}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPng = () => {
    if (!artwork) return;
    const dataUrl = svgToDataUrl(artwork.svg);
    const img = new Image();
    img.onload = () => {
      const w = artwork.aspectRatio === '16:9' ? 1280 : artwork.aspectRatio === '9:16' ? 720 : 1024;
      const h = artwork.aspectRatio === '16:9' ? 720 : artwork.aspectRatio === '9:16' ? 1280 : 1024;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, w, h);
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `${artwork.title.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'chathub_art'}.png`;
      a.click();
      onToast('PNG downloaded');
    };
    img.onerror = () => onToast('Could not export PNG. Try downloading the SVG instead.');
    img.src = dataUrl;
  };

  const handleGenerateMotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!motionPrompt.trim() || motionLoading) return;
    setMotionLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/ai/motion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: motionPrompt.trim(),
          aspectRatio: motionRatio,
        }),
      });
      const data = (await res.json()) as MotionSpec & { error?: string };
      if (!res.ok || data.error || !data.scenes?.length) {
        throw new Error(data.error || 'Could not generate clip.');
      }
      setMotionSpec(data);
      onToast('Animated clip ready — press Download to save .webm');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Motion clip creation failed.');
    } finally {
      setMotionLoading(false);
    }
  };

  const handleRunTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toolInput.trim() || toolLoading) return;
    setToolLoading(true);
    setToolOutput('');
    try {
      const res = await fetch(`${API_BASE}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: toolInput.trim(),
          mode: toolMode,
          targetLanguage,
          tone,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error || 'Could not process text.');
      }
      setToolOutput(data.text || '');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Tool failed.');
    } finally {
      setToolLoading(false);
    }
  };

  const handleCopy = async (text: string, id?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (id) {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 1500);
      }
      onToast('Copied to clipboard');
    } catch {
      onToast('Copy failed.');
    }
  };

  const handleSpeak = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onToast('Speech playback is not supported on this device.');
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.slice(0, 1200));
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Header & Mode Switcher */}
      <div className="shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-4">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                chathub.ai
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Free AI assistant · Q&A, Web Search, Art & Animated Clips
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto max-w-full">
            {(
              [
                { id: 'chat', label: 'Ask AI', icon: <Sparkles className="h-3.5 w-3.5" /> },
                { id: 'art', label: 'Pictures & Art', icon: <Palette className="h-3.5 w-3.5" /> },
                { id: 'motion', label: 'Motion Video', icon: <Clapperboard className="h-3.5 w-3.5" /> },
                { id: 'tools', label: 'Smart Tools', icon: <Wand2 className="h-3.5 w-3.5" /> },
              ] as { id: AiTab; label: string; icon: React.ReactNode }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setAiTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  aiTab === t.id
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* TAB 1: Ask AI Chat */}
      {aiTab === 'chat' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
            <div className="max-w-3xl mx-auto space-y-4">
              {messages.length === 0 ? (
                <div className="py-10 text-center space-y-5">
                  <div className="mx-auto h-14 w-14 rounded-3xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <div>
                    <h3 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                      Ask chathub.ai anything
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                      Get answers with live web search, analyze photos from your camera or gallery, write captions, or translate across any language.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl mx-auto pt-2">
                    {STARTER_PROMPTS.map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => void handleSendChat(p)}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setMessages([]);
                        localStorage.removeItem(historyKey);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear chat
                    </button>
                  </div>
                  {messages.map((m) => {
                    const isUser = m.role === 'user';
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                            isUser
                              ? 'bg-blue-600 text-white rounded-br-sm'
                              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                          }`}
                        >
                          {m.imagePreview && (
                            <img
                              src={m.imagePreview}
                              alt="Attached"
                              className="mb-2 max-h-52 rounded-xl object-cover"
                            />
                          )}
                          <p className="whitespace-pre-wrap break-words">{m.text}</p>

                          {!isUser && m.sources && m.sources.length > 0 && (
                            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-1">
                              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Sources
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {m.sources.slice(0, 4).map((s) => (
                                  <a
                                    key={s.url}
                                    href={s.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:underline max-w-[220px] truncate"
                                  >
                                    <ExternalLink className="h-3 w-3 shrink-0" />
                                    <span className="truncate">{s.title || s.url}</span>
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}

                          {!isUser && (
                            <div className="mt-2 flex items-center gap-2 text-slate-400">
                              <button
                                type="button"
                                onClick={() => void handleCopy(m.text, m.id)}
                                className="inline-flex items-center gap-1 text-[11px] hover:text-blue-600"
                              >
                                {copiedId === m.id ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                {copiedId === m.id ? 'Copied' : 'Copy'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSpeak(m.text)}
                                className="inline-flex items-center gap-1 text-[11px] hover:text-blue-600"
                              >
                                <Volume2 className="h-3 w-3" />
                                Read aloud
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {sending && (
                    <div className="flex justify-start">
                      <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3 text-sm text-slate-500 flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                        chathub.ai is thinking...
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={scrollEndRef} />
            </div>
          </div>

          {/* Composer */}
          <div className="shrink-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-3 sm:px-6 py-3">
            <div className="max-w-3xl mx-auto space-y-2">
              {attachedImg && (
                <div className="flex items-center gap-2">
                  <div className="relative inline-block">
                    <img
                      src={attachedImg}
                      alt="Upload preview"
                      className="h-14 w-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => setAttachedImg('')}
                      aria-label="Remove image"
                      className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-slate-900 text-white flex items-center justify-center"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="text-xs text-slate-500">Ask a question about this photo</span>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCamera(true)}
                  title="Take photo to analyze"
                  className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Camera className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  title="Attach photo"
                  className="h-10 w-10 shrink-0 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ImageIcon className="h-4 w-4" />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleAttachGallery(e)}
                />
                <button
                  type="button"
                  onClick={() => setUseSearch((s) => !s)}
                  title="Toggle live web search"
                  className={`h-10 px-2.5 shrink-0 rounded-xl inline-flex items-center gap-1 text-xs font-semibold transition-colors ${
                    useSearch
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Web</span>
                </button>

                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendChat();
                    }
                  }}
                  placeholder="Ask chathub.ai anything..."
                  className="flex-1 min-w-0 rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[42px]"
                />
                <button
                  type="button"
                  disabled={sending || !input.trim()}
                  onClick={() => void handleSendChat()}
                  aria-label="Send to chathub.ai"
                  className="h-10 w-10 shrink-0 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Free SVG Illustrations, Logos & Posters */}
      {aiTab === 'art' && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            <form
              onSubmit={(e) => void handleGenerateArt(e)}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm"
            >
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Free Picture & Vector Art Studio
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Describe any logo, poster, illustration, or icon — chathub.ai draws crisp vector art you can download as PNG or SVG with no billing needed.
                </p>
              </div>

              <textarea
                rows={3}
                required
                value={artPrompt}
                onChange={(e) => setArtPrompt(e.target.value)}
                placeholder="e.g. A glowing blue sunrise over a modern coastal skyline with palm trees"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Art Style
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(['gradient', 'flat', 'minimal', 'poster', 'logo'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setArtStyle(s)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition-colors ${
                          artStyle === s
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                    Shape
                  </p>
                  <div className="flex gap-1.5">
                    {(['1:1', '16:9', '9:16'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setArtRatio(r)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          artRatio === r
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={artLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {artLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Palette className="h-4 w-4" />}
                {artLoading ? 'Creating Artwork...' : 'Generate Picture'}
              </button>
            </form>

            {artwork && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                      {artwork.title}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5">{artwork.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadSvg}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Download className="h-3.5 w-3.5" />
                      SVG
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadPng}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PNG
                    </button>
                  </div>
                </div>
                <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center p-2">
                  <img
                    src={svgToDataUrl(artwork.svg)}
                    alt={artwork.title}
                    className={`rounded-xl object-contain ${
                      artwork.aspectRatio === '9:16'
                        ? 'max-h-[440px]'
                        : artwork.aspectRatio === '1:1'
                          ? 'max-h-[380px]'
                          : 'w-full max-h-[400px]'
                    }`}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Free Animated Motion Video Clip Studio */}
      {aiTab === 'motion' && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            <form
              onSubmit={(e) => void handleGenerateMotion(e)}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm"
            >
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Free Animated Video Clip Studio
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Turn any idea into a multi-scene animated video with kinetic captions, colors, and motion effects — playable live and downloadable as a real <span className="font-mono">.webm</span> video with no billing required.
                </p>
              </div>

              <textarea
                rows={3}
                required
                value={motionPrompt}
                onChange={(e) => setMotionPrompt(e.target.value)}
                placeholder="e.g. A hype promo video announcing our weekend music festival in Lagos"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: '16:9', label: '16:9 Landscape' },
                      { id: '9:16', label: '9:16 Story' },
                      { id: '1:1', label: '1:1 Square' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setMotionRatio(r.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        motionRatio === r.id
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={motionLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {motionLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Clapperboard className="h-4 w-4" />
                  )}
                  {motionLoading ? 'Directing Clip...' : 'Create Animated Clip'}
                </button>
              </div>
            </form>

            {motionSpec && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm">
                <div>
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {motionSpec.title}
                  </h4>
                  <p className="text-xs text-slate-500 capitalize">
                    {motionSpec.scenes.length} scenes · {motionSpec.motionStyle} motion · {motionSpec.aspectRatio}
                  </p>
                </div>
                <MotionClipPlayer spec={motionSpec} onToast={onToast} />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Smart Writing & Translation Tools */}
      {aiTab === 'tools' && (
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto space-y-5">
            <form
              onSubmit={(e) => void handleRunTool(e)}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-sm"
            >
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'translate', label: 'Translate Worldwide', icon: <Languages className="h-3.5 w-3.5" /> },
                    { id: 'rewrite', label: 'Rewrite Tone', icon: <Wand2 className="h-3.5 w-3.5" /> },
                    { id: 'summarize', label: 'Summarize Text / Link', icon: <Globe className="h-3.5 w-3.5" /> },
                    { id: 'caption', label: 'Story Captions', icon: <Sparkles className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setToolMode(item.id);
                      setToolOutput('');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                      toolMode === item.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </div>

              {toolMode === 'translate' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Translate into
                  </label>
                  <select
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-sm"
                  >
                    {LANGUAGES.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {toolMode === 'rewrite' && (
                <div className="flex flex-wrap gap-1.5">
                  {TONES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTone(t)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        tone === t
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 ring-1 ring-blue-500'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}

              <textarea
                rows={4}
                required
                value={toolInput}
                onChange={(e) => setToolInput(e.target.value)}
                placeholder={
                  toolMode === 'translate'
                    ? 'Paste a message to translate for friends in another country...'
                    : toolMode === 'rewrite'
                      ? 'Write a rough draft message to polish...'
                      : toolMode === 'summarize'
                        ? 'Paste long text or an article URL (https://...) to summarize...'
                        : 'Describe your photo or story moment for 3 caption ideas...'
                }
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />

              <button
                type="submit"
                disabled={toolLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {toolLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {toolLoading ? 'Working...' : 'Run chathub.ai'}
              </button>
            </form>

            {toolOutput && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3 shadow-sm">
                <div className="flex items-center justify-between">
                  <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Result
                  </h4>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSpeak(toolOutput)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                      Listen
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(toolOutput)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </button>
                  </div>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                  {toolOutput}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {showCamera && (
        <CameraModal
          title="Snap Photo for chathub.ai"
          onCapture={(url) => setAttachedImg(url)}
          onClose={() => setShowCamera(false)}
        />
      )}
    </div>
  );
};
