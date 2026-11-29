import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Swords,
  Trash2,
  Volume2,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import { clampNumber, newId } from '../../utils/safety';
import { playBoxingBell, playWarmChime, playWarningClapper } from '../../utils/sound';

type DojoTab = 'rounds' | 'kickup';

const DOJO_TABS: Array<{ id: DojoTab; label: string }> = [
  { id: 'rounds', label: 'Combat Rounds' },
  { id: 'kickup', label: 'Kick-Up' },
];

const COMBOS = [
  '1 – 2 (Jab, Cross)',
  '1 – 1 – 2 (Double Jab, Cross)',
  '1 – 2 – 3 (Jab, Cross, Lead Hook)',
  '1 – 2 – Slip Right – 2',
  '1 – 2 – 3 – Roll Under – 2',
  'Jab to Body – Cross to Head – Pivot Out',
  '1 – 2 – 5 – 2 (Uppercut Finish)',
  'Check Hook + Angle Step',
];

const ROUND_PRESETS = [
  { label: '5×3m', rounds: 5, work: 180, rest: 60 },
  { label: '8×2m', rounds: 8, work: 120, rest: 30 },
  { label: '3×2m', rounds: 3, work: 120, rest: 45 },
];

function formatRoundDuration(secs: number): string {
  const safe = Math.max(1, Math.round(secs));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
}

