import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Camera,
  Check,
  CloudUpload,
  Download,
  Fingerprint,
  Image as ImageIcon,
  Laptop,
  Lock,
  LogOut,
  Mail,
  Moon,
  Palette,
  ScanFace,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  BiometricEnvironment,
  disableBiometric,
  getBiometricEnvironment,
  getLockTimeoutMs,
  isBiometricAutoLockEnabled,
  isBiometricEnabled,
  registerBiometricCredential,
  setBiometricAutoLock,
  setLockTimeoutMs,
  verifyBiometricCredential,
} from '../lib/biometricAuth';
import { disableFaceUnlock, isFaceUnlockEnabled } from '../lib/faceUnlock';
import { ChatAppearancePrefs } from '../lib/chatThemes';
import {
  Country,
  detectUserCountry,
  formatInternationalPhone,
  getCountryFromPhone,
  saveUserCountryIso,
  splitPhoneAndCountry,
} from '../lib/countries';
import { AVATAR_COLORS, formatTimeAgo, isAdminPhoneNumber } from '../lib/constants';
import {
  createBackupSnapshot,
  markNotificationRead,
  updateUserAccountSettings,
} from '../lib/firestoreService';
import { compressImageToDataUrl } from '../lib/mediaStore';
import {
  BackupSnapshot,
  Chat,
  Contact,
  NotificationItem,
  Story,
  UserAccount,
} from '../types';
import { Avatar } from './Avatar';
import { CameraModal } from './CameraModal';
import { CountryPhoneInput } from './CountryPhoneInput';
import { FaceUnlockModal } from './FaceUnlockModal';
import { LaptopGuideModal } from './LaptopGuideModal';
import { ThemePickerContent } from './ThemePickerModal';

