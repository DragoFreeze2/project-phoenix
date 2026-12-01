import React, { useEffect, useRef, useState } from 'react';
import { Mic, Play, Square } from 'lucide-react';

interface RecordingClip {
  url: string;
  durationSec: number;
  mimeType: string;
}

const MIME_CANDIDATES = [
  'audio/mp4',
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
];

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Ignore browser quirks
    }
  }
  return '';
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const VoiceCompareRecorder: React.FC = () => {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [latest, setLatest] = useState<RecordingClip | null>(null);
  const [previous, setPrevious] = useState<RecordingClip | null>(null);
  const [playingSlot, setPlayingSlot] = useState<'latest' | 'previous' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const latestUrlRef = useRef<string | null>(null);
  const previousUrlRef = useRef<string | null>(null);

  useEffect(() => {
    latestUrlRef.current = latest?.url ?? null;
  }, [latest]);

  useEffect(() => {
    previousUrlRef.current = previous?.url ?? null;
  }, [previous]);

  // Clean up mic stream, audio playback, and object URLs on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
        audioRef.current = null;
      }
      const rec = mediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.stop();
        } catch {
          // Ignore stop errors on unmount
        }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (latestUrlRef.current) URL.revokeObjectURL(latestUrlRef.current);
      if (previousUrlRef.current) URL.revokeObjectURL(previousUrlRef.current);
    };
  }, []);

  // Live recording timer anchored to startedAtRef
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAtRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(id);
  }, [recording]);

  const stopPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPlayingSlot(null);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    stopPlayback();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg('Voice recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const preferredMime = pickSupportedMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const activeStream = streamRef.current;
        if (activeStream) {
          activeStream.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
        const mimeType = recorder.mimeType || preferredMime || 'audio/mp4';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));

        if (blob.size > 0) {
          const nextUrl = URL.createObjectURL(blob);
          setLatest((prevLatest) => {
            if (prevLatest) {
              setPrevious((oldPrev) => {
                if (oldPrev && oldPrev.url !== prevLatest.url) {
                  URL.revokeObjectURL(oldPrev.url);
                }
                return prevLatest;
              });
            }
            return { url: nextUrl, durationSec, mimeType };
          });
        }
        setRecording(false);
        setElapsedSec(0);
      };

      recorder.onerror = () => {
        setErrorMsg('Recording failed. Check microphone permissions.');
        setRecording(false);
        setElapsedSec(0);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
        }
      };

      mediaRecorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setRecording(true);
      recorder.start();
    } catch (err) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMsg('Microphone permission denied. Allow mic access in browser settings to record.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMsg('No microphone detected on this device.');
      } else {
        setErrorMsg('Could not access microphone.');
      }
    }
  };

  const stopRecording = () => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        setRecording(false);
      }
    } else {
      setRecording(false);
    }
  };

  const togglePlay = (slot: 'latest' | 'previous') => {
    const clip = slot === 'latest' ? latest : previous;
    if (!clip) return;

    if (playingSlot === slot) {
      stopPlayback();
      return;
    }

    stopPlayback();
    const audio = new Audio(clip.url);
    audioRef.current = audio;
    setPlayingSlot(slot);

    audio.onended = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingSlot(null);
      }
    };
    audio.onerror = () => {
      if (audioRef.current === audio) {
        audioRef.current = null;
        setPlayingSlot(null);
      }
      setErrorMsg('Could not play back this take.');
    };
    void audio.play().catch(() => {
      setPlayingSlot(null);
      setErrorMsg('Playback blocked. Tap Play again.');
    });
  };

  return (
    <div
      style={{
        marginTop: 'var(--sp-2)',
        padding: '10px 12px',
        borderRadius: 'var(--rad-control)',
        background: 'var(--bg-canvas)',
        border: '1px solid var(--line-subtle)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div className="row-between" style={{ gap: 8 }}>
        <span style={{ fontSize: 'var(--text-xs)', fontWeight: 600, color: 'var(--ink-secondary)' }}>
          Record &amp; Compare Take
        </span>
        {recording && (
          <span className="tag tag-danger mono" aria-live="polite">
            REC {formatSec(elapsedSec)}
          </span>
        )}
      </div>

      <div className="row-wrap" style={{ gap: 6 }}>
        {!recording ? (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void startRecording()}
          >
            <Mic size={14} color="var(--b-accent-text)" aria-hidden="true" />
            {latest ? 'Record New' : 'Record'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={stopRecording}
          >
            <Square size={13} aria-hidden="true" />
            Stop
          </button>
        )}

        {latest && (
          <button
            type="button"
            className={`btn btn-sm ${playingSlot === 'latest' ? 'btn-primary' : 'btn-secondary'}`}
            disabled={recording}
            onClick={() => togglePlay('latest')}
          >
            {playingSlot === 'latest' ? <Square size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            Latest ({formatSec(latest.durationSec)})
          </button>
        )}

        {previous && (
          <button
            type="button"
            className={`btn btn-sm ${playingSlot === 'previous' ? 'btn-primary' : 'btn-secondary'}`}
            disabled={recording}
            onClick={() => togglePlay('previous')}
          >
            {playingSlot === 'previous' ? <Square size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            Previous ({formatSec(previous.durationSec)})
          </button>
        )}
      </div>

      {errorMsg && (
        <div
          role="status"
          style={{
            fontSize: 'var(--text-xs)',
            color: 'var(--semantic-danger-text)',
          }}
        >
          {errorMsg}
        </div>
      )}
    </div>
  );
};