export const DojoPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<DojoTab>('rounds');

  const [totalRounds, setTotalRounds] = useState(5);
  const [workSecs, setWorkSecs] = useState(180);
  const [restSecs, setRestSecs] = useState(60);

  // Non-snapping string drafts for Rounds / Work / Rest
  const [roundsDraft, setRoundsDraft] = useState('5');
  const [workDraft, setWorkDraft] = useState('180');
  const [restDraft, setRestDraft] = useState('60');

  const [currentRound, setCurrentRound] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [timeLeft, setTimeLeft] = useState(180);
  const [running, setRunning] = useState(false);
  const [comboIdx, setComboIdx] = useState(0);

  // Collapsible Log Session drawer
  const [showLogForm, setShowLogForm] = useState(false);
  const [style, setStyle] = useState('Shadowboxing');
  const [focus, setFocus] = useState('Footwork & defense');
  const [notes, setNotes] = useState('');

  // CRITICAL P0 FIX: StrictMode-safe ref-backed timer engine (ZERO side effects inside React state updaters!)
  const timerRef = useRef({
    timeLeft,
    phase,
    currentRound,
    totalRounds,
    workSecs,
    restSecs,
    comboIdx,
    soundEnabled: state.settings.soundEnabled,
  });

  useEffect(() => {
    timerRef.current = {
      timeLeft,
      phase,
      currentRound,
      totalRounds,
      workSecs,
      restSecs,
      comboIdx,
      soundEnabled: state.settings.soundEnabled,
    };
  }, [timeLeft, phase, currentRound, totalRounds, workSecs, restSecs, comboIdx, state.settings.soundEnabled]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const cur = timerRef.current;

      if (cur.timeLeft === 11 && cur.phase === 'work') {
        playWarningClapper(cur.soundEnabled);
      }

      if (cur.timeLeft > 1) {
        const nextTime = cur.timeLeft - 1;
        timerRef.current.timeLeft = nextTime;
        setTimeLeft(nextTime);
        if (cur.phase === 'work' && cur.timeLeft % 12 === 0) {
          const nextCombo = (cur.comboIdx + 1) % COMBOS.length;
          timerRef.current.comboIdx = nextCombo;
          setComboIdx(nextCombo);
        }
        return;
      }

      // Phase transition at 0
      playBoxingBell(cur.soundEnabled);
      if (cur.phase === 'work') {
        if (cur.currentRound >= cur.totalRounds) {
          timerRef.current.timeLeft = 0;
          setTimeLeft(0);
          setRunning(false);
          return;
        }
        timerRef.current.phase = 'rest';
        timerRef.current.timeLeft = cur.restSecs;
        setPhase('rest');
        setTimeLeft(cur.restSecs);
        return;
      }

      const nextRound = cur.currentRound + 1;
      const nextCombo = (cur.comboIdx + 1) % COMBOS.length;
      timerRef.current.phase = 'work';
      timerRef.current.currentRound = nextRound;
      timerRef.current.comboIdx = nextCombo;
      timerRef.current.timeLeft = cur.workSecs;
      setPhase('work');
      setCurrentRound(nextRound);
      setComboIdx(nextCombo);
      setTimeLeft(cur.workSecs);
    }, 1000);

    return () => window.clearInterval(id);
  }, [running]);

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setTab((prev) => (prev === 'rounds' ? 'kickup' : 'rounds'));
  };

  const applyPreset = (rounds: number, work: number, rest: number) => {
    setRunning(false);
    setTotalRounds(rounds);
    setWorkSecs(work);
    setRestSecs(rest);
    setRoundsDraft(String(rounds));
    setWorkDraft(String(work));
    setRestDraft(String(rest));
    setCurrentRound(1);
    setPhase('work');
    setTimeLeft(work);
    timerRef.current = {
      ...timerRef.current,
      totalRounds: rounds,
      workSecs: work,
      restSecs: rest,
      currentRound: 1,
      phase: 'work',
      timeLeft: work,
    };
  };

  const commitRounds = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setRoundsDraft(String(totalRounds));
      return;
    }
    const clamped = Math.round(clampNumber(parsed, 1, 20, 5));
    setTotalRounds(clamped);
    setRoundsDraft(String(clamped));
    if (currentRound > clamped) {
      setCurrentRound(clamped);
      timerRef.current.currentRound = clamped;
    }
  };

  const commitWork = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setWorkDraft(String(workSecs));
      return;
    }
    const clamped = Math.round(clampNumber(parsed, 20, 600, 180));
    setWorkSecs(clamped);
    setWorkDraft(String(clamped));
    if (!running && phase === 'work') {
      setTimeLeft(clamped);
      timerRef.current.timeLeft = clamped;
    }
  };

  const commitRest = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) {
      setRestDraft(String(restSecs));
      return;
    }
    const clamped = Math.round(clampNumber(parsed, 10, 300, 60));
    setRestSecs(clamped);
    setRestDraft(String(clamped));
    if (!running && phase === 'rest') {
      setTimeLeft(clamped);
      timerRef.current.timeLeft = clamped;
    }
  };

  const toggleBell = () => {
    if (!running) {
      // Cleanly restart if previously finished at 00:00
      if (timeLeft <= 0) {
        setCurrentRound(1);
        setPhase('work');
        setTimeLeft(workSecs);
        timerRef.current = {
          ...timerRef.current,
          currentRound: 1,
          phase: 'work',
          timeLeft: workSecs,
        };
      }
      playBoxingBell(state.settings.soundEnabled);
    }
    setRunning((r) => !r);
  };

  const logSession = (e: React.FormEvent) => {
    e.preventDefault();
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      dojoSessions: [
        {
          id: newId('dojo'),
          date: todayKey,
          style: style.trim() || 'Boxing / Martial Arts',
          rounds: totalRounds,
          roundSeconds: workSecs,
          focus: focus.trim() || 'Drills',
          notes: notes.trim(),
        },
        ...prev.dojoSessions,
      ],
    }));
    setNotes('');
    setShowLogForm(false);
  };

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;
  const kuPct = Math.round((kuDone / Math.max(1, state.kickUpMilestones.length)) * 100);

  return (
    <div className="panel-stack">
      {/* WAI-ARIA Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Dojo sections" onKeyDown={handleTabKeyDown}>
        {DOJO_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.id === 'kickup'
              ? `Kick-Up (${kuDone}/${state.kickUpMilestones.length})`
              : item.label}
          </button>
        ))}
      </div>

      {tab === 'rounds' && (
        <>
          {/* Hero Combat Round Stage */}
          <div className="surface-block field-group" style={{ borderColor: phase === 'work' ? 'var(--b-accent-border)' : 'var(--semantic-ok-border)' }}>
            <div className="surface-row">
              <div className="row" style={{ gap: 8 }}>
                <Swords size={17} color={phase === 'work' ? 'var(--b-accent)' : 'var(--semantic-ok)'} aria-hidden="true" />
                <span style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>
                  Round {currentRound}/{totalRounds}
                </span>
                <span className={`tag ${phase === 'work' ? 'tag-accent' : 'tag-ok'}`}>
                  {phase === 'work' ? 'WORK' : 'REST'}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost"
                aria-label="Test boxing bell"
                title="Test boxing bell"
                onClick={() => playBoxingBell(true)}
              >
                <Volume2 size={16} aria-hidden="true" />
              </button>
            </div>

            <div
              className="mono"
              style={{
                fontSize: 'var(--text-2xl)',
                fontWeight: 700,
                lineHeight: 1.05,
                textAlign: 'center',
                padding: 'var(--sp-2) 0',
                color: phase === 'work' ? 'var(--b-accent-text)' : 'var(--semantic-ok-text)',
              }}
            >
              {mm}:{ss}
            </div>

            {/* Integrated Live Combo Callout (hairline separated, zero nested card!) */}
            <div style={{ paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line-subtle)' }}>
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                {phase === 'work' ? 'Live combo callout' : 'Recovery breath'}
              </div>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--semantic-warn-text)', marginTop: 2 }}>
                {phase === 'work' ? COMBOS[comboIdx] : 'Hands loose — double inhale nose, long exhale'}
              </div>
            </div>

            {/* Single-Row Preset Pills */}
            <div className="grid-3">
              {ROUND_PRESETS.map((pr) => {
                const isSelected = totalRounds === pr.rounds && workSecs === pr.work && restSecs === pr.rest;
                return (
                  <button
                    key={pr.label}
                    type="button"
                    aria-pressed={isSelected}
                    className={`btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => applyPreset(pr.rounds, pr.work, pr.rest)}
                  >
                    {pr.label}
                  </button>
                );
              })}
            </div>

            {/* Non-Snapping Numeric Draft Inputs */}
            <div className="grid-3">
              <label className="field-group">
                <span className="field-label">Rounds</span>
                <input
                  type="number"
                  className="input mono"
                  value={roundsDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRoundsDraft(val);
                    const parsed = parseInt(val, 10);
                    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 20) {
                      setTotalRounds(parsed);
                    }
                  }}
                  onBlur={() => commitRounds(roundsDraft)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Work (s)</span>
                <input
                  type="number"
                  className="input mono"
                  value={workDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setWorkDraft(val);
                    const parsed = parseInt(val, 10);
                    if (Number.isFinite(parsed) && parsed >= 20 && parsed <= 600) {
                      setWorkSecs(parsed);
                      if (!running && phase === 'work') {
                        setTimeLeft(parsed);
                        timerRef.current.timeLeft = parsed;
                      }
                    }
                  }}
                  onBlur={() => commitWork(workDraft)}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Rest (s)</span>
                <input
                  type="number"
                  className="input mono"
                  value={restDraft}
                  onChange={(e) => {
                    const val = e.target.value;
                    setRestDraft(val);
                    const parsed = parseInt(val, 10);
                    if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 300) {
                      setRestSecs(parsed);
                      if (!running && phase === 'rest') {
                        setTimeLeft(parsed);
                        timerRef.current.timeLeft = parsed;
                      }
                    }
                  }}
                  onBlur={() => commitRest(restDraft)}
                />
              </label>
            </div>

            <div className="input-row">
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={toggleBell}>
                {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {running ? 'Pause Bell' : timeLeft === 0 ? 'Restart & Ring Bell' : 'Ring Bell & Start'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label="Reset round timer"
                onClick={() => applyPreset(totalRounds, workSecs, restSecs)}
              >
                <RotateCcw size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Collapsible + Log Session Drawer */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showLogForm}
              onClick={() => setShowLogForm((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Log Training Session</span>
              </span>
              {showLogForm ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showLogForm && (
              <form className="disclosure-body" onSubmit={logSession}>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Style</span>
                    <input
                      className="input"
                      placeholder="Boxing, Muay Thai"
                      value={style}
                      onChange={(e) => setStyle(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Drill Focus</span>
                    <input
                      className="input"
                      placeholder="Footwork, defense"
                      value={focus}
                      onChange={(e) => setFocus(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field-group">
                  <span className="field-label">Form Cues / Notes</span>
                  <input
                    className="input"
                    placeholder="What felt sharp today?"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Log Dojo Session ({totalRounds}×{formatRoundDuration(workSecs)})
                </button>
              </form>
            )}
          </div>

          {/* Immediate Session History */}
          {state.dojoSessions.length === 0 ? (
            <div className="empty-state">
              <Swords size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No dojo rounds logged yet. Ring the bell for 3 crisp shadowboxing rounds.</div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowLogForm(true)}>
                <Plus size={14} aria-hidden="true" /> Log Session
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <span className="field-label">Recent Dojo Sessions</span>
              <div className="hairline-list">
                {state.dojoSessions.map((s) => (
                  <div key={s.id} className="hairline-row">
                    <div className="list-item-main">
                      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <span className="list-item-title">{s.style}</span>
                        <span className="tag tag-accent mono">
                          {s.rounds}×{formatRoundDuration(s.roundSeconds)}
                        </span>
                      </div>
                      <div className="meta-row" style={{ marginTop: 4 }}>
                        <span className="mono" style={{ fontSize: 'var(--text-xs)' }}>{s.date}</span>
                        <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>{s.focus}</span>
                      </div>
                      {s.notes && <div className="list-item-meta">{s.notes}</div>}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete ${s.style} session`}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          dojoSessions: prev.dojoSessions.filter((x) => x.id !== s.id),
                        }))
                      }
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'kickup' && (
        <>
          <div className="surface-block field-group">
            <div className="surface-row">
              <h3 style={{ fontSize: 'var(--text-md)' }}>Kick-Up Progression</h3>
              <span className="mono" style={{ fontWeight: 700, color: 'var(--b-accent-text)' }}>
                {kuPct}%
              </span>
            </div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>
              Practice in short 10 to 15 minute mobility and snap sessions spread across weeks rather than one marathon block.
            </p>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ transform: `scaleX(${kuDone / Math.max(1, state.kickUpMilestones.length)})` }}
              />
            </div>
          </div>

          <div className="panel-section">
            <div className="hairline-list">
              {state.kickUpMilestones.map((m) => (
                <div key={m.id} className="hairline-row" style={{ alignItems: 'center' }}>
                  <button
                    type="button"
                    className="check-hit"
                    aria-label={`Toggle milestone ${m.title}`}
                    onClick={() => {
                      if (!m.done) playWarmChime(state.settings.soundEnabled);
                      updateState((prev) => ({
                        ...prev,
                        kickUpMilestones: prev.kickUpMilestones.map((x) =>
                          x.id === m.id ? { ...x, done: !x.done } : x
                        ),
                      }));
                    }}
                  >
                    <span className={`check-circle ${m.done ? 'checked' : ''}`}>
                      {m.done && <Check size={13} aria-hidden="true" />}
                    </span>
                  </button>
                  <div className="list-item-main">
                    <div className={`list-item-title ${m.done ? 'done' : ''}`}>{m.title}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
