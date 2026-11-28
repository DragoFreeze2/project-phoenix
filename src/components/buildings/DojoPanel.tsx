import React, { useEffect, useState } from 'react';
import { Check, Pause, Play, Plus, RotateCcw, Swords, Trash2 } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import { clampNumber, newId } from '../../utils/safety';

type DojoTab = 'rounds' | 'kickup';

export const DojoPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<DojoTab>('rounds');

  // Combat Round Timer
  const [totalRounds, setTotalRounds] = useState(5);
  const [workSecs, setWorkSecs] = useState(180);
  const [restSecs, setRestSecs] = useState(60);
  const [currentRound, setCurrentRound] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest'>('work');
  const [timeLeft, setTimeLeft] = useState(180);
  const [running, setRunning] = useState(false);

  // Session Log Form
  const [style, setStyle] = useState('Shadowboxing');
  const [focus, setFocus] = useState('Jab-cross footwork, head movement');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev > 1) return prev - 1;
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
        return workSecs;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase, currentRound, totalRounds, workSecs, restSecs]);

  const resetTimer = (w = workSecs) => {
    setRunning(false);
    setPhase('work');
    setCurrentRound(1);
    setTimeLeft(w);
  };

  const logSession = (e: React.FormEvent) => {
    e.preventDefault();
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
              <span className="mono" style={{ fontSize: 28, fontWeight: 700, color: phase === 'work' ? 'var(--ember-text)' : 'var(--sage-text)' }}>
                {mm}:{ss}
              </span>
            </div>

            <div className="input-grid-3">
              <label className="field-group">
                <span className="field-label">Rounds</span>
                <input
                  type="number"
                  className="input mono"
                  value={totalRounds}
                  onChange={(e) => {
                    const v = Math.round(clampNumber(parseInt(e.target.value, 10), 1, 20, 5));
                    setTotalRounds(v);
                  }}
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
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => setRunning((r) => !r)}>
                {running ? <Pause size={16} /> : <Play size={16} />}
                {running ? 'Pause Bell' : 'Start Round'}
              </button>
              <button type="button" className="btn btn-secondary" aria-label="Reset round timer" onClick={() => resetTimer()}>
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
              <div className="empty-state">No dojo rounds logged yet. Run 3 shadowboxing rounds to break the ice.</div>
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
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      kickUpMilestones: prev.kickUpMilestones.map((x) =>
                        x.id === m.id ? { ...x, done: !x.done } : x
                      ),
                    }))
                  }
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
