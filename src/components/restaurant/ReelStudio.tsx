import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Film,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  analyzeBeats,
  buildOfflineScriptForHook,
  formatTimecode,
  generateHookOptionsOffline,
  generateReelWithGemini,
  scoreHook,
  type HookOption,
} from '../../services/igReelEngine';
import { DEFAULT_GEMINI_MODEL } from '../../services/gemini';
import { usePhoenix } from '../../store/phoenixContext';
import type { ReelScriptItem } from '../../types/phoenix';
import { playWarmChime } from '../../utils/sound';

type PlatformOption = ReelScriptItem['platform'];

const PLATFORM_CHIPS: Array<{ id: PlatformOption; label: string }> = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'facebook', label: 'Facebook' },
];

const LENGTH_CHIPS = [15, 30, 45] as const;

const STATUS_CYCLE: ReelScriptItem['status'][] = ['draft', 'shot', 'posted'];

const STATUS_LABELS: Record<ReelScriptItem['status'], string> = {
  draft: 'Draft',
  shot: 'Shot',
  posted: 'Posted',
};

function getVerdictColors(verdict: 'STRONG' | 'OK' | 'WEAK'): {
  bg: string;
  border: string;
  text: string;
} {
  if (verdict === 'STRONG') {
    return {
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.38)',
      text: '#6ee7b7',
    };
  }
  if (verdict === 'OK') {
    return {
      bg: 'rgba(251, 191, 36, 0.14)',
      border: 'rgba(251, 191, 36, 0.38)',
      text: '#fcd34d',
    };
  }
  return {
    bg: 'rgba(244, 67, 72, 0.15)',
    border: 'rgba(244, 67, 72, 0.42)',
    text: '#fca5a5',
  };
}

function getStatusColors(status: ReelScriptItem['status']): {
  bg: string;
  border: string;
  text: string;
} {
  if (status === 'posted') {
    return {
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.38)',
      text: '#6ee7b7',
    };
  }
  if (status === 'shot') {
    return {
      bg: 'rgba(94, 160, 255, 0.16)',
      border: 'rgba(94, 160, 255, 0.42)',
      text: '#93c5fd',
    };
  }
  return {
    bg: 'rgba(255, 255, 255, 0.06)',
    border: 'rgba(255, 255, 255, 0.14)',
    text: '#c7d1e6',
  };
}

function getStageLabel(index: number, total: number, beatLabel: string): string {
  if (index === 0 || beatLabel.startsWith('HOOK')) return 'HOOK';
  if (index === 1 && total >= 4) return 'STAKE';
  if (index === total - 1) return 'LOOP';
  if (index === total - 2 && total >= 4) return 'PAYOFF';
  return 'BODY';
}

function getStageColors(stage: string): {
  bg: string;
  border: string;
  text: string;
} {
  if (stage === 'HOOK') {
    return {
      bg: 'rgba(249, 115, 22, 0.18)',
      border: 'rgba(249, 115, 22, 0.45)',
      text: '#fdba74',
    };
  }
  if (stage === 'STAKE') {
    return {
      bg: 'rgba(251, 191, 36, 0.15)',
      border: 'rgba(251, 191, 36, 0.4)',
      text: '#fcd34d',
    };
  }
  if (stage === 'PAYOFF') {
    return {
      bg: 'rgba(52, 211, 153, 0.15)',
      border: 'rgba(52, 211, 153, 0.38)',
      text: '#6ee7b7',
    };
  }
  if (stage === 'LOOP') {
    return {
      bg: 'rgba(94, 160, 255, 0.16)',
      border: 'rgba(94, 160, 255, 0.4)',
      text: '#93c5fd',
    };
  }
  return {
    bg: 'rgba(255, 255, 255, 0.07)',
    border: 'rgba(255, 255, 255, 0.16)',
    text: '#c7d1e6',
  };
}

function formatSimpleSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatRangeTimecode(start: number, dur: number): string {
  const s0 = Math.max(0, Math.round(start));
  const s1 = Math.max(s0 + 1, Math.round(start + dur));
  return `${formatSimpleSec(s0)}–${formatSimpleSec(s1)}`;
}

