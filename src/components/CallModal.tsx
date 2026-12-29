import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Video, VideoOff, Volume2 } from 'lucide-react';
import { formatDuration } from '../lib/constants';
import { Avatar } from './Avatar';

interface CallModalProps {
  peerName: string;
  peerColor?: string;
  type: 'voice' | 'video';
  onEnd: (durationSec: number) => void;
}

export const CallModal: React.FC<CallModalProps> = ({
  peerName,
  peerColor = '#2563EB',
  type,
  onEnd,
}) => {
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(type === 'video');
  const [speakerOn, setSpeakerOn] = useState(true);
  const [statusText, setStatusText] = useState('Connecting...');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const connectTimer = setTimeout(() => setStatusText('Connected'), 1100);
    const tick = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => {
      clearTimeout(connectTimer);
      clearInterval(tick);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const initMedia = async () => {
      if (type !== 'video' || !videoOn || !navigator.mediaDevices?.getUserMedia) return;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch {
        setVideoOn(false);
      }
    };
    void initMedia();
    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [type, videoOn]);

  const handleHangup = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    onEnd(seconds);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-gradient-to-b from-slate-900 via-blue-950 to-slate-950 text-white p-8">
      <div className="text-center pt-6">
        <p className="text-xs font-semibold text-blue-300">
          {type === 'video' ? 'Chathub Video Call' : 'Chathub Voice Call'}
        </p>
        <h2 className="mt-2 font-display text-3xl font-bold">{peerName}</h2>
        <p className="mt-1.5 text-sm font-mono tabular-nums text-blue-200">
          {statusText === 'Connected' ? formatDuration(seconds) : statusText}
        </p>
      </div>

      <div className="flex-1 flex items-center justify-center w-full max-w-2xl my-6">
        {type === 'video' && videoOn ? (
          <div className="relative w-full aspect-video rounded-3xl overflow-hidden bg-slate-900 border border-slate-700/70 shadow-2xl">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover scale-x-[-1]"
            />
            <div className="absolute bottom-4 left-4 rounded-xl bg-black/50 backdrop-blur-sm px-3 py-1.5 text-xs font-medium">
              Your camera preview
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4">
            <div className="rounded-full p-3 bg-blue-500/20 border border-blue-400/30">
              <Avatar name={peerName} color={peerColor} size="xl" />
            </div>
            <p className="text-sm text-blue-200">Encrypted audio channel</p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-4 pb-6">
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          aria-label={muted ? 'Unmute' : 'Mute'}
          className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${
            muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
        >
          {muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
        </button>

        {type === 'video' && (
          <button
            type="button"
            onClick={() => setVideoOn((v) => !v)}
            aria-label={videoOn ? 'Turn off camera' : 'Turn on camera'}
            className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${
              !videoOn ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {videoOn ? <Video className="h-6 w-6" /> : <VideoOff className="h-6 w-6" />}
          </button>
        )}

        <button
          type="button"
          onClick={() => setSpeakerOn((s) => !s)}
          aria-label="Toggle speaker"
          className={`h-14 w-14 rounded-full flex items-center justify-center transition-colors ${
            !speakerOn ? 'bg-white/10 text-slate-400' : 'bg-white/15 hover:bg-white/25 text-white'
          }`}
        >
          <Volume2 className="h-6 w-6" />
        </button>

        <button
          type="button"
          onClick={handleHangup}
          aria-label="End call"
          className="h-14 w-14 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors shadow-lg"
        >
          <PhoneOff className="h-6 w-6" />
        </button>
      </div>
    </div>
  );
};
