import React, { useEffect, useState } from 'react';
import { Check, Pause, Play, Plus, RotateCcw, Swords, Trash2, Volume2 } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import { clampNumber, newId } from '../../utils/safety';
import { playBoxingBell, playWarmChime, playWarningClapper } from '../../utils/sound';

type DojoTab = 'rounds' | 'kickup';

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
  { label: 'Boxing 5×3m', rounds: 5, work: 180, rest: 60 },
  { label: 'HIIT 8×2m', rounds: 8, work: 120, rest: 30 },
  { label: 'Warmup 3×2m', rounds: 3, work: 120, rest: 45 },
];

export const DojoPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<DojoTab>('rounds');

  const [totalRounds, setTotalRounds] = useState(5);
  const [workSecs, setWorkSecs] = useState(180);
  const [restSecs, setRestSecs] = useState(60);
  const [currentRound, setCurrentRound] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [timeLeft, setTimeLeft] = useState(180);
  const [running, setRunning] = useState(false);
  const [comboIdx, setComboIdx] = useState(0);

  const [style, setStyle] = useState('Shadowboxing');
  const [focus, setFocus] = useState('Jab-cross footwork, head movement');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev === 11 && phase === 'work') {
          playWarningClapper(state.settings.soundEnabled);
        }
        if (prev > 1) {
          if (phase === 'work' && prev % 12 === 0) {
            setComboIdx((c) => (c + 1) % COMBOS.length);
          }
          return prev - 1;
        }
        playBoxingBell(state.settings.soundEnabled);
        if (phase === 'work') {
          if (currentRound >= totalRounds) {
            setRunning(false);
            return 0;
          }
          setPhase('rest');
          return restSecs;
        }
        setPhase('work');
        setCurrentRound((r) => r + 1);
        setComboIdx((c) => (c + 1) % COMBOS.length);
        return workSecs;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase, currentRound, totalRounds, workSecs, restSecs, state.settings.soundEnabled]);

  const applyPreset = (rounds: number, work: number, rest: number) => {
    setRunning(false);
    setTotalRounds(rounds);
    setWorkSecs(work);
    setRestSecs(rest);
    setCurrentRound(1);
    setPhase('work');
    setTimeLeft(work);
  };

  const toggleBell = () => {
    if (!running) {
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
  };

  const mm = String(Math.floor(timeLeft / 60)).padStart(2, '0');
  const ss = String(timeLeft % 60).padStart(2, '0');
  const kuDone = state.kickUpMilestones.filter((m) => m.done).length;

  return (
    <>
      <div className="tabs-row" role="tablist" aria-label="Dojo sections">
        <button type="button" className={`tab-btn ${tab === 'rounds' ? 'active' : ''}`} onClick={() => setTab('rounds')}>
          Combat Rounds
        </button>
        <button type="button" className={`tab-btn ${tab === 'kickup' ? 'active' : ''}`} onClick={() => setTab('kickup')}>
          Kick-Up ({kuDone}/{state.kickUpMilestones.length})
        </button>
      </div>

      {tab === 'rounds' && (
        <>
          <div className="surface-block field-group">
            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Swords size={17} color="var(--rust-text)" />
                <h3 style={{ fontSize: 16 }}>
                  Round {currentRound}/{totalRounds} · {phase === 'work' ? 'WORK' : 'REST'}
                </h3>
              </div>
              <span
                className="mono"
                style={{
                  fontSize: 30,
                  fontWeight: 700,
                  color: phase === 'work' ? 'var(--ember-text)' : 'var(--sage-text)',
                }}
              >
                {mm}:{ss}
              </span>
            </div>

            {/* Live Combo Caller */}
            <div className="list-item" style={{ alignItems: 'center' }}>
              <div>
                <div className="list-item-meta" style={{ marginTop: 0 }}>
                  {phase === 'work' ? 'Live combo callout' : 'Breathe — Physiological Sigh recovery'}
                </div>
                <div className="list-item-title" style={{ color: 'var(--brass-text)', marginTop: 2 }}>
                  {phase === 'work' ? COMBOS[comboIdx] : 'Hands loose · Double inhale nose → long exhale'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                title="Test gym bell"
                onClick={() => playBoxingBell(true)}
              >
                <Volume2 size={15} />
              </button>
            </div>

            <div className="tag-row">
              {ROUND_PRESETS.map((pr) => (
                <button
                  key={pr.label}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => applyPreset(pr.rounds, pr.work, pr.rest)}
                >
                  {pr.label}
                </button>
              ))}
            </div>

            <div className="input-grid-3">
              <label className="field-group">
                <span className="field-label">Rounds</span>
                <input
                  type="number"
                  className="input mono"
                  value={totalRounds}
                  onChange={(e) => setTotalRounds(Math.round(clampNumber(parseInt(e.target.value, 10), 1, 20, 5)))}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Work (sec)</span>
                <input
                  type="number"
                  className="input mono"
                  value={workSecs}
                  onChange={(e) => {
                    const v = Math.round(clampNumber(parseInt(e.target.value, 10), 20, 600, 180));
                    setWorkSecs(v);
                    if (!running) setTimeLeft(v);
                  }}
                />
              </label>
              <label className="field-group">
                <span className="field-label">Rest (sec)</span>
                <input
                  type="number"
                  className="input mono"
                  value={restSecs}
                  onChange={(e) => setRestSecs(Math.round(clampNumber(parseInt(e.target.value, 10), 10, 300, 60)))}
                />
              </label>
            </div>

            <div className="input-row">
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={toggleBell}>
                {running ? <Pause size={16} /> : <Play size={16} />}
                {running ? 'Pause Bell' : 'Ring Bell & Start'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label="Reset round timer"
                onClick={() => applyPreset(totalRounds, workSecs, restSecs)}
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </div>

          <form className="surface-block field-group" onSubmit={logSession}>
            <div className="section-label">Log training session</div>
            <div className="input-grid-2">
              <input
                className="input"
                placeholder="Style (Boxing, Muay Thai...)"
                value={style}
                onChange={(e) => setStyle(e.target.value)}
              />
              <input
                className="input"
                placeholder="Drill focus"
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
              />
            </div>
            <input
              className="input"
              placeholder="Form cues / what felt sharp..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary">
              <Plus size={15} /> Log Dojo Session
            </button>
          </form>

          <div className="list-stack">
            {state.dojoSessions.length === 0 ? (
              <div className="empty-state">No dojo rounds logged yet. Ring the bell for 3 shadowboxing rounds.</div>
            ) : (
              state.dojoSessions.map((s) => (
                <div key={s.id} className="list-item">
                  <div className="list-item-main">
                    <div className="list-item-title">
                      {s.style} · {s.rounds}×{Math.round(s.roundSeconds / 60)}m
                    </div>
                    <div className="list-item-meta">
                      {s.date} · {s.focus}
                    </div>
                    {s.notes && <div className="list-item-meta">{s.notes}</div>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Delete dojo session"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        dojoSessions: prev.dojoSessions.filter((x) => x.id !== s.id),
                      }))
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {tab === 'kickup' && (
        <div className="field-group">
          <div className="surface-block field-group">
            <div className="surface-row">
              <h3 style={{ fontSize: 16 }}>Kick-Up Progression</h3>
              <span className="mono" style={{ color: 'var(--brass-text)' }}>
                {Math.round((kuDone / Math.max(1, state.kickUpMilestones.length)) * 100)}%
              </span>
            </div>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
              Practice in short 10–15 minute mobility & snap sessions spread across weeks rather than one marathon block.
            </p>
            <div className="progress-track">
              <div
                className="progress-fill brass"
                style={{ transform: `scaleX(${kuDone / Math.max(1, state.kickUpMilestones.length)})` }}
              />
            </div>
          </div>

          <div className="list-stack">
            {state.kickUpMilestones.map((m) => (
              <div key={m.id} className="list-item">
                <button
                  type="button"
                  aria-label={`Toggle milestone ${m.title}`}
                  className={`check-circle ${m.done ? 'checked' : ''}`}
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
                  {m.done && <Check size={14} />}
                </button>
                <div className="list-item-main">
                  <div className={`list-item-title ${m.done ? 'done' : ''}`}>{m.title}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
};
