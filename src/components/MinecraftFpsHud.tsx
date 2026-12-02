import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Box, Feather, Pickaxe, RotateCcw, X } from 'lucide-react';
import { HOTBAR_BLOCKS, type EditableBlockType } from '../city/minecraftWorld';

export interface MinecraftFpsHudProps {
  selectedBlock: EditableBlockType;
  onSelectBlock: (b: EditableBlockType) => void;
  flyMode: boolean;
  onToggleFly: () => void;
  onMoveInput: (forward: number, right: number) => void;
  onJumpPress: () => void;
  onDescendChange: (down: boolean) => void;
  onAscendChange: (up: boolean) => void;
  onBreak: () => void;
  onPlace: () => void;
  onExit: () => void;
  onResetEdits: () => void;
  editCount: number;
  hasTarget: boolean;
}

type DpadDir = 'up' | 'down' | 'left' | 'right';

const OBSIDIAN_BG = 'rgba(11, 14, 22, 0.92)';
const OBSIDIAN_ACTIVE_BG = 'rgba(30, 38, 56, 0.96)';
const HAIRLINE_BORDER = '1px solid rgba(255, 255, 255, 0.14)';

export const MinecraftFpsHud: React.FC<MinecraftFpsHudProps> = ({
  selectedBlock,
  onSelectBlock,
  flyMode,
  onToggleFly,
  onMoveInput,
  onJumpPress,
  onDescendChange,
  onAscendChange,
  onBreak,
  onPlace,
  onExit,
  onResetEdits,
  editCount,
  hasTarget,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [pressedDirs, setPressedDirs] = useState<Record<DpadDir, boolean>>({
    up: false,
    down: false,
    left: false,
    right: false,
  });
  const [isAscending, setIsAscending] = useState(false);
  const [isDescending, setIsDescending] = useState(false);

  const dpadPointersRef = useRef<Map<number, DpadDir>>(new Map());
  const ascendPointerRef = useRef<number | null>(null);
  const descendPointerRef = useRef<number | null>(null);
  const lastJumpTapRef = useRef<number>(0);

  const onMoveInputRef = useRef(onMoveInput);
  const onAscendChangeRef = useRef(onAscendChange);
  const onDescendChangeRef = useRef(onDescendChange);

  useEffect(() => {
    onMoveInputRef.current = onMoveInput;
  }, [onMoveInput]);
  useEffect(() => {
    onAscendChangeRef.current = onAscendChange;
  }, [onAscendChange]);
  useEffect(() => {
    onDescendChangeRef.current = onDescendChange;
  }, [onDescendChange]);

  // Auto-dismiss 2-tap Reset confirmation after 2.5s
  useEffect(() => {
    if (!confirmReset) return;
    const t = window.setTimeout(() => setConfirmReset(false), 2500);
    return () => window.clearTimeout(t);
  }, [confirmReset]);

  const syncMoveFromMap = useCallback(() => {
    let up = false;
    let down = false;
    let left = false;
    let right = false;
    for (const dir of dpadPointersRef.current.values()) {
      if (dir === 'up') up = true;
      else if (dir === 'down') down = true;
      else if (dir === 'left') left = true;
      else if (dir === 'right') right = true;
    }
    const fwd = (up ? 1 : 0) - (down ? 1 : 0);
    const rightVal = (right ? 1 : 0) - (left ? 1 : 0);
    onMoveInputRef.current(fwd, rightVal);
    setPressedDirs((prev) =>
      prev.up === up && prev.down === down && prev.left === left && prev.right === right
        ? prev
        : { up, down, left, right }
    );
  }, []);

  // Reset held inputs on unmount or window blur
  useEffect(() => {
    const clearAll = () => {
      if (dpadPointersRef.current.size > 0) {
        dpadPointersRef.current.clear();
        syncMoveFromMap();
      }
      if (ascendPointerRef.current !== null) {
        ascendPointerRef.current = null;
        setIsAscending(false);
        onAscendChangeRef.current(false);
      }
      if (descendPointerRef.current !== null) {
        descendPointerRef.current = null;
        setIsDescending(false);
        onDescendChangeRef.current(false);
      }
    };
    window.addEventListener('blur', clearAll);
    return () => {
      window.removeEventListener('blur', clearAll);
      clearAll();
    };
  }, [syncMoveFromMap]);

  const handleDpadDown = (dir: DpadDir, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported
    }
    dpadPointersRef.current.set(e.pointerId, dir);
    syncMoveFromMap();
  };

  const handleDpadRelease = (e: React.PointerEvent<HTMLButtonElement>, isLeave = false) => {
    e.stopPropagation();
    if (isLeave && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      return;
    }
    if (dpadPointersRef.current.delete(e.pointerId)) {
      syncMoveFromMap();
    }
  };

  const handleJumpDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const now = performance.now();
    if (now - lastJumpTapRef.current < 300) {
      lastJumpTapRef.current = 0;
      onToggleFly();
    } else {
      lastJumpTapRef.current = now;
      onJumpPress();
    }
    ascendPointerRef.current = e.pointerId;
    setIsAscending(true);
    onAscendChange(true);
  };

  const handleJumpRelease = (e: React.PointerEvent<HTMLButtonElement>, isLeave = false) => {
    e.stopPropagation();
    if (isLeave && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      return;
    }
    if (ascendPointerRef.current === e.pointerId) {
      ascendPointerRef.current = null;
      setIsAscending(false);
      onAscendChange(false);
    }
  };

  const handleDescendDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    descendPointerRef.current = e.pointerId;
    setIsDescending(true);
    onDescendChange(true);
  };

  const handleDescendRelease = (e: React.PointerEvent<HTMLButtonElement>, isLeave = false) => {
    e.stopPropagation();
    if (isLeave && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      return;
    }
    if (descendPointerRef.current === e.pointerId) {
      descendPointerRef.current = null;
      setIsDescending(false);
      onDescendChange(false);
    }
  };

  const handleResetTap = () => {
    if (confirmReset) {
      setConfirmReset(false);
      onResetEdits();
    } else {
      setConfirmReset(true);
    }
  };

  const dpadBtnStyle = (active: boolean): React.CSSProperties => ({
    width: 48,
    height: 48,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: active ? OBSIDIAN_ACTIVE_BG : OBSIDIAN_BG,
    border: active ? '1px solid rgba(255, 255, 255, 0.36)' : HAIRLINE_BORDER,
    color: active ? '#ffffff' : '#cbd5e1',
    fontSize: 15,
    fontWeight: 700,
    lineHeight: 1,
    boxShadow: '0 4px 12px rgba(0, 0, 0, 0.45)',
    touchAction: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
    transform: active ? 'scale(0.95)' : 'scale(1)',
    transition: 'transform 80ms ease, background-color 80ms ease, border-color 80ms ease',
  });

  const actionBtnBase: React.CSSProperties = {
    width: 52,
    height: 52,
    borderRadius: 12,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    boxShadow: '0 6px 16px rgba(0, 0, 0, 0.5)',
    touchAction: 'none',
    userSelect: 'none',
    WebkitUserSelect: 'none',
  };

  return (
    <div
      role="region"
      aria-label="First-person Minecraft controls"
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 20,
        pointerEvents: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {/* 1. Center Crosshair (16x16 crisp white +) */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 16,
          height: 16,
          transform: 'translate(-50%, -50%)',
          pointerEvents: 'none',
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9))',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 7,
            top: 0,
            width: 2,
            height: 16,
            backgroundColor: '#ffffff',
            borderRadius: 1,
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 7,
            width: 16,
            height: 2,
            backgroundColor: '#ffffff',
            borderRadius: 1,
          }}
        />
      </div>

      {/* 2. Top-Right Pill (Fly + optional Reset + Exit) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          top: 'calc(18px + env(safe-area-inset-top, 0px))',
          right: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: 4,
          borderRadius: 999,
          backgroundColor: OBSIDIAN_BG,
          border: HAIRLINE_BORDER,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
          pointerEvents: 'auto',
          touchAction: 'manipulation',
        }}
      >
        <button
          type="button"
          onClick={onToggleFly}
          aria-pressed={flyMode}
          aria-label={flyMode ? 'Disable Creative Fly' : 'Enable Creative Fly'}
          style={{
            height: 36,
            padding: '0 12px',
            borderRadius: 999,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.01em',
            backgroundColor: flyMode ? 'rgba(34, 211, 238, 0.18)' : '#151a27',
            border: flyMode ? '1px solid rgba(34, 211, 238, 0.6)' : HAIRLINE_BORDER,
            color: flyMode ? '#22d3ee' : '#e2e8f0',
          }}
        >
          <Feather size={14} aria-hidden="true" />
          <span>Fly</span>
        </button>

        {editCount > 0 && (
          <button
            type="button"
            onClick={handleResetTap}
            aria-label={confirmReset ? 'Confirm reset all placed or broken blocks' : 'Reset block edits'}
            style={{
              height: 36,
              padding: '0 11px',
              borderRadius: 999,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 12,
              fontWeight: 700,
              backgroundColor: confirmReset ? 'rgba(244, 63, 94, 0.22)' : '#151a27',
              border: confirmReset ? '1px solid rgba(244, 63, 94, 0.6)' : HAIRLINE_BORDER,
              color: confirmReset ? '#fda4af' : '#e2e8f0',
            }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>{confirmReset ? 'Sure?' : 'Reset'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onExit}
          aria-label="Exit first-person mode"
          style={{
            height: 44,
            minWidth: 44,
            padding: '0 13px',
            borderRadius: 999,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 12,
            fontWeight: 700,
            backgroundColor: '#151a27',
            border: HAIRLINE_BORDER,
            color: '#f8fafc',
          }}
        >
          <X size={14} aria-hidden="true" />
          <span>Exit</span>
        </button>
      </div>

      {/* 3. Bottom-Left Pocket Edition Cross D-Pad */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          left: 12,
          bottom: 'calc(66px + env(safe-area-inset-bottom, 0px))',
          display: 'grid',
          gridTemplateColumns: '48px 48px 48px',
          gridTemplateRows: '48px 48px 48px',
          gap: 2,
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      >
        <div />
        <button
          type="button"
          aria-label="Move forward"
          onPointerDown={(e) => handleDpadDown('up', e)}
          onPointerUp={(e) => handleDpadRelease(e)}
          onPointerCancel={(e) => handleDpadRelease(e)}
          onPointerLeave={(e) => handleDpadRelease(e, true)}
          style={dpadBtnStyle(pressedDirs.up)}
        >
          ▲
        </button>
        <div />

        <button
          type="button"
          aria-label="Strafe left"
          onPointerDown={(e) => handleDpadDown('left', e)}
          onPointerUp={(e) => handleDpadRelease(e)}
          onPointerCancel={(e) => handleDpadRelease(e)}
          onPointerLeave={(e) => handleDpadRelease(e, true)}
          style={dpadBtnStyle(pressedDirs.left)}
        >
          ◀
        </button>
        <div
          aria-hidden="true"
          style={{
            width: 48,
            height: 48,
            borderRadius: 10,
            backgroundColor: 'rgba(11, 14, 22, 0.55)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
          }}
        />
        <button
          type="button"
          aria-label="Strafe right"
          onPointerDown={(e) => handleDpadDown('right', e)}
          onPointerUp={(e) => handleDpadRelease(e)}
          onPointerCancel={(e) => handleDpadRelease(e)}
          onPointerLeave={(e) => handleDpadRelease(e, true)}
          style={dpadBtnStyle(pressedDirs.right)}
        >
          ▶
        </button>

        <div />
        <button
          type="button"
          aria-label="Move backward"
          onPointerDown={(e) => handleDpadDown('down', e)}
          onPointerUp={(e) => handleDpadRelease(e)}
          onPointerCancel={(e) => handleDpadRelease(e)}
          onPointerLeave={(e) => handleDpadRelease(e, true)}
          style={dpadBtnStyle(pressedDirs.down)}
        >
          ▼
        </button>
        <div />
      </div>

      {/* 4. Bottom-Right Action Cluster (Break, Place, Jump/Up + Fly Down) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute',
          right: 12,
          bottom: 'calc(66px + env(safe-area-inset-bottom, 0px))',
          display: 'flex',
          alignItems: 'flex-end',
          gap: 8,
          pointerEvents: 'auto',
          touchAction: 'none',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            disabled={!hasTarget}
            aria-label="Break targeted block"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (hasTarget) onBreak();
            }}
            onClick={(e) => {
              if (e.detail === 0 && hasTarget) onBreak();
            }}
            style={{
              ...actionBtnBase,
              backgroundColor: hasTarget ? 'rgba(244, 63, 94, 0.2)' : OBSIDIAN_BG,
              border: hasTarget ? '1px solid rgba(244, 63, 94, 0.52)' : HAIRLINE_BORDER,
              color: hasTarget ? '#fda4af' : '#64748b',
              opacity: hasTarget ? 1 : 0.42,
            }}
          >
            <Pickaxe size={18} aria-hidden="true" />
            <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>Break</span>
          </button>

          <button
            type="button"
            disabled={!hasTarget}
            aria-label="Place selected block"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (hasTarget) onPlace();
            }}
            onClick={(e) => {
              if (e.detail === 0 && hasTarget) onPlace();
            }}
            style={{
              ...actionBtnBase,
              backgroundColor: hasTarget ? 'rgba(16, 185, 129, 0.2)' : OBSIDIAN_BG,
              border: hasTarget ? '1px solid rgba(16, 185, 129, 0.52)' : HAIRLINE_BORDER,
              color: hasTarget ? '#6ee7b7' : '#64748b',
              opacity: hasTarget ? 1 : 0.42,
            }}
          >
            <Box size={18} aria-hidden="true" />
            <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>Place</span>
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            aria-label={flyMode ? 'Fly up (double-tap to toggle fly)' : 'Jump (double-tap to fly)'}
            onPointerDown={handleJumpDown}
            onPointerUp={(e) => handleJumpRelease(e)}
            onPointerCancel={(e) => handleJumpRelease(e)}
            onPointerLeave={(e) => handleJumpRelease(e, true)}
            style={{
              ...actionBtnBase,
              backgroundColor: isAscending
                ? flyMode
                  ? 'rgba(34, 211, 238, 0.28)'
                  : OBSIDIAN_ACTIVE_BG
                : flyMode
                  ? 'rgba(34, 211, 238, 0.14)'
                  : OBSIDIAN_BG,
              border: flyMode ? '1px solid rgba(34, 211, 238, 0.5)' : HAIRLINE_BORDER,
              color: flyMode ? '#67e8f9' : '#f8fafc',
            }}
          >
            <ArrowUp size={18} aria-hidden="true" />
            <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>
              {flyMode ? 'Up' : 'Jump'}
            </span>
          </button>

          {flyMode && (
            <button
              type="button"
              aria-label="Fly down"
              onPointerDown={handleDescendDown}
              onPointerUp={(e) => handleDescendRelease(e)}
              onPointerCancel={(e) => handleDescendRelease(e)}
              onPointerLeave={(e) => handleDescendRelease(e, true)}
              style={{
                ...actionBtnBase,
                height: 46,
                backgroundColor: isDescending ? 'rgba(34, 211, 238, 0.28)' : OBSIDIAN_BG,
                border: '1px solid rgba(34, 211, 238, 0.4)',
                color: '#67e8f9',
              }}
            >
              <ArrowDown size={17} aria-hidden="true" />
              <span style={{ fontSize: 9.5, fontWeight: 700, lineHeight: 1 }}>Down</span>
            </button>
          )}
        </div>
      </div>

      {/* 5. Bottom 9-Slot Block Hotbar */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        role="toolbar"
        aria-label="Block hotbar"
        style={{
          position: 'absolute',
          left: '50%',
          bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))',
          transform: 'translateX(-50%)',
          maxWidth: 'calc(100vw - 12px)',
          overflowX: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: 3,
          padding: 4,
          borderRadius: 10,
          backgroundColor: OBSIDIAN_BG,
          border: HAIRLINE_BORDER,
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.55)',
          pointerEvents: 'auto',
          touchAction: 'pan-x',
          scrollbarWidth: 'none',
        }}
      >
        {HOTBAR_BLOCKS.map((b) => {
          const isSelected = selectedBlock === b.type;
          return (
            <button
              key={b.type}
              type="button"
              onClick={() => onSelectBlock(b.type)}
              aria-label={b.label}
              aria-pressed={isSelected}
              title={b.label}
              style={{
                width: 38,
                height: 38,
                flexShrink: 0,
                padding: 4,
                borderRadius: 7,
                backgroundColor: isSelected ? '#1c2436' : '#151a27',
                border: isSelected ? '2px solid #ffffff' : '1px solid rgba(255, 255, 255, 0.12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isSelected ? '0 0 0 1px rgba(0, 0, 0, 0.7)' : 'none',
              }}
            >
              <img
                src={`${import.meta.env.BASE_URL}textures/mc/${b.textureFile}`}
                alt={b.label}
                draggable={false}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  borderRadius: 2,
                  imageRendering: 'pixelated',
                  display: 'block',
                  pointerEvents: 'none',
                }}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};