interface SettingsViewProps {
  account: UserAccount;
  chats: Chat[];
  contacts: Contact[];
  stories: Story[];
  backups: BackupSnapshot[];
  notifications: NotificationItem[];
  darkMode: boolean;
  appearancePrefs: ChatAppearancePrefs;
  onChangeAppearancePrefs: (next: ChatAppearancePrefs) => void;
  onToggleDark: () => void;
  onOpenLinkModal: () => void;
  onLockNow: () => void;
  onAccountUpdated: (partial: Partial<UserAccount>) => void;
  onSignOut: () => void;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  account,
  chats,
  contacts,
  stories,
  backups,
  notifications,
  darkMode,
  appearancePrefs,
  onChangeAppearancePrefs,
  onToggleDark,
  onOpenLinkModal,
  onLockNow,
  onAccountUpdated,
  onSignOut,
  onToast,
}) => {
  const initialPhoneParts = splitPhoneAndCountry(account.phone || '', detectUserCountry());
  const [displayName, setDisplayName] = useState(account.displayName);
  const [about, setAbout] = useState(account.about || '');
  const [country, setCountry] = useState<Country>(initialPhoneParts.country);
  const [phone, setPhone] = useState(initialPhoneParts.national);
  const [avatarColor, setAvatarColor] = useState(account.avatarColor || '#2563EB');
  const [avatarUrl, setAvatarUrl] = useState(account.avatarUrl || '');
  const [showCamera, setShowCamera] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [includeMedia, setIncludeMedia] = useState(true);
  const [pinDraft, setPinDraft] = useState(account.chatLockPin || '');
  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [showLaptopGuide, setShowLaptopGuide] = useState(false);

  const [browserNotifStatus, setBrowserNotifStatus] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  // Fingerprint & Face Unlock security state
  const [bioEnv, setBioEnv] = useState<BiometricEnvironment | null>(null);
  const [bioEnabled, setBioEnabled] = useState<boolean>(() => isBiometricEnabled(account.uid));
  const [faceEnabled, setFaceEnabled] = useState<boolean>(() => isFaceUnlockEnabled(account.uid));
  const [faceModalMode, setFaceModalMode] = useState<'enroll' | 'verify' | null>(null);
  const [bioAutoLock, setBioAutoLock] = useState<boolean>(() =>
    isBiometricAutoLockEnabled(account.uid),
  );
  const [lockTimeoutMs, setLockTimeoutState] = useState<number>(() =>
    getLockTimeoutMs(account.uid),
  );
  const [bioBusy, setBioBusy] = useState(false);

  useEffect(() => {
    void getBiometricEnvironment().then(setBioEnv);
  }, []);

  const handleToggleBiometric = async () => {
    setBioBusy(true);
    if (bioEnabled) {
      disableBiometric(account.uid);
      setBioEnabled(false);
      setBioBusy(false);
      onToast('Fingerprint lock disabled');
      return;
    }
    const res = await registerBiometricCredential({
      uid: account.uid,
      displayName: account.displayName,
      email: account.email,
    });
    setBioBusy(false);
    if (res.ok) {
      setBioEnabled(true);
      onToast('Fingerprint security lock enabled');
    } else {
      onToast(res.error || 'Could not enable fingerprint lock.');
    }
  };

  const handleTestBiometric = async () => {
    setBioBusy(true);
    const res = await verifyBiometricCredential(account.uid);
    setBioBusy(false);
    if (res.ok) {
      onToast('Fingerprint verified successfully');
    } else {
      onToast(res.error || 'Fingerprint verification failed.');
    }
  };

  const applyNewAvatar = async (dataUrl: string) => {
    setUploadingPhoto(true);
    try {
      await updateUserAccountSettings(account.uid, { avatarUrl: dataUrl });
      setAvatarUrl(dataUrl);
      onAccountUpdated({ avatarUrl: dataUrl });
      onToast(dataUrl ? 'Profile picture updated' : 'Profile picture removed');
    } catch {
      onToast('Could not save profile picture. Try a smaller photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleGalleryPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    const compact = await compressImageToDataUrl(file, 480, 0.72);
    if (!compact) {
      setUploadingPhoto(false);
      onToast('Could not process that image. Please pick another photo.');
      return;
    }
    await applyNewAvatar(compact);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const nextName = displayName.trim() || account.displayName;
    const nextAbout = about.trim();
    const nextPhone = phone.trim() ? formatInternationalPhone(phone, country) : '';
    const nextAdminFlag = isAdminPhoneNumber(nextPhone);
    saveUserCountryIso(country.iso);
    try {
      await updateUserAccountSettings(account.uid, {
        displayName: nextName,
        about: nextAbout,
        phone: nextPhone,
        avatarColor,
        avatarUrl,
        isAdminPhone: nextAdminFlag,
      });
      onAccountUpdated({
        displayName: nextName,
        about: nextAbout,
        phone: nextPhone,
        avatarColor,
        avatarUrl,
        isAdminPhone: nextAdminFlag,
      });
      onToast('Profile saved');
    } catch {
      onToast('Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleEnableNotifications = async () => {
    if (typeof Notification === 'undefined') {
      onToast('Browser notifications are unavailable here.');
      return;
    }
    const perm = await Notification.requestPermission();
    setBrowserNotifStatus(perm);
    await updateUserAccountSettings(account.uid, { notificationsEnabled: perm === 'granted' });
    if (perm === 'granted') {
      onToast('Notifications enabled for Chathub updates');
      try {
        new Notification('Chathub Notifications Active', {
          body: 'You will receive alerts for new messages, calls, and updates.',
          icon: '/pwa-192x192.png',
        });
      } catch {
        // Ignore preview notification restriction
      }
    } else {
      onToast('Notifications permission was not granted.');
    }
  };

  const handleRunBackup = async () => {
    setBackingUp(true);
    try {
      await createBackupSnapshot({
        ownerId: account.uid,
        label: `Cloud Backup · ${new Date().toLocaleDateString()}`,
        chatsCount: chats.length,
        messagesCount: Math.max(chats.length * 4, 1),
        contactsCount: contacts.length,
        storiesCount: stories.length,
        includeMedia,
      });
      onToast('Cloud backup saved to Chathub');
    } catch {
      onToast('Could not create backup.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleExportLocalBackup = () => {
    const payload = {
      app: 'Chathub',
      exportedAt: new Date().toISOString(),
      account: {
        displayName: account.displayName,
        phone: account.phone,
        about: account.about,
      },
      chats: chats.map((c) => ({ title: c.title, type: c.type, lastMessage: c.lastMessage })),
      contacts: contacts.map((c) => ({ name: c.name, phone: c.phone, onChathub: c.onChathub })),
      storiesCount: stories.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chathub_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Downloaded local JSON backup');
  };

  const handleSavePin = async () => {
    const clean = pinDraft.replace(/\D/g, '').slice(0, 6);
    await updateUserAccountSettings(account.uid, { chatLockPin: clean });
    setPinDraft(clean);
    onToast(clean ? 'Chat lock PIN updated' : 'Chat lock PIN removed');
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              Settings
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Account, profile photo, linked devices, notifications, backups, and privacy.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors min-h-[40px]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Profile Form */}
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Avatar
              name={displayName || account.displayName}
              color={avatarColor}
              src={avatarUrl || undefined}
              size="xl"
            />
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white truncate">
                {account.displayName}
              </h3>
              <p className="text-xs text-slate-500 inline-flex items-center gap-1.5 mt-0.5">
                <Mail className="h-3.5 w-3.5" />
                {account.email || 'Gmail linked'}
              </p>
              {account.phone && (
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  {getCountryFromPhone(account.phone)?.flag || '🌍'}{' '}
                  {getCountryFromPhone(account.phone)?.name ? `${getCountryFromPhone(account.phone)?.name} · ` : ''}
                  {account.phone}
                </p>
              )}
              {(account.role === 'admin' || account.isAdminPhone) && (
                <p className="mt-1 text-xs font-semibold text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Chathub Admin Account
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => setShowCamera(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 min-h-[38px]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Take Photo
                </button>
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => galleryInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 min-h-[38px]"
                >
                  <ImageIcon className="h-3.5 w-3.5 text-blue-600" />
                  {uploadingPhoto ? 'Updating...' : 'Choose from Gallery'}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => void applyNewAvatar('')}
                    className="inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 min-h-[38px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleGalleryPick(e)}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {AVATAR_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setAvatarColor(color)}
                className={`h-8 w-8 rounded-full flex items-center justify-center transition-transform ${
                  avatarColor === color ? 'scale-110 ring-2 ring-blue-600 ring-offset-2' : ''
                }`}
                style={{ backgroundColor: color }}
              >
                {avatarColor === color && <Check className="h-4 w-4 text-white" />}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <CountryPhoneInput
                label="Country & Phone Number"
                country={country}
                onCountryChange={(next) => {
                  setCountry(next);
                  saveUserCountryIso(next.iso);
                }}
                value={phone}
                onChange={setPhone}
                placeholder="Phone number"
                showPreview
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              About
            </label>
            <input
              type="text"
              maxLength={200}
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Write a short status bio..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        {/* Linked Devices & Notifications */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <Laptop className="h-5 w-5 text-blue-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Linked Devices
                </h3>
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Scan the QR code displayed on Chathub for Laptop to connect your phone account securely.
              </p>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={onOpenLinkModal}
                className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Link a Laptop Device
              </button>
              <button
                type="button"
                onClick={() => setShowLaptopGuide(true)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                How to Connect a Laptop (Guide)
              </button>
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <Bell className="h-5 w-5 text-blue-600" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Notifications
                </h3>
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
                Status:{' '}
                <strong className="capitalize text-slate-900 dark:text-white">
                  {browserNotifStatus}
                </strong>{' '}
                · Alerts for messages, calls, and important updates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleEnableNotifications()}
              className="w-full rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 py-2.5 text-sm font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
            >
              {browserNotifStatus === 'granted' ? 'Send Test Notification' : 'Allow Notifications'}
            </button>
          </div>
        </div>

        {/* Backups */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CloudUpload className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Cloud Chat Backups
                </h3>
                <p className="text-xs text-slate-500">
                  Last backup: {account.lastBackupLabel || 'Not backed up yet'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportLocalBackup}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                disabled={backingUp}
                onClick={() => void handleRunBackup()}
                className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {backingUp ? 'Backing up...' : 'Back Up Now'}
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={includeMedia}
              onChange={(e) => setIncludeMedia(e.target.checked)}
            />
            Include photos and media references in backup snapshot
          </label>

          {backups.length > 0 && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              {backups.slice(0, 5).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 py-1.5"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200">{b.label}</span>
                  <span className="tabular-nums">
                    {b.chatsCount} chats · {b.contactsCount} contacts · {b.sizeLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Privacy, Lock PIN & Appearance */}
        <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {darkMode ? (
                <Moon className="h-5 w-5 text-blue-400" />
              ) : (
                <Sun className="h-5 w-5 text-blue-600" />
              )}
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Appearance
                </h3>
                <p className="text-xs text-slate-500">
                  {darkMode ? 'Dark theme active' : 'Light theme active'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleDark}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Switch to {darkMode ? 'Light' : 'Dark'}
            </button>
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <Palette className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Message Themes & Appearance
                </h3>
                <p className="text-xs text-slate-500">
                  Pick from 12 chat themes, bubble shapes, and text sizes
                </p>
              </div>
            </div>
            <ThemePickerContent
              prefs={appearancePrefs}
              darkMode={darkMode}
              onChange={onChangeAppearancePrefs}
            />
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Lock className="h-5 w-5 text-blue-600" />
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Chat Lock PIN
                </h3>
                <p className="text-xs text-slate-500">Optional 4–6 digit privacy PIN</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                maxLength={6}
                value={pinDraft}
                onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                placeholder="4-6 digits"
                className="w-28 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-mono text-center"
              />
              <button
                type="button"
                onClick={() => void handleSavePin()}
                className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save PIN
              </button>
            </div>
          </div>

          {/* Face Unlock Security */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <ScanFace className="h-5 w-5 text-blue-600" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Face Unlock Security
                  </h3>
                  <p className="text-xs text-slate-500">
                    {faceEnabled
                      ? 'Active on this device — works offline & privately'
                      : 'Scan your face with the front camera to unlock Chathub (no photos uploaded)'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {faceEnabled && (
                  <>
                    <button
                      type="button"
                      onClick={() => setFaceModalMode('verify')}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Verify Face
                    </button>
                    <button
                      type="button"
                      onClick={() => setFaceModalMode('enroll')}
                      className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                    >
                      Re-scan
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (faceEnabled) {
                      disableFaceUnlock(account.uid);
                      setFaceEnabled(false);
                      onToast('Face Unlock disabled');
                    } else {
                      setFaceModalMode('enroll');
                    }
                  }}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                    faceEnabled
                      ? 'border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {faceEnabled ? 'Disable Face' : 'Set Up Face Unlock'}
                </button>
              </div>
            </div>
          </div>

          {/* Fingerprint Security Authenticator */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Fingerprint className="h-5 w-5 text-blue-600" />
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                    Fingerprint Security Authenticator
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md">
                    {bioEnabled
                      ? 'Active on this device'
                      : bioEnv?.reason
                        ? bioEnv.reason
                        : 'Unlock Chathub with your device Fingerprint, Touch ID, or Passkey'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {bioEnabled && (
                  <button
                    type="button"
                    disabled={bioBusy}
                    onClick={() => void handleTestBiometric()}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Verify Now
                  </button>
                )}
                <button
                  type="button"
                  disabled={bioBusy}
                  onClick={() => void handleToggleBiometric()}
                  className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                    bioEnabled
                      ? 'border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {bioBusy
                    ? 'Scanning...'
                    : bioEnabled
                      ? 'Disable'
                      : 'Enable Fingerprint'}
                </button>
              </div>
            </div>

            {(bioEnabled || faceEnabled || Boolean(account.chatLockPin)) && (
              <div className="pt-2 space-y-2.5 pl-0 sm:pl-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bioAutoLock}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setBioAutoLock(next);
                        setBiometricAutoLock(account.uid, next);
                      }}
                    />
                    Automatically lock Chathub when returning from background
                  </label>
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-3.5 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100"
                  >
                    Lock Chathub Now
                  </button>
                </div>

                {bioAutoLock && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">Auto-lock delay:</span>
                    {[
                      { label: 'Immediately', ms: 0 },
                      { label: 'After 1 min', ms: 60_000 },
                      { label: 'After 5 min', ms: 300_000 },
                    ].map((opt) => (
                      <button
                        key={opt.ms}
                        type="button"
                        onClick={() => {
                          setLockTimeoutState(opt.ms);
                          setLockTimeoutMs(account.uid, opt.ms);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          lockTimeoutMs === opt.ms
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Notifications Inbox */}
        {notifications.length > 0 && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-3">
              Recent Updates & Alerts
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {notifications.slice(0, 8).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (!n.read) void markNotificationRead(n.id);
                  }}
                  className="w-full py-3 text-left flex items-start justify-between gap-3"
                >
                  <div>
                    <p
                      className={`text-sm ${
                        n.read
                          ? 'font-medium text-slate-700 dark:text-slate-300'
                          : 'font-bold text-slate-900 dark:text-white'
                      }`}
                    >
                      {n.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{n.body}</p>
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                    {formatTimeAgo(n.createdAt?.toDate?.())}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <footer className="pb-6 text-center text-xs text-slate-500">
          Chathub · developed by Emmanuel tech
        </footer>
      </div>

      {showCamera && (
        <CameraModal
          title="Take Profile Picture"
          initialAspect="1:1"
          onCapture={(url) => void applyNewAvatar(url)}
          onClose={() => setShowCamera(false)}
        />
      )}

      {faceModalMode && (
        <FaceUnlockModal
          uid={account.uid}
          mode={faceModalMode}
          onSuccess={() => {
            const wasEnroll = faceModalMode === 'enroll';
            setFaceModalMode(null);
            if (wasEnroll) {
              setFaceEnabled(true);
              onToast('Face Unlock security enabled');
            } else {
              onToast('Face verified successfully');
            }
          }}
          onClose={() => setFaceModalMode(null)}
        />
      )}

      {showLaptopGuide && (
        <LaptopGuideModal
          onClose={() => setShowLaptopGuide(false)}
          onStartLink={onOpenLinkModal}
          actionLabel="Link a Laptop Now"
        />
      )}
    </div>
  );
};
