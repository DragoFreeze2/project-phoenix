import React, { useEffect, useRef, useState } from 'react';
import { Camera, Image as ImageIcon, RotateCw, X } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import { detectLedClockBox, type DetectedClockBox } from '../../services/offlineClockReader';
import {
  detectClockPose,
  preloadClockPoseModel,
  warpClockPerspective,
  type NormPoint,
} from '../../services/clockPoseModel';

interface PrayerClockCameraModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureFile: (file: File) => void;
  onPickFromLibrary: () => void;
}

const ARABIC_ROWS = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'];

export const PrayerClockCameraModal: React.FC<PrayerClockCameraModalProps> = ({
  open,
  onClose,
  onCaptureFile,
  onPickFromLibrary,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const hwZoomRef = useRef<{ min: number; max: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const manualZoomRef = useRef(false);
  const zoomRef = useRef(1);
  const autoZoomSettlingUntilRef = useRef(0);
  const smoothBoxRef = useRef<DetectedClockBox | null>(null);
  const poseBusyRef = useRef(false);
  const poseActiveUntilRef = useRef(0);
  const poseCornersRef = useRef<[NormPoint, NormPoint, NormPoint, NormPoint] | null>(null);
  const steadySinceRef = useRef<number | null>(null);
  const autoFiredRef = useRef(false);
  const shutterBtnRef = useRef<HTMLButtonElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(() =>
    typeof navigator !== 'undefined' &&
    (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function')
      ? 'Live camera preview is unavailable in this browser. Pick or snap a photo instead.'
      : null
  );
  const [ready, setReady] = useState(false);
  const [orientation, setOrientation] = useState<'portrait' | 'wide'>('portrait');
  const orientationRef = useRef<'portrait' | 'wide'>('portrait');
  useEffect(() => {
    orientationRef.current = orientation;
  }, [orientation]);
  const [zoom, setZoom] = useState(1);
  const [usingHwZoom, setUsingHwZoom] = useState(false);
  const [isPinching, setIsPinching] = useState(false);
  const [trackedBox, setTrackedBox] = useState<DetectedClockBox | null>(null);
  const [poseCorners, setPoseCorners] = useState<[NormPoint, NormPoint, NormPoint, NormPoint] | null>(null);
  const [autoProgress, setAutoProgress] = useState(0);
  const [capturing, setCapturing] = useState(false);

  const stopStream = () => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    hwZoomRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const applyZoom = (nextRaw: number) => {
    const clamped = Math.min(8, Math.max(1, Math.round(nextRaw * 10) / 10));
    zoomRef.current = clamped;
    setZoom(clamped);
    const track = streamRef.current?.getVideoTracks()[0];
    const hw = hwZoomRef.current;
    if (track && hw) {
      const target = Math.min(hw.max, Math.max(hw.min, clamped));
      void track
        .applyConstraints({ advanced: [{ zoom: target } as MediaTrackConstraintSet] })
        .catch(() => {});
    }
  };

  useEffect(() => {
    if (!open) {
      stopStream();
      return;
    }
    manualZoomRef.current = false;
    zoomRef.current = 1;
    autoZoomSettlingUntilRef.current = 0;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return;
    }

    let cancelled = false;

    void navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 3840 },
          height: { ideal: 2160 },
        },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          for (const t of stream.getTracks()) t.stop();
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & {
            zoom?: { min?: number; max?: number };
          };
          if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number' && caps.zoom.max > caps.zoom.min) {
            hwZoomRef.current = { min: caps.zoom.min, max: caps.zoom.max };
            setUsingHwZoom(true);
          }
        }
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          void video.play().catch(() => {});
        }
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && /denied|notallowed/i.test(err.name + err.message)
            ? 'Camera permission was blocked. Allow camera access or choose a photo below.'
            : 'Could not open rear camera. Use the photo picker below instead.';
        setCameraError(msg);
      });

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [open]);

  // Live QR-style offline detection: custom YOLOv11n-pose ONNX (with fast LED-band fallback while loading)
  useEffect(() => {
    if (!open || !ready || cameraError) return;
    preloadClockPoseModel();

    const probeW = 140;
    const probeH = 240;
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = probeW;
    probeCanvas.height = probeH;
    const probeCtx = probeCanvas.getContext('2d', { willReadFrequently: true });
    if (!probeCtx) return;

    let cancelled = false;
    let misses = 0;
    autoFiredRef.current = false;
    steadySinceRef.current = null;
    const id = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || !video.videoHeight) return;

      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const rect = video.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      // Sample the visible cover-cropped center matching the screen
      const coverScale = Math.max(rect.width / vw, rect.height / vh);
      const visW = rect.width / coverScale;
      const visH = rect.height / coverScale;
      const sx = (vw - visW) / 2;
      const sy = (vh - visH) / 2;

      // Run non-overlapping ONNX pose inference back-to-back (as fast as the device finishes)
      if (!poseBusyRef.current) {
        poseBusyRef.current = true;
        void detectClockPose(video, sx, sy, visW, visH, 0.42)
          .then((pose) => {
            if (cancelled) return;
            if (pose) {
              // Shape guard: reject square/wrong-orientation false positives (e.g. tables at w/h ≈ 1.0)
              const boxPixelRatio = (pose.w * visW) / Math.max(1, pose.h * visH);
              const isValidShape =
                orientationRef.current === 'portrait'
                  ? boxPixelRatio >= 0.32 && boxPixelRatio <= 0.85
                  : boxPixelRatio >= 1.05 && boxPixelRatio <= 2.4;
              if (!isValidShape) {
                return;
              }
              misses = 0;
              poseActiveUntilRef.current = Date.now() + 1400;
              const prev = smoothBoxRef.current;
              const alpha = prev ? 0.38 : 1;
              const next: DetectedClockBox = prev
                ? {
                    x: prev.x + (pose.x - prev.x) * alpha,
                    y: prev.y + (pose.y - prev.y) * alpha,
                    w: prev.w + (pose.w - prev.w) * alpha,
                    h: prev.h + (pose.h - prev.h) * alpha,
                    confidence: pose.confidence,
                    rowsFound: 6,
                  }
                : {
                    x: pose.x,
                    y: pose.y,
                    w: pose.w,
                    h: pose.h,
                    confidence: pose.confidence,
                    rowsFound: 6,
                  };
              const prevCorners = poseCornersRef.current;
              const nextCorners: [NormPoint, NormPoint, NormPoint, NormPoint] = prevCorners
                ? [
                    {
                      x: prevCorners[0].x + (pose.corners[0].x - prevCorners[0].x) * alpha,
                      y: prevCorners[0].y + (pose.corners[0].y - prevCorners[0].y) * alpha,
                      v: pose.corners[0].v,
                    },
                    {
                      x: prevCorners[1].x + (pose.corners[1].x - prevCorners[1].x) * alpha,
                      y: prevCorners[1].y + (pose.corners[1].y - prevCorners[1].y) * alpha,
                      v: pose.corners[1].v,
                    },
                    {
                      x: prevCorners[2].x + (pose.corners[2].x - prevCorners[2].x) * alpha,
                      y: prevCorners[2].y + (pose.corners[2].y - prevCorners[2].y) * alpha,
                      v: pose.corners[2].v,
                    },
                    {
                      x: prevCorners[3].x + (pose.corners[3].x - prevCorners[3].x) * alpha,
                      y: prevCorners[3].y + (pose.corners[3].y - prevCorners[3].y) * alpha,
                      v: pose.corners[3].v,
                    },
                  ]
                : pose.corners;
              smoothBoxRef.current = next;
              poseCornersRef.current = nextCorners;
              setTrackedBox(next);
              setPoseCorners(nextCorners);

              // Smooth pre-scan auto-zoom: bring distant clocks up to ~70% of viewport height
              // before locking auto-capture so captured digits are crisp & full-resolution.
              const nowMs = Date.now();
              let isAutoZooming = false;
              if (
                !autoFiredRef.current &&
                !manualZoomRef.current &&
                pose.confidence >= 0.48 &&
                next.h > 0.08 &&
                next.h < 0.62 &&
                zoomRef.current < 3.9
              ) {
                const desiredZoom = Math.min(
                  4,
                  Math.max(zoomRef.current, zoomRef.current * (0.72 / next.h))
                );
                if (desiredZoom - zoomRef.current >= 0.14) {
                  isAutoZooming = true;
                  const stepped = zoomRef.current + (desiredZoom - zoomRef.current) * 0.24;
                  const rounded = Math.min(4, Math.max(1, Math.round(stepped * 10) / 10));
                  if (Math.abs(rounded - zoomRef.current) >= 0.1 || rounded >= 3.9) {
                    applyZoom(rounded);
                  }
                  autoZoomSettlingUntilRef.current = nowMs + 260;
                }
              }

              // Snappy QR-style auto-capture: fire after 0.4s of steady high-confidence pose lock
              // (waiting until smooth auto-zoom has finished settling)
              const maxDrift = prevCorners
                ? Math.max(
                    ...prevCorners.map((pc, idx) =>
                      Math.hypot(nextCorners[idx].x - pc.x, nextCorners[idx].y - pc.y)
                    )
                  )
                : 0;
              const zoomSettled = !isAutoZooming && nowMs >= autoZoomSettlingUntilRef.current;
              if (
                !autoFiredRef.current &&
                zoomSettled &&
                pose.confidence >= 0.66 &&
                maxDrift <= 0.05
              ) {
                if (steadySinceRef.current === null) {
                  steadySinceRef.current = nowMs;
                }
                const elapsed = nowMs - steadySinceRef.current;
                const progress = Math.min(1, elapsed / 400);
                setAutoProgress(progress);
                if (progress >= 1) {
                  autoFiredRef.current = true;
                  steadySinceRef.current = null;
                  setAutoProgress(0);
                  shutterBtnRef.current?.click();
                }
              } else if (!autoFiredRef.current) {
                steadySinceRef.current = null;
                setAutoProgress(0);
              }
            }
          })
          .finally(() => {
            poseBusyRef.current = false;
          });
      }

      // Skip heuristic fallback while ONNX pose has a fresh lock
      if (Date.now() < poseActiveUntilRef.current) return;
      if (steadySinceRef.current !== null) {
        steadySinceRef.current = null;
        setAutoProgress(0);
      }
      if (poseCornersRef.current) {
        poseCornersRef.current = null;
        setPoseCorners(null);
      }

      probeCtx.drawImage(video, sx, sy, visW, visH, 0, 0, probeW, probeH);
      const imgData = probeCtx.getImageData(0, 0, probeW, probeH);
      const hit = detectLedClockBox(imgData);

      if (hit && hit.confidence >= 0.62) {
        misses = 0;
        const prev = smoothBoxRef.current;
        const alpha = prev ? 0.35 : 1;
        const next: DetectedClockBox = prev
          ? {
              x: prev.x + (hit.x - prev.x) * alpha,
              y: prev.y + (hit.y - prev.y) * alpha,
              w: prev.w + (hit.w - prev.w) * alpha,
              h: prev.h + (hit.h - prev.h) * alpha,
              confidence: hit.confidence,
              rowsFound: hit.rowsFound,
            }
          : hit;
        smoothBoxRef.current = next;
        setTrackedBox(next);

        // Gently auto-zoom if clock is small (< 42% of viewport height) and user hasn't manually zoomed
        if (!manualZoomRef.current && next.h < 0.42 && next.rowsFound >= 5) {
          const desired = Math.min(2.4, Math.max(1.2, 0.52 / next.h));
          setZoom((cur) => {
            const stepped = cur + (desired - cur) * 0.25;
            const rounded = Math.min(4, Math.max(1, Math.round(stepped * 10) / 10));
            const track = streamRef.current?.getVideoTracks()[0];
            const hw = hwZoomRef.current;
            if (track && hw) {
              void track
                .applyConstraints({
                  advanced: [{ zoom: Math.min(hw.max, Math.max(hw.min, rounded)) } as MediaTrackConstraintSet],
                })
                .catch(() => {});
            }
            return rounded;
          });
        }
      } else {
        misses += 1;
        if (misses >= 6 && smoothBoxRef.current) {
          smoothBoxRef.current = null;
          setTrackedBox(null);
        }
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [open, ready, cameraError]);

  if (!open) return null;

  const handleCapture = async () => {
    const video = videoRef.current;
    const frameEl = frameRef.current;
    if (!video || !frameEl || !ready || capturing) return;
    if (!video.videoWidth || !video.videoHeight) return;

    triggerHaptic('medium');
    autoFiredRef.current = true;
    steadySinceRef.current = null;
    setAutoProgress(0);
    setCapturing(true);

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const videoRect = video.getBoundingClientRect();
    const frameRect = frameEl.getBoundingClientRect();

    // Map object-fit: cover display coordinates (already includes CSS transform on getBoundingClientRect) back to native video pixels
    const scale = Math.max(videoRect.width / vw, videoRect.height / vh);
    const renderedW = vw * scale;
    const renderedH = vh * scale;
    const offsetX = (videoRect.width - renderedW) / 2;
    const offsetY = (videoRect.height - renderedH) / 2;

    const relLeft = frameRect.left - videoRect.left;
    const relTop = frameRect.top - videoRect.top;

    // Add a small 6% safety margin around the rectangle so edge digits never clip
    const padX = frameRect.width * 0.06;
    const padY = frameRect.height * 0.06;

    const activeCorners =
      Date.now() < poseActiveUntilRef.current ? poseCornersRef.current : null;

    let sx = Math.max(0, Math.round((relLeft - padX - offsetX) / scale));
    let sy = Math.max(0, Math.round((relTop - padY - offsetY) / scale));
    let sw = Math.min(vw - sx, Math.round((frameRect.width + padX * 2) / scale));
    let sh = Math.min(vh - sy, Math.round((frameRect.height + padY * 2) / scale));

    if (activeCorners) {
      // Sample full visible cover-cropped region so normalized pose corners map 1:1
      const coverScale = Math.max(videoRect.width / vw, videoRect.height / vh);
      const visW = videoRect.width / coverScale;
      const visH = videoRect.height / coverScale;
      sx = Math.max(0, Math.round((vw - visW) / 2));
      sy = Math.max(0, Math.round((vh - visH) / 2));
      sw = Math.min(vw - sx, Math.round(visW));
      sh = Math.min(vh - sy, Math.round(visH));
    }

    const maxDim = 1600;
    const outScale = Math.min(1, maxDim / Math.max(sw, sh));
    const outW = Math.max(1, Math.round(sw * outScale));
    const outH = Math.max(1, Math.round(sh * outScale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setCapturing(false);
      return;
    }

    // Anti-flicker burst: capture 7 frames at 53ms intervals (non-harmonic with 50/60Hz PWM)
    // and composite with 'lighten' (per-pixel max) so every multiplexed LED segment stays lit.
    const burstCount = 7;
    const intervalMs = 53;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
    ctx.globalCompositeOperation = 'lighten';

    for (let i = 1; i < burstCount; i += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
      if (!videoRef.current || !streamRef.current) break;
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
    }
    ctx.globalCompositeOperation = 'source-over';

    // If YOLOv11n-pose locked the 4 corners, flatten the tilted clock straight-on
    const finalCanvas = activeCorners
      ? warpClockPerspective(canvas, activeCorners, 540, 900) ?? canvas
      : canvas;

    finalCanvas.toBlob(
      (blob) => {
        setCapturing(false);
        if (!blob) return;
        const file = new File([blob], `prayer-clock-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        stopStream();
        onClose();
        onCaptureFile(file);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleFallbackLibrary = () => {
    triggerHaptic('light');
    stopStream();
    onClose();
    onPickFromLibrary();
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      manualZoomRef.current = true;
      setIsPinching(true);
      pinchStartRef.current = {
        dist: getTouchDist(e.touches[0], e.touches[1]),
        zoom,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current && pinchStartRef.current.dist > 10) {
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      applyZoom(pinchStartRef.current.zoom * (dist / pinchStartRef.current.dist));
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
      setIsPinching(false);
    }
  };

  const isPortrait = orientation === 'portrait';
  const digitalScale = usingHwZoom ? 1 : zoom;
  const isLocked = Boolean(trackedBox && trackedBox.rowsFound >= 5);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan masjid prayer clock"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: '#000',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      {/* Live Camera Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        onLoadedMetadata={() => setReady(true)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: digitalScale > 1 ? `scale(${digitalScale})` : undefined,
          transformOrigin: 'center center',
          transition: isPinching ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* Top bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: 'calc(14px + env(safe-area-inset-top, 0px)) 16px 12px',
          background: 'linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0) 100%)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            stopStream();
            onClose();
          }}
          aria-label="Close camera"
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(15,23,42,0.55)',
            backdropFilter: 'blur(12px)',
            color: '#fff',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <X size={20} aria-hidden="true" />
        </button>

        <div
          style={{
            position: 'relative',
            overflow: 'hidden',
            padding: '7px 14px',
            borderRadius: 12,
            background: isLocked ? 'rgba(22, 101, 52, 0.78)' : 'rgba(0,0,0,0.55)',
            backdropFilter: 'blur(10px)',
            border: isLocked
              ? '1px solid rgba(74, 222, 128, 0.85)'
              : '1px solid rgba(74, 222, 128, 0.28)',
            color: isLocked ? '#dcfce7' : '#f8fafc',
            fontSize: 12.5,
            fontWeight: 600,
            textAlign: 'center',
            transition: 'background 180ms ease, border-color 180ms ease',
          }}
        >
          {capturing
            ? 'Hold steady · Anti-flicker burst…'
            : isLocked
              ? poseCorners
                ? autoProgress > 0
                  ? 'Hold steady · Auto-capturing…'
                  : 'AI Pose lock · Tap shutter'
                : 'Clock detected · Tap shutter'
              : 'Align the prayer clock inside the frame'}
          {!capturing && autoProgress > 0 && (
            <div
              style={{
                position: 'absolute',
                left: 0,
                bottom: 0,
                height: 3,
                width: `${Math.round(autoProgress * 100)}%`,
                background: '#4ade80',
                transition: 'width 100ms linear',
              }}
            />
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setOrientation((prev) => (prev === 'portrait' ? 'wide' : 'portrait'));
          }}
          aria-label={isPortrait ? 'Switch to wide clock frame' : 'Switch to vertical clock frame'}
          title={isPortrait ? 'Wide clock' : 'Vertical clock'}
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(15,23,42,0.55)',
            backdropFilter: 'blur(12px)',
            color: '#4ade80',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <RotateCw size={18} aria-hidden="true" />
        </button>
      </div>

      {/* Center Guided Cutout Overlay (morphs around detected clock like a QR scanner) */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '12px 20px',
          pointerEvents: 'none',
        }}
      >
        {poseCorners &&
          poseCorners.map((pt, idx) => (
            <div
              key={idx}
              style={{
                position: 'fixed',
                left: `${(pt.x * 100).toFixed(2)}%`,
                top: `${(pt.y * 100).toFixed(2)}%`,
                width: 12,
                height: 12,
                marginLeft: -6,
                marginTop: -6,
                borderRadius: '50%',
                background: '#4ade80',
                border: '2px solid #052e16',
                boxShadow: '0 0 10px rgba(74, 222, 128, 0.9)',
                pointerEvents: 'none',
                zIndex: 5,
                transition: 'left 140ms ease-out, top 140ms ease-out',
              }}
            />
          ))}
        {cameraError ? (
          <div
            style={{
              pointerEvents: 'auto',
              maxWidth: 320,
              padding: '20px 18px',
              borderRadius: 20,
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid rgba(255,255,255,0.14)',
              color: '#e2e8f0',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{cameraError}</p>
            <button
              type="button"
              onClick={handleFallbackLibrary}
              style={{
                minHeight: 46,
                borderRadius: 14,
                border: '1px solid rgba(74, 222, 128, 0.45)',
                background: 'rgba(34, 197, 94, 0.2)',
                color: '#4ade80',
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Choose / Take Photo
            </button>
          </div>
        ) : (
          <div
            ref={frameRef}
            style={
              trackedBox
                ? {
                    position: 'fixed',
                    left: `${(trackedBox.x * 100).toFixed(2)}%`,
                    top: `${(trackedBox.y * 100).toFixed(2)}%`,
                    width: `${(trackedBox.w * 100).toFixed(2)}%`,
                    height: `${(trackedBox.h * 100).toFixed(2)}%`,
                    borderRadius: 0,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.72)',
                    border: isLocked
                      ? '2px solid #4ade80'
                      : '1.5px solid rgba(250, 204, 21, 0.75)',
                    transition:
                      'left 140ms ease-out, top 140ms ease-out, width 140ms ease-out, height 140ms ease-out, border-color 140ms ease',
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '4%',
                  }
                : {
                    position: 'relative',
                    width: isPortrait ? 'min(74vw, 305px)' : 'min(92vw, 480px)',
                    aspectRatio: isPortrait ? '0.54 / 1' : '1.45 / 1',
                    maxHeight: '61dvh',
                    borderRadius: 0,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.74)',
                    border: '1.5px solid rgba(212, 175, 55, 0.65)',
                    transition: 'width 180ms ease, aspect-ratio 180ms ease',
                    display: 'flex',
                    flexDirection: 'column',
                    padding: '4%',
                  }
            }
          >
            {/* 4 crisp sharp 90-degree corner brackets */}
            {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => {
              const isTop = corner.startsWith('t');
              const isLeft = corner.endsWith('l');
              const bracketColor = isLocked ? '#4ade80' : '#facc15';
              return (
                <span
                  key={corner}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    width: 24,
                    height: 24,
                    top: isTop ? -3 : undefined,
                    bottom: !isTop ? -3 : undefined,
                    left: isLeft ? -3 : undefined,
                    right: !isLeft ? -3 : undefined,
                    borderTop: isTop ? `3.5px solid ${bracketColor}` : undefined,
                    borderBottom: !isTop ? `3.5px solid ${bracketColor}` : undefined,
                    borderLeft: isLeft ? `3.5px solid ${bracketColor}` : undefined,
                    borderRight: !isLeft ? `3.5px solid ${bracketColor}` : undefined,
                    borderRadius: 0,
                    transition: 'border-color 180ms ease',
                  }}
                />
              );
            })}

            {/* Translucent Erbil Bang12A-style Masjid Clock Blueprint */}
            {isPortrait && (
              <div
                aria-hidden="true"
                style={{
                  flex: 1,
                  border: '1px solid rgba(212, 175, 55, 0.45)',
                  padding: '5% 5.5% 4%',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '2.2%',
                  opacity: isLocked ? 0.28 : 0.62,
                  transition: 'opacity 200ms ease',
                }}
              >
                {/* Top day dot-matrix strip */}
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <div
                    style={{
                      width: '34%',
                      height: 12,
                      border: '1px dashed rgba(248, 113, 113, 0.7)',
                      background: 'rgba(248, 113, 113, 0.08)',
                    }}
                  />
                </div>

                {/* Current time (HH:MM + ss) */}
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'flex-end', gap: 5 }}>
                  <div
                    style={{
                      width: '54%',
                      height: 22,
                      border: '1px solid rgba(248, 113, 113, 0.72)',
                      background: 'rgba(248, 113, 113, 0.07)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                      fontSize: 11,
                      letterSpacing: 1.5,
                      color: 'rgba(248, 113, 113, 0.85)',
                    }}
                  >
                    88:88
                  </div>
                  <div
                    style={{
                      width: '14%',
                      height: 13,
                      border: '1px dashed rgba(248, 113, 113, 0.6)',
                      background: 'rgba(248, 113, 113, 0.06)',
                    }}
                  />
                </div>

                {/* Green date row (YYYY MM DD) */}
                <div style={{ display: 'flex', justifyContent: 'center', gap: '4%' }}>
                  {['8888', '88', '88'].map((ph, idx) => (
                    <div
                      key={idx}
                      style={{
                        flex: idx === 0 ? 1.85 : 1,
                        height: 18,
                        border: '1px solid rgba(74, 222, 128, 0.72)',
                        background: 'rgba(74, 222, 128, 0.07)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                        fontSize: 9.5,
                        letterSpacing: 1,
                        color: 'rgba(74, 222, 128, 0.85)',
                      }}
                    >
                      {ph}
                    </div>
                  ))}
                </div>

                {/* 6 Prayer time rows (red LED box left, gold Arabic label right) */}
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-evenly',
                    gap: '2.5%',
                    padding: '2% 0',
                  }}
                >
                  {ARABIC_ROWS.map((label) => (
                    <div
                      key={label}
                      style={{
                        flex: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6%',
                      }}
                    >
                      <div
                        style={{
                          width: '56%',
                          height: '82%',
                          maxHeight: 28,
                          border: '1px solid rgba(248, 113, 113, 0.78)',
                          background: 'rgba(248, 113, 113, 0.06)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                          fontSize: 11,
                          letterSpacing: 1.8,
                          color: 'rgba(248, 113, 113, 0.82)',
                        }}
                      >
                        88:88
                      </div>
                      <span
                        style={{
                          flex: 1,
                          textAlign: 'right',
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: 'rgba(234, 198, 112, 0.92)',
                          textShadow: '0 1px 2px rgba(0,0,0,0.85)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {label}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Bottom row: Iqama (green) + label + Temp (red) */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    justifyContent: 'space-between',
                    gap: '4%',
                    paddingTop: '1%',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, width: '58%' }}>
                    <div
                      style={{
                        width: 34,
                        height: 20,
                        border: '1px solid rgba(74, 222, 128, 0.72)',
                        background: 'rgba(74, 222, 128, 0.07)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                        fontSize: 10,
                        color: 'rgba(74, 222, 128, 0.82)',
                      }}
                    >
                      88
                    </div>
                    <span
                      style={{
                        fontSize: 10.5,
                        fontWeight: 700,
                        color: 'rgba(234, 198, 112, 0.88)',
                      }}
                    >
                      الإقامة
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                    <span style={{ fontSize: 8, color: 'rgba(234, 198, 112, 0.8)' }}>الحرارة</span>
                    <div
                      style={{
                        width: 34,
                        height: 20,
                        border: '1px solid rgba(248, 113, 113, 0.68)',
                        background: 'rgba(248, 113, 113, 0.06)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontFamily: 'ui-monospace, SFMono-Regular, monospace',
                        fontSize: 10,
                        color: 'rgba(248, 113, 113, 0.8)',
                      }}
                    >
                      88
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Zoom Controls (tap presets + pinch-to-zoom supported anywhere) */}
      {!cameraError && (
        <div
          style={{
            position: 'relative',
            zIndex: 3,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            paddingBottom: 4,
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px',
              borderRadius: 14,
              background: 'rgba(0, 0, 0, 0.58)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
            }}
          >
            {[1, 2, 4, 8].map((preset) => {
              const active = Math.abs(zoom - preset) < 0.35;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    manualZoomRef.current = true;
                    applyZoom(preset);
                  }}
                  aria-label={`Zoom ${preset}x`}
                  aria-pressed={active}
                  style={{
                    minWidth: 40,
                    minHeight: 36,
                    borderRadius: 10,
                    border: 'none',
                    background: active ? 'rgba(74, 222, 128, 0.28)' : 'transparent',
                    color: active ? '#4ade80' : '#e2e8f0',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {active && Math.abs(zoom - preset) >= 0.05 ? `${zoom.toFixed(1)}×` : `${preset}×`}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Shutter Bar */}
      <div
        style={{
          position: 'relative',
          zIndex: 3,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
          padding: '16px 24px calc(22px + env(safe-area-inset-bottom, 0px))',
          background: 'linear-gradient(0deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0) 100%)',
        }}
      >
        <button
          type="button"
          onClick={handleFallbackLibrary}
          aria-label="Choose photo from library"
          style={{
            minWidth: 52,
            minHeight: 52,
            padding: '0 12px',
            borderRadius: 16,
            border: '1px solid rgba(255,255,255,0.22)',
            background: 'rgba(15,23,42,0.6)',
            backdropFilter: 'blur(12px)',
            color: '#f8fafc',
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            fontSize: 10.5,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          <ImageIcon size={18} aria-hidden="true" />
          <span>Photos</span>
        </button>

        <button
          ref={shutterBtnRef}
          type="button"
          onClick={() => void handleCapture()}
          disabled={!ready || capturing || Boolean(cameraError)}
          aria-label="Capture prayer clock"
          style={{
            width: 74,
            height: 74,
            borderRadius: '50%',
            border: '4px solid #fff',
            background: ready && !cameraError ? 'rgba(74, 222, 128, 0.92)' : 'rgba(255,255,255,0.25)',
            boxShadow: ready ? '0 0 24px rgba(74, 222, 128, 0.45)' : 'none',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#052e16',
            cursor: ready && !capturing && !cameraError ? 'pointer' : 'not-allowed',
            transition: 'transform 120ms ease',
            transform: capturing ? 'scale(0.92)' : 'scale(1)',
          }}
        >
          <Camera size={28} aria-hidden="true" />
        </button>

        <div
          style={{
            minWidth: 52,
            textAlign: 'center',
            color: 'rgba(226, 232, 240, 0.78)',
            fontSize: 11,
            fontWeight: 600,
          }}
        >
          {isPortrait ? 'Vertical' : 'Wide'}
        </div>
      </div>
    </div>
  );
};