export const ReelStudio: React.FC = () => {
  const { state, saveReelScript, updateReelScriptStatus, deleteReelScript } = usePhoenix();

  const [idea, setIdea] = useState('');
  const [platform, setPlatform] = useState<PlatformOption>('instagram');
  const [targetSec, setTargetSec] = useState<number>(30);

  const [hooks, setHooks] = useState<HookOption[]>([]);
  const [selectedHookId, setSelectedHookId] = useState<string>('');
  const [scriptText, setScriptText] = useState<string>('');
  const [onScreenMap, setOnScreenMap] = useState<Record<number, string>>({});
  const [engineUsed, setEngineUsed] = useState<'gemini' | 'offline'>(
    state.settings.geminiApiKey.trim() ? 'gemini' : 'offline'
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [engineNote, setEngineNote] = useState<string | null>(null);
  const [copiedSheet, setCopiedSheet] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const hasGeminiKey = Boolean(state.settings.geminiApiKey.trim());

  const selectedHook = useMemo(
    () => hooks.find((h) => h.id === selectedHookId) ?? hooks[0] ?? null,
    [hooks, selectedHookId]
  );

  const beatAnalysis = useMemo(() => {
    if (!scriptText.trim()) return null;
    return analyzeBeats(scriptText, targetSec);
  }, [scriptText, targetSec]);

  const handleGenerateHooks = async () => {
    const cleanIdea =
      idea.trim() || "14-hour smoked brisket pull — why we don't rush the stall";
    if (!idea.trim()) {
      setIdea(cleanIdea);
    }

    setIsGenerating(true);
    setEngineNote(null);
    setSavedNotice(false);

    try {
      if (hasGeminiKey) {
        const result = await generateReelWithGemini(
          state.settings.geminiApiKey,
          state.settings.geminiModel || DEFAULT_GEMINI_MODEL,
          cleanIdea,
          targetSec,
          platform
        );
        setHooks(result.hooks);
        setSelectedHookId(result.selectedHookId);
        setScriptText(result.script);
        const nextCards: Record<number, string> = {};
        result.sections.forEach((sec, idx) => {
          nextCards[idx] = sec.onScreen;
        });
        setOnScreenMap(nextCards);
        setEngineUsed(result.engine);
        if (result.errorNote) {
          setEngineNote(`Gemini fallback: ${result.errorNote}`);
        }
      } else {
        const localHooks = generateHookOptionsOffline(cleanIdea);
        const top = localHooks[0];
        const built = buildOfflineScriptForHook(cleanIdea, top, targetSec, platform);
        setHooks(localHooks);
        setSelectedHookId(top.id);
        setScriptText(built.script);
        const nextCards: Record<number, string> = {};
        built.sections.forEach((sec, idx) => {
          nextCards[idx] = sec.onScreen;
        });
        setOnScreenMap(nextCards);
        setEngineUsed('offline');
      }
      playWarmChime(state.settings.soundEnabled);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSelectHook = (hook: HookOption) => {
    setSelectedHookId(hook.id);
    const cleanIdea = idea.trim() || "14-hour smoked brisket pull — why we don't rush the stall";
    const built = buildOfflineScriptForHook(cleanIdea, hook, targetSec, platform);
    setScriptText(built.script);
    const nextCards: Record<number, string> = {};
    built.sections.forEach((sec, idx) => {
      nextCards[idx] = sec.onScreen;
    });
    setOnScreenMap(nextCards);
    setSavedNotice(false);
  };

  const handleEditHookSpoken = (hookId: string, nextSpoken: string) => {
    const newScore = scoreHook(nextSpoken);
    setHooks((prev) =>
      prev.map((h) =>
        h.id === hookId
          ? {
              ...h,
              spoken: nextSpoken,
              scoreResult: newScore,
            }
          : h
      )
    );

    if (selectedHookId === hookId) {
      setScriptText((prevScript) => {
        const lines = prevScript.split(/\r?\n/);
        if (lines.length === 0) return nextSpoken;
        lines[0] = nextSpoken;
        return lines.join('\n');
      });
    }
  };

  const handleEditHookOnScreen = (hookId: string, nextOnScreen: string) => {
    setHooks((prev) =>
      prev.map((h) => (h.id === hookId ? { ...h, onScreen: nextOnScreen } : h))
    );
    if (selectedHookId === hookId) {
      setOnScreenMap((prev) => ({ ...prev, 0: nextOnScreen }));
    }
  };

  const handleCopyShootSheet = async () => {
    if (!selectedHook || !beatAnalysis) return;
    const beatLines = beatAnalysis.beats.map((b, idx) => {
      const stage = getStageLabel(idx, beatAnalysis.beats.length, b.label);
      const card = idx === 0 ? selectedHook.onScreen : onScreenMap[idx];
      return `${formatTimecode(b.start)}  [${stage}] (${b.dur.toFixed(1)}s)  ${b.text}${card ? `\n         ON SCREEN: ${card}` : ''}`;
    });

    const sheet = [
      `EMBER SMOKE & FLAVOR · ${platform.toUpperCase()} (${targetSec}s target)`,
      `HOOK (${Math.round(selectedHook.scoreResult.score)} ${selectedHook.scoreResult.verdict} · #${selectedHook.formulaId} ${selectedHook.formulaName}):`,
      `  SPOKEN: ${selectedHook.spoken}`,
      `  ON SCREEN: ${selectedHook.onScreen}`,
      '',
      `BEAT SHEET (${beatAnalysis.totalSeconds.toFixed(1)}s · ${beatAnalysis.beats.length} beats · ${beatAnalysis.wpm} wpm):`,
      ...beatLines,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(sheet);
      setCopiedSheet(true);
      window.setTimeout(() => setCopiedSheet(false), 2000);
    } catch {
      window.prompt('Copy Shoot Sheet:', sheet);
    }
  };

  const handleSaveScript = () => {
    if (!selectedHook || !beatAnalysis) return;
    saveReelScript({
      platform,
      idea: idea.trim() || selectedHook.spoken,
      hookFormula: `#${selectedHook.formulaId} ${selectedHook.formulaName}`,
      hookText: selectedHook.spoken,
      onScreenHook: selectedHook.onScreen,
      hookScore: Math.round(selectedHook.scoreResult.score),
      script: scriptText.trim(),
      durationSec: Math.round(beatAnalysis.totalSeconds),
      beatsCount: beatAnalysis.beats.length,
      status: 'draft',
    });
    playWarmChime(state.settings.soundEnabled);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const handleCycleStatus = (item: ReelScriptItem) => {
    const idx = STATUS_CYCLE.indexOf(item.status);
    const next = STATUS_CYCLE[(idx + 1) % STATUS_CYCLE.length];
    updateReelScriptStatus(item.id, next);
  };

  const handleLoadSaved = (item: ReelScriptItem) => {
    setIdea(item.idea);
    setPlatform(item.platform);
    const loadedHook: HookOption = {
      id: `saved-${item.id}`,
      formulaId: 0,
      formulaName: item.hookFormula,
      spoken: item.hookText,
      onScreen: item.onScreenHook,
      scoreResult: scoreHook(item.hookText),
    };
    setHooks([loadedHook]);
    setSelectedHookId(loadedHook.id);
    setScriptText(item.script);
    setOnScreenMap({ 0: item.onScreenHook });
    setSavedNotice(false);
  };

  return (
    <div
      className="cal-stack"
      style={{
        gap: 12,
        minWidth: 0,
        paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      {/* Idea Composer Card */}
      <div
        className="cal-card"
        style={{
          padding: 15,
          gap: 12,
          minWidth: 0,
          background:
            'linear-gradient(180deg, rgba(234, 88, 12, 0.09) 0%, #151a27 42%)',
          borderColor: 'rgba(249, 115, 22, 0.28)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.32)',
        }}
      >
        <div className="cal-row-between" style={{ flexWrap: 'wrap', gap: 6 }}>
          <span
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: '0.09em',
              color: '#fb923c',
            }}
          >
            IG-REEL AGENT · 26 HOOK FORMULAS
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: 10.5,
              fontWeight: 700,
              background:
                hasGeminiKey && engineUsed === 'gemini'
                  ? 'rgba(249, 115, 22, 0.14)'
                  : 'rgba(255, 255, 255, 0.06)',
              border: `1px solid ${
                hasGeminiKey && engineUsed === 'gemini'
                  ? 'rgba(249, 115, 22, 0.38)'
                  : 'var(--cal-line)'
              }`,
              color:
                hasGeminiKey && engineUsed === 'gemini'
                  ? '#fdba74'
                  : 'var(--cal-muted)',
            }}
          >
            <Sparkles size={10} aria-hidden="true" />
            <span>{hasGeminiKey ? 'Gemini + ig-reel' : 'ig-reel local engine'}</span>
          </span>
        </div>

        <textarea
          rows={2}
          value={idea}
          onChange={(e) => setIdea(e.target.value)}
          placeholder="Raw reel idea (e.g. 14-hour smoked brisket pull — why we don't rush the stall)"
          aria-label="Raw reel idea"
          style={{
            width: '100%',
            minWidth: 0,
            minHeight: 62,
            resize: 'vertical',
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--cal-input)',
            border: '1px solid var(--cal-line-strong)',
            color: 'var(--cal-ink)',
            fontSize: 14,
            lineHeight: 1.45,
            overflowWrap: 'break-word',
            whiteSpace: 'pre-wrap',
          }}
        />

        {/* Platform + Length Chips */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {PLATFORM_CHIPS.map((p) => {
              const active = platform === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPlatform(p.id)}
                  style={{
                    minHeight: 44,
                    padding: '0 13px',
                    borderRadius: 999,
                    fontSize: 12.5,
                    fontWeight: active ? 700 : 600,
                    background: active ? 'rgba(249, 115, 22, 0.16)' : 'var(--cal-soft)',
                    border: `1px solid ${
                      active ? 'rgba(249, 115, 22, 0.52)' : 'var(--cal-line)'
                    }`,
                    color: active ? '#fb923c' : 'var(--cal-ink-soft)',
                    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {LENGTH_CHIPS.map((len) => {
              const active = targetSec === len;
              return (
                <button
                  key={len}
                  type="button"
                  onClick={() => setTargetSec(len)}
                  className="mono"
                  style={{
                    minHeight: 44,
                    minWidth: 46,
                    padding: '0 11px',
                    borderRadius: 10,
                    fontSize: 12.5,
                    fontWeight: 700,
                    background: active ? 'rgba(249, 115, 22, 0.18)' : 'var(--cal-input)',
                    border: `1px solid ${
                      active ? 'rgba(249, 115, 22, 0.52)' : 'var(--cal-line)'
                    }`,
                    color: active ? '#fb923c' : 'var(--cal-muted)',
                    transition: 'background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease',
                  }}
                >
                  {len}s
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={() => void handleGenerateHooks()}
          style={{
            minHeight: 46,
            borderRadius: 12,
            background: 'linear-gradient(180deg, #fb923c 0%, #f97316 100%)',
            color: '#0b0e16',
            fontSize: 14,
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            opacity: isGenerating ? 0.65 : 1,
            boxShadow: '0 6px 18px rgba(249, 115, 22, 0.26)',
          }}
        >
          <Sparkles size={15} aria-hidden="true" />
          <span>{isGenerating ? 'Scoring hooks...' : 'Generate 3 Scored Hooks'}</span>
        </button>

        {engineNote && (
          <div
            style={{
              fontSize: 11.5,
              color: '#fcd34d',
              background: 'rgba(251, 191, 36, 0.1)',
              border: '1px solid rgba(251, 191, 36, 0.28)',
              borderRadius: 9,
              padding: '7px 10px',
            }}
          >
            {engineNote}
          </div>
        )}
      </div>

      {/* 3 Scored Hooks Ranking */}
      {hooks.length > 0 && (
        <div className="cal-stack" style={{ gap: 10, minWidth: 0 }}>
          <div className="cal-row-between" style={{ padding: '0 2px', flexWrap: 'wrap', gap: 6 }}>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: '0.09em',
                color: 'var(--cal-muted)',
              }}
            >
              HOOKS (EDIT LIVE TO RE-SCORE)
            </span>
            <span style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>Tap card to load script</span>
          </div>

          {hooks.map((h) => {
            const isSelected = selectedHook?.id === h.id;
            const vc = getVerdictColors(h.scoreResult.verdict);
            return (
              <div
                key={h.id}
                onClick={() => handleSelectHook(h)}
                style={{
                  background: isSelected
                    ? 'linear-gradient(180deg, rgba(249, 115, 22, 0.08) 0%, #192030 100%)'
                    : 'var(--cal-card)',
                  border: `1px solid ${
                    isSelected ? 'rgba(249, 115, 22, 0.55)' : 'var(--cal-line)'
                  }`,
                  boxShadow: isSelected
                    ? '0 8px 22px rgba(0, 0, 0, 0.34)'
                    : '0 4px 14px rgba(0, 0, 0, 0.2)',
                  borderRadius: 15,
                  padding: 13,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  cursor: 'pointer',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      minWidth: 0,
                      flexWrap: 'wrap',
                      flex: 1,
                    }}
                  >
                    <span
                      className="mono"
                      style={{
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 800,
                        letterSpacing: '0.03em',
                        background: vc.bg,
                        border: `1px solid ${vc.border}`,
                        color: vc.text,
                        flexShrink: 0,
                      }}
                    >
                      {Math.round(h.scoreResult.score)} {h.scoreResult.verdict}
                    </span>
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: 'var(--cal-ink)',
                        lineHeight: 1.25,
                      }}
                    >
                      {h.formulaId > 0 ? `#${h.formulaId} ` : ''}
                      {h.formulaName}
                    </span>
                  </div>
                  {isSelected && (
                    <span
                      className="mono"
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        padding: '3px 8px',
                        borderRadius: 999,
                        background: 'rgba(249, 115, 22, 0.16)',
                        border: '1px solid rgba(249, 115, 22, 0.42)',
                        color: '#fb923c',
                        letterSpacing: '0.06em',
                        flexShrink: 0,
                      }}
                    >
                      ACTIVE
                    </span>
                  )}
                </div>

                {/* Live Editable Spoken Hook */}
                <textarea
                  rows={2}
                  value={h.spoken}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => handleEditHookSpoken(h.id, e.target.value)}
                  aria-label={`Spoken hook for ${h.formulaName}`}
                  style={{
                    width: '100%',
                    minWidth: 0,
                    minHeight: 54,
                    resize: 'vertical',
                    padding: '9px 11px',
                    borderRadius: 10,
                    background: 'var(--cal-input)',
                    border: '1px solid var(--cal-line-strong)',
                    color: 'var(--cal-ink)',
                    fontSize: 13.5,
                    fontWeight: 500,
                    lineHeight: 1.45,
                    overflowWrap: 'break-word',
                    whiteSpace: 'pre-wrap',
                  }}
                />

                {/* ON SCREEN Card */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span
                    className="mono"
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      letterSpacing: '0.06em',
                      padding: '4px 7px',
                      borderRadius: 6,
                      background: 'rgba(249, 115, 22, 0.12)',
                      border: '1px solid rgba(249, 115, 22, 0.25)',
                      color: '#fb923c',
                      flexShrink: 0,
                    }}
                  >
                    ON SCREEN
                  </span>
                  <input
                    type="text"
                    value={h.onScreen}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => handleEditHookOnScreen(h.id, e.target.value)}
                    aria-label={`On-screen hook for ${h.formulaName}`}
                    className="mono"
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 44,
                      padding: '6px 10px',
                      borderRadius: 9,
                      background: 'rgba(255, 255, 255, 0.04)',
                      border: '1px solid var(--cal-line)',
                      color: '#fed7aa',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  />
                </div>

                {/* Diagnostic note when not STRONG */}
                {h.scoreResult.notes.length > 0 && (
                  <div style={{ fontSize: 11.5, color: 'var(--cal-muted)', lineHeight: 1.4 }}>
                    {h.scoreResult.notes[0]}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Timed Beat Sheet & Spoken Script */}
      {beatAnalysis && selectedHook && (
        <div className="cal-card" style={{ padding: 15, gap: 12 }}>
          <div className="cal-row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 700,
                  letterSpacing: '0.09em',
                  color: '#fb923c',
                }}
              >
                BEAT SHEET &amp; SPOKEN SCRIPT
              </div>
              <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: 'var(--cal-ink)', marginTop: 3 }}>
                {beatAnalysis.totalSeconds.toFixed(1)}s · {beatAnalysis.beats.length} beats · {beatAnalysis.wpm} wpm
              </div>
            </div>

            {beatAnalysis.passed ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: 'rgba(52, 211, 153, 0.14)',
                  border: '1px solid rgba(52, 211, 153, 0.4)',
                  color: '#6ee7b7',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                <CheckCircle2 size={12} aria-hidden="true" />
                <span>PASS</span>
              </span>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                {beatAnalysis.flags.map((flag) => (
                  <span
                    key={flag}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 9px',
                      borderRadius: 999,
                      background: 'rgba(251, 191, 36, 0.14)',
                      border: '1px solid rgba(251, 191, 36, 0.36)',
                      color: '#fcd34d',
                      fontSize: 10.5,
                      fontWeight: 700,
                    }}
                  >
                    <AlertTriangle size={11} aria-hidden="true" />
                    <span>{flag}</span>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Timed Beat Breakdown Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {beatAnalysis.beats.map((b, idx) => {
              const stage = getStageLabel(idx, beatAnalysis.beats.length, b.label);
              const stageStyle = getStageColors(stage);
              const cardText = idx === 0 ? selectedHook.onScreen : onScreenMap[idx];
              const hasBeatFlag = b.flags.length > 0;
              return (
                <div
                  key={`${b.n}-${b.start}`}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: 'var(--cal-input)',
                    border: `1px solid ${
                      hasBeatFlag ? 'rgba(251, 191, 36, 0.32)' : 'var(--cal-line)'
                    }`,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 6,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(249, 115, 22, 0.12)',
                          border: '1px solid rgba(249, 115, 22, 0.32)',
                          color: '#fb923c',
                        }}
                      >
                        {formatRangeTimecode(b.start, b.dur)}
                      </span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 10,
                          fontWeight: 800,
                          letterSpacing: '0.05em',
                          padding: '2px 7px',
                          borderRadius: 6,
                          background: stageStyle.bg,
                          border: `1px solid ${stageStyle.border}`,
                          color: stageStyle.text,
                        }}
                      >
                        {stage}
                      </span>
                      {cardText && (
                        <span
                          className="mono"
                          style={{
                            fontSize: 10.5,
                            color: '#fed7aa',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: 165,
                          }}
                        >
                          [{cardText}]
                        </span>
                      )}
                    </div>
                    <span
                      className="mono"
                      style={{
                        fontSize: 11,
                        color: hasBeatFlag ? '#fcd34d' : 'var(--cal-muted)',
                        fontWeight: hasBeatFlag ? 700 : 500,
                        flexShrink: 0,
                      }}
                    >
                      {b.dur.toFixed(1)}s
                    </span>
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--cal-ink)', lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                    {b.text}
                  </div>
                  {hasBeatFlag && (
                    <div style={{ fontSize: 11, color: '#fcd34d' }}>^ {b.flags.join(' · ')}</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Direct Script Editor (one beat per line) */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--cal-muted)' }}>
              EDIT SPOKEN LINES (ONE BEAT PER LINE)
            </span>
            <textarea
              rows={Math.min(8, Math.max(4, beatAnalysis.beats.length))}
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              style={{
                width: '100%',
                minWidth: 0,
                resize: 'vertical',
                padding: '10px 11px',
                borderRadius: 11,
                background: 'var(--cal-input)',
                border: '1px solid var(--cal-line-strong)',
                color: 'var(--cal-ink-soft)',
                fontSize: 13,
                lineHeight: 1.5,
              }}
            />
          </label>

          {/* Diagnostic Notes */}
          {beatAnalysis.notes.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {beatAnalysis.notes.slice(0, 3).map((note) => (
                <div key={note} style={{ fontSize: 11.5, color: 'var(--cal-muted)', lineHeight: 1.4 }}>
                  • {note}
                </div>
              ))}
            </div>
          )}

          {/* Action Buttons */}
          <div className="cal-grid-2">
            <button
              type="button"
              onClick={() => void handleCopyShootSheet()}
              style={{
                minHeight: 46,
                borderRadius: 11,
                background: 'var(--cal-soft)',
                border: '1px solid var(--cal-line-strong)',
                color: 'var(--cal-ink)',
                fontSize: 13,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              {copiedSheet ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              <span>{copiedSheet ? 'Copied!' : 'Copy Shoot Sheet'}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveScript}
              style={{
                minHeight: 46,
                borderRadius: 11,
                background: savedNotice
                  ? 'rgba(52, 211, 153, 0.2)'
                  : 'linear-gradient(180deg, #fb923c 0%, #f97316 100%)',
                border: savedNotice ? '1px solid rgba(52, 211, 153, 0.45)' : 'none',
                color: savedNotice ? '#6ee7b7' : '#0b0e16',
                fontSize: 13,
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              {savedNotice ? <Check size={14} aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" />}
              <span>{savedNotice ? 'Saved!' : 'Save Script'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Saved Scripts List */}
      <div className="cal-card" style={{ padding: 15, gap: 10 }}>
        <div className="cal-row-between">
          <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.09em', color: 'var(--cal-muted)' }}>
            SAVED SCRIPTS
          </span>
          <span className="mono" style={{ fontSize: 11.5, color: 'var(--cal-muted)' }}>
            {state.reelScripts.length}
          </span>
        </div>

        {state.reelScripts.length === 0 ? (
          <div
            style={{
              padding: '16px 10px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              color: 'var(--cal-muted)',
              fontSize: 12.5,
              textAlign: 'center',
            }}
          >
            <Film size={20} color="#fb923c" aria-hidden="true" />
            <span>No saved reel scripts yet. Generate a hook above and hit Save Script.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {state.reelScripts.map((item, idx) => {
              const sc = getStatusColors(item.status);
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '10px 0',
                    borderTop: idx === 0 ? 'none' : '1px solid var(--cal-line)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => handleLoadSaved(item)}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      minHeight: 44,
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span
                        className="mono"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 700,
                          color: item.hookScore >= 70 ? '#6ee7b7' : item.hookScore >= 50 ? '#fcd34d' : '#fca5a5',
                        }}
                      >
                        {item.hookScore}
                      </span>
                      <span style={{ fontSize: 11, color: '#fb923c', fontWeight: 600 }}>
                        {item.platform}
                      </span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--cal-muted)' }}>
                        {item.durationSec}s · {item.beatsCount}b
                      </span>
                      <span className="mono" style={{ fontSize: 10.5, color: 'var(--cal-muted)' }}>
                        {item.date}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--cal-ink)',
                        lineHeight: 1.35,
                        wordBreak: 'break-word',
                      }}
                    >
                      {item.hookText}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--cal-muted)', overflowWrap: 'anywhere' }}>
                      {item.hookFormula} · ON SCREEN: {item.onScreenHook}
                    </div>
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => handleCycleStatus(item)}
                      title="Tap to cycle Draft -> Shot -> Posted"
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 999,
                        background: sc.bg,
                        border: `1px solid ${sc.border}`,
                        color: sc.text,
                        fontSize: 11.5,
                        fontWeight: 700,
                      }}
                    >
                      {STATUS_LABELS[item.status]}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete script ${item.hookText}`}
                      onClick={() => deleteReelScript(item.id)}
                      style={{
                        width: 44,
                        height: 44,
                        minWidth: 44,
                        minHeight: 44,
                        borderRadius: 10,
                        color: 'var(--cal-muted)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
