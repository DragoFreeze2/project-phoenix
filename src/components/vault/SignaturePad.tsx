import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button as GlassButton } from 'glisse';
import { Trash2, Undo2 } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';

interface NormPoint {
  x: number;
  y: number;
}

type Stroke = NormPoint[];

export interface SignaturePadProps {
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number
): void {
  if (stroke.length === 0) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.lineWidth = 2.6;

  if (stroke.length === 1) {
    const p = stroke[0];
    ctx.beginPath();
    ctx.arc(p.x * width, p.y * height, 1.4, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(stroke[0].x * width, stroke[0].y * height);

  for (let i = 1; i < stroke.length - 1; i += 1) {
    const currX = stroke[i].x * width;
    const currY = stroke[i].y * height;
    const nextX = stroke[i + 1].x * width;
    const nextY = stroke[i + 1].y * height;
    const midX = (currX + nextX) / 2;
    const midY = (currY + nextY) / 2;
    ctx.quadraticCurveTo(currX, currY, midX, midY);
  }

  const last = stroke[stroke.length - 1];
  ctx.lineTo(last.x * width, last.y * height);
  ctx.stroke();
}

export function SignaturePad({ onChange, disabled = false }: SignaturePadProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const sizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const [strokeCount, setStrokeCount] = useState(0);

  const emitSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || strokesRef.current.length === 0) {
      onChange(null);
      return;
    }
    try {
      onChange(canvas.toDataURL('image/png'));
    } catch {
      onChange(null);
    }
  }, [onChange]);

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    for (const stroke of strokesRef.current) {
      drawStroke(ctx, stroke, width, height);
    }
    if (activeStrokeRef.current) {
      drawStroke(ctx, activeStrokeRef.current, width, height);
    }
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const syncSize = () => {
      const rect = stage.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      if (sizeRef.current.width === width && sizeRef.current.height === height) return;

      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
      sizeRef.current = { width, height };
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      redraw();
      if (strokesRef.current.length > 0) {
        emitSnapshot();
      }
    };

    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [emitSnapshot, redraw]);

  const getNormPoint = (e: React.PointerEvent<HTMLCanvasElement>): NormPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const pt = getNormPoint(e);
    if (!pt) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    activePointerIdRef.current = e.pointerId;
    activeStrokeRef.current = [pt];
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    if (activePointerIdRef.current !== e.pointerId || !activeStrokeRef.current) return;
    const pt = getNormPoint(e);
    if (!pt) return;

    e.preventDefault();
    const prev = activeStrokeRef.current[activeStrokeRef.current.length - 1];
    const dx = (pt.x - prev.x) * sizeRef.current.width;
    const dy = (pt.y - prev.y) * sizeRef.current.height;
    if (dx * dx + dy * dy < 1.5) return;

    activeStrokeRef.current.push(pt);
    redraw();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    const finished = activeStrokeRef.current;
    activePointerIdRef.current = null;
    activeStrokeRef.current = null;

    if (finished && finished.length > 0) {
      strokesRef.current = [...strokesRef.current, finished];
      setStrokeCount(strokesRef.current.length);
      redraw();
      emitSnapshot();
    }
  };

  const handleUndo = () => {
    if (disabled || strokesRef.current.length === 0) return;
    triggerHaptic('light');
    strokesRef.current = strokesRef.current.slice(0, -1);
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    setStrokeCount(strokesRef.current.length);
    redraw();
    emitSnapshot();
  };

  const handleClear = () => {
    if (disabled || strokesRef.current.length === 0) return;
    triggerHaptic('light');
    strokesRef.current = [];
    activeStrokeRef.current = null;
    activePointerIdRef.current = null;
    setStrokeCount(0);
    redraw();
    onChange(null);
  };

  return (
    <div className="vlt-sig-root">
      <div
        ref={stageRef}
        className={`vlt-sig-stage${disabled ? ' is-disabled' : ''}`}
      >
        <div className="vlt-sig-guide" aria-hidden="true" />
        {strokeCount === 0 && (
          <div className="vlt-sig-placeholder" aria-hidden="true">
            Draw your signature here
          </div>
        )}
        <canvas
          ref={canvasRef}
          className="vlt-sig-canvas"
          role="img"
          aria-label="Signature drawing pad"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>
      <div className="vlt-sig-actions">
        <GlassButton
          type="button"
          variant="glass"
          size="md"
          icon={<Undo2 size={15} aria-hidden="true" />}
          disabled={disabled || strokeCount === 0}
          onClick={handleUndo}
          style={{ minHeight: 44 }}
        >
          Undo
        </GlassButton>
        <GlassButton
          type="button"
          variant="glass"
          size="md"
          icon={<Trash2 size={15} aria-hidden="true" />}
          disabled={disabled || strokeCount === 0}
          onClick={handleClear}
          style={{ minHeight: 44 }}
        >
          Clear
        </GlassButton>
      </div>
    </div>
  );
}
