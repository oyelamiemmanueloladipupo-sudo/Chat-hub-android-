import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
} from 'firebase/firestore';
import {
  Bookmark,
  Camera,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Repeat2,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatTimeAgo, STORY_BACKGROUNDS } from '../lib/constants';
import {
  addStoryComment,
  bumpStoryCounter,
  createStoryPost,
  deleteStoryPost,
} from '../lib/firestoreService';
import { Story, StoryComment, UserAccount } from '../types';
import { Avatar } from './Avatar';
import { CameraModal } from './CameraModal';
import { PhotoEditorModal } from './PhotoEditorModal';

interface StoriesViewProps {
  account: UserAccount;
  stories: Story[];
  onToast: (msg: string) => void;
}

export const StoriesView: React.FC<StoriesViewProps> = ({ account, stories, onToast }) => {
  const [filter, setFilter] = useState<'all' | 'saved'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [caption, setCaption] = useState('');
  const [mediaUrl, setMediaUrl] = useState<string>('');
  const [bgStyle, setBgStyle] = useState<string>('royal');
  const [posting, setPosting] = useState(false);
  const [editPhotoSrc, setEditPhotoSrc] = useState<string | null>(null);

  const [likedIds, setLikedIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('chathub_liked_stories') || '[]') as string[];
    } catch {
      return [];
    }
  });
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('chathub_saved_stories') || '[]') as string[];
    } catch {
      return [];
    }
  });

  const [commentStory, setCommentStory] = useState<Story | null>(null);
  const [comments, setComments] = useState<StoryComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    localStorage.setItem('chathub_liked_stories', JSON.stringify(likedIds));
  }, [likedIds]);

  useEffect(() => {
    localStorage.setItem('chathub_saved_stories', JSON.stringify(savedIds));
  }, [savedIds]);

  useEffect(() => {
    if (!commentStory) {
      setComments([]);
      return;
    }
    const q = query(
      collection(db, 'stories', commentStory.id, 'comments'),
      orderBy('createdAt', 'asc'),
      limit(100),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StoryComment, 'id'>),
          })),
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `stories/${commentStory.id}/comments`),
    );
    return unsub;
  }, [commentStory]);

  const visibleStories = useMemo(() => {
    if (filter === 'saved') return stories.filter((s) => savedIds.includes(s.id));
    return stories;
  }, [stories, filter, savedIds]);

  const handlePickPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result || '');
      if (src) {
        setEditPhotoSrc(src);
      } else {
        onToast('Could not process that image. Please choose a smaller photo.');
      }
    };
    reader.onerror = () => onToast('Could not read that photo.');
    reader.readAsDataURL(file);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caption.trim() && !mediaUrl) {
      onToast('Add a caption or attach a photo to share your story.');
      return;
    }
    setPosting(true);
    try {
      await createStoryPost({
        authorId: account.uid,
        authorName: account.displayName,
        authorColor: account.avatarColor || '#2563EB',
        mediaType: mediaUrl ? 'image' : 'text',
        mediaUrl: mediaUrl || undefined,
        bgStyle,
        caption: caption.trim(),
      });
      setCaption('');
      setMediaUrl('');
      setShowCreate(false);
      onToast('Story published to Chathub');
    } catch {
      onToast('Could not publish story.');
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async (story: Story) => {
    const already = likedIds.includes(story.id);
    setLikedIds((prev) =>
      already ? prev.filter((id) => id !== story.id) : [...prev, story.id],
    );
    if (!already || story.likesCount > 0) {
      await bumpStoryCounter(story.id, 'likesCount', already ? -1 : 1);
    }
  };

  const handleSave = async (story: Story) => {
    const already = savedIds.includes(story.id);
    setSavedIds((prev) =>
      already ? prev.filter((id) => id !== story.id) : [...prev, story.id],
    );
    if (!already || story.savesCount > 0) {
      await bumpStoryCounter(story.id, 'savesCount', already ? -1 : 1);
    }
    onToast(already ? 'Removed from saved' : 'Saved story');
  };

  const handleReshare = async (story: Story) => {
    try {
      await createStoryPost({
        authorId: account.uid,
        authorName: account.displayName,
        authorColor: account.avatarColor || '#2563EB',
        mediaType: story.mediaType,
        mediaUrl: story.mediaUrl,
        bgStyle: story.bgStyle,
        caption: story.caption,
        resharedFromAuthor: story.authorName,
      });
      await bumpStoryCounter(story.id, 'resharesCount', 1);
      onToast('Reshared to your stories');
    } catch {
      onToast('Could not reshare story.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentStory || !commentText.trim()) return;
    const txt = commentText.trim();
    setCommentText('');
    await addStoryComment({
      storyId: commentStory.id,
      authorId: account.uid,
      authorName: account.displayName,
      text: txt,
    });
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Stories
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Share moments, comment, reshare, or save posts from friends.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filter === 'all'
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Feed
              </button>
              <button
                type="button"
                onClick={() => setFilter('saved')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  filter === 'saved'
                    ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Saved ({savedIds.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors min-h-[42px]"
            >
              <Plus className="h-4 w-4" />
              Post Story
            </button>
          </div>
        </div>

        {/* Horizontal Story Strip */}
        <div className="mt-6 flex items-center gap-3 overflow-x-auto pb-2">
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex flex-col items-center gap-1.5 shrink-0 w-18 group"
          >
            <div className="relative h-14 w-14 rounded-full bg-blue-50 dark:bg-blue-950/60 border-2 border-dashed border-blue-400 flex items-center justify-center text-blue-600 group-hover:bg-blue-100 transition-colors">
              <Plus className="h-6 w-6" />
            </div>
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[70px]">
              Your Story
            </span>
          </button>

          {stories.slice(0, 12).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setCommentStory(s)}
              className="flex flex-col items-center gap-1.5 shrink-0 w-18"
            >
              <Avatar name={s.authorName} color={s.authorColor || '#2563EB'} size="lg" ring />
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate max-w-[70px]">
                {s.authorName.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>

        {/* Story Cards Grid */}
        {visibleStories.length === 0 ? (
          <div className="mt-10 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-12 text-center">
            <p className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {filter === 'saved' ? 'No saved stories yet' : 'No stories posted yet'}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              {filter === 'saved'
                ? 'Bookmark any story to revisit it here anytime.'
                : 'Share your first photo or text update with Chathub.'}
            </p>
            {filter === 'all' && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Create Story
              </button>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleStories.map((story) => {
              const liked = likedIds.includes(story.id);
              const saved = savedIds.includes(story.id);
              const bg =
                STORY_BACKGROUNDS.find((b) => b.id === story.bgStyle)?.css ||
                STORY_BACKGROUNDS[0].css;

              return (
                <article
                  key={story.id}
                  className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={story.authorName}
                        color={story.authorColor || '#2563EB'}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {story.authorName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {formatTimeAgo(story.createdAt?.toDate?.())}
                          {story.resharedFromAuthor
                            ? ` · Reshared from ${story.resharedFromAuthor}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    {story.authorId === account.uid && (
                      <button
                        type="button"
                        onClick={() => {
                          void deleteStoryPost(story.id);
                          onToast('Story deleted');
                        }}
                        aria-label="Delete story"
                        className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  {story.mediaUrl ? (
                    <div className="relative aspect-[4/5] w-full bg-slate-900 overflow-hidden">
                      <img
                        src={story.mediaUrl}
                        alt={story.caption || 'Story'}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      {story.caption && (
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-4 pt-10">
                          <p className="text-sm font-medium text-white leading-snug">
                            {story.caption}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      className="aspect-[4/5] w-full p-6 flex items-center justify-center text-center"
                      style={{ background: bg }}
                    >
                      <p className="font-display text-xl font-bold text-white leading-snug">
                        {story.caption}
                      </p>
                    </div>
                  )}

                  <div className="px-3 py-2.5 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleLike(story)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                          liked
                            ? 'text-rose-600 bg-rose-50 dark:bg-rose-950/40'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} />
                        <span className="tabular-nums">{story.likesCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCommentStory(story)}
                        className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <MessageCircle className="h-4 w-4" />
                        <span className="tabular-nums">{story.commentsCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleReshare(story)}
                        title="Reshare to your stories"
                        className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-600"
                      >
                        <Repeat2 className="h-4 w-4" />
                        <span className="tabular-nums">{story.resharesCount}</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleSave(story)}
                      title="Save story"
                      className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                        saved
                          ? 'text-blue-600 bg-blue-50 dark:bg-blue-950/50'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Story Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4">
          <form
            onSubmit={(e) => void handlePublish(e)}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Share a Story
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {mediaUrl ? (
              <div className="relative rounded-2xl overflow-hidden max-h-56 bg-black">
                <img src={mediaUrl} alt="Story preview" className="w-full h-56 object-cover" />
                <button
                  type="button"
                  onClick={() => setEditPhotoSrc(mediaUrl)}
                  className="absolute bottom-2 left-2 px-3 py-1.5 rounded-full bg-black/75 text-white text-xs font-semibold hover:bg-black/90"
                >
                  Edit Photo
                </button>
                <button
                  type="button"
                  onClick={() => setMediaUrl('')}
                  className="absolute top-2 right-2 h-8 w-8 rounded-full bg-black/70 text-white flex items-center justify-center"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCamera(true)}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Camera className="h-4 w-4 text-blue-600" />
                  Take Photo
                </button>
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <ImageIcon className="h-4 w-4 text-blue-600" />
                  Upload Photo
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handlePickPhoto(e)}
                />
              </div>
            )}

            {!mediaUrl && (
              <div className="flex items-center gap-2">
                {STORY_BACKGROUNDS.map((bg) => (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => setBgStyle(bg.id)}
                    title={bg.label}
                    className={`h-8 flex-1 rounded-lg transition-transform ${
                      bgStyle === bg.id ? 'ring-2 ring-blue-600 ring-offset-2 scale-105' : ''
                    }`}
                    style={{ background: bg.css }}
                  />
                ))}
              </div>
            )}

            <textarea
              rows={3}
              maxLength={500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write a caption or share an update..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />

            <button
              type="submit"
              disabled={posting}
              className="w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 min-h-[46px]"
            >
              {posting ? 'Publishing...' : 'Publish Story'}
            </button>
          </form>
        </div>
      )}

      {/* Comments Sheet */}
      {commentStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xl flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  {commentStory.authorName}&apos;s Story
                </h3>
                <p className="text-xs text-slate-500 truncate max-w-[260px]">
                  {commentStory.caption}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCommentStory(null)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {comments.length === 0 ? (
                <p className="text-center text-sm text-slate-500 py-8">
                  No comments yet. Be the first to reply!
                </p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className="flex items-start gap-2.5">
                    <Avatar name={c.authorName} size="xs" />
                    <div className="flex-1 rounded-2xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {c.authorName}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">{c.text}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => void handleAddComment(e)}
              className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={400}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="h-10 w-10 rounded-xl bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {showCamera && (
        <CameraModal
          title="Capture Story Photo"
          initialAspect="9:16"
          showCaption
          submitLabel="Use for Story"
          onCapture={(url, _name, meta) => {
            setMediaUrl(url);
            if (meta?.caption) setCaption(meta.caption);
          }}
          onClose={() => setShowCamera(false)}
        />
      )}

      {editPhotoSrc && (
        <PhotoEditorModal
          imageSrc={editPhotoSrc}
          title="Edit Story Photo"
          initialAspect="9:16"
          initialCaption={caption}
          showCaption
          submitLabel="Use for Story"
          onSave={(res) => {
            setMediaUrl(res.dataUrl);
            if (res.caption !== undefined) setCaption(res.caption);
            setEditPhotoSrc(null);
          }}
          onCancel={() => setEditPhotoSrc(null)}
        />
      )}
    </div>
  );
};
