import React, { useEffect, useState } from 'react';
import { Check, Flame, Pause, Play, Plus, RotateCcw, Square, Trash2, Wind, X } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { BuildingId } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type TownTab = 'promises' | 'habits' | 'skills' | 'tools';

function getLast7Days(todayKey: string): string[] {
  const days: string[] = [];
  const base = new Date(`${todayKey}T12:00:00`);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    days.push(`${y}-${m}-${day}`);
  }
  return days;
}

function calcStreak(dates: string[], todayKey: string): number {
  const set = new Set(dates);
  let streak = 0;
  const cursor = new Date(`${todayKey}T12:00:00`);
  if (!set.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
  while (true) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    if (!set.has(`${y}-${m}-${d}`)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export const TownHallPanel: React.FC = () => {
  const { state, todayKey, updateState, phoenixScore } = usePhoenix();
  const [tab, setTab] = useState<TownTab>('promises');

  const [promiseText, setPromiseText] = useState('');
  const [promiseCat, setPromiseCat] = useState<BuildingId>('townhall');
  const [habitName, setHabitName] = useState('');
  const [skillFilter, setSkillFilter] = useState<'all' | 'restaurant' | 'personal'>('all');

  // Live skill stopwatch
  const [activeSkillId, setActiveSkillId] = useState<string | null>(null);
  const [skillElapsedSec, setSkillElapsedSec] = useState(0);

  // Breathing Pacer
  const [breathMode, setBreathMode] = useState<'sigh' | 'box'>('sigh');
  const [breathActive, setBreathActive] = useState(false);
  const [breathTick, setBreathTick] = useState(0);

  // Ultradian Focus Timer
  const [focusPresetMin, setFocusPresetMin] = useState(45);
  const [focusLeftSec, setFocusLeftSec] = useState(45 * 60);
  const [focusRunning, setFocusRunning] = useState(false);

  useEffect(() => {
    if (!activeSkillId) return;
    const id = window.setInterval(() => setSkillElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [activeSkillId]);

  useEffect(() => {
    if (!breathActive) return;
    const id = window.setInterval(() => setBreathTick((t) => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [breathActive]);

  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusLeftSec((prev) => {
        if (prev <= 1) {
          playWarmChime(state.settings.soundEnabled);
          setFocusRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, state.settings.soundEnabled]);

  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  const keptCount = todayPromises.filter((p) => p.status === 'kept').length;
  const last7 = getLast7Days(todayKey);
  const reflection = state.reflections[todayKey] ?? {
    date: todayKey,
    wins: '',
    slipped: '',
    tomorrowFocus: '',
  };

  const addPromise = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promiseText.trim();
    if (!clean) return;
    updateState((prev) => ({
      ...prev,
      promises: [
        { id: newId('prom'), date: todayKey, text: clean, status: 'pending', category: promiseCat },
        ...prev.promises,
      ],
    }));
    setPromiseText('');
  };

  const setPromiseStatus = (id: string, status: 'pending' | 'kept' | 'missed') => {
    if (status === 'kept') playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      promises: prev.promises.map((p) => (p.id === id ? { ...p, status } : p)),
    }));
  };

  const deletePromise = (id: string) => {
    updateState((prev) => ({
      ...prev,
      promises: prev.promises.filter((p) => p.id !== id),
    }));
  };

  const updateReflection = (field: 'wins' | 'slipped' | 'tomorrowFocus', val: string) => {
    updateState((prev) => ({
      ...prev,
      reflections: {
        ...prev.reflections,
        [todayKey]: {
          date: todayKey,
          wins: prev.reflections[todayKey]?.wins ?? '',
          slipped: prev.reflections[todayKey]?.slipped ?? '',
          tomorrowFocus: prev.reflections[todayKey]?.tomorrowFocus ?? '',
          [field]: val,
        },
      },
    }));
  };

  const toggleHabitToday = (id: string) => {
    const hab = state.habits.find((h) => h.id === id);
    if (hab && !hab.completedDates.includes(todayKey)) playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      habits: prev.habits.map((h) => {
        if (h.id !== id) return h;
        const exists = h.completedDates.includes(todayKey);
        return {
          ...h,
          completedDates: exists
            ? h.completedDates.filter((d) => d !== todayKey)
            : [...h.completedDates, todayKey],
        };
      }),
    }));
  };

  const addHabit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = habitName.trim();
    if (!clean) return;
    updateState((prev) => ({
      ...prev,
      habits: [...prev.habits, { id: newId('hab'), name: clean, building: 'townhall', completedDates: [] }],
    }));
    setHabitName('');
  };

  const logSkillMinutes = (id: string, deltaMin: number) => {
    if (deltaMin > 0) playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      skills: prev.skills.map((s) =>
        s.id === id
          ? { ...s, loggedMinutes: Math.max(0, s.loggedMinutes + deltaMin), lastPracticed: todayKey }
          : s
      ),
    }));
  };

  const stopAndLogSkill = () => {
    if (!activeSkillId) return;
    const mins = Math.max(1, Math.round(skillElapsedSec / 60));
    logSkillMinutes(activeSkillId, mins);
    setActiveSkillId(null);
    setSkillElapsedSec(0);
  };

  const breathCycle =
    breathMode === 'sigh'
      ? [
          { label: 'Inhale (Nose)', secs: 3, scale: 1.18 },
          { label: 'Top-Up Sip', secs: 1, scale: 1.3 },
          { label: 'Long Exhale', secs: 6, scale: 0.85 },
        ]
      : [
          { label: 'Inhale', secs: 4, scale: 1.24 },
          { label: 'Hold Full', secs: 4, scale: 1.24 },
          { label: 'Exhale', secs: 4, scale: 0.86 },
          { label: 'Hold Empty', secs: 4, scale: 0.86 },
        ];
  const cycleTotal = breathCycle.reduce((s, p) => s + p.secs, 0);
  let modSec = breathTick % cycleTotal;
  let activePhase = breathCycle[0];
  let phaseCountdown = activePhase.secs;
  for (const ph of breathCycle) {
    if (modSec < ph.secs) {
      activePhase = ph;
      phaseCountdown = ph.secs - modSec;
      break;
    }
    modSec -= ph.secs;
  }

  const filteredSkills = state.skills.filter((s) => (skillFilter === 'all' ? true : s.track === skillFilter));
  const focusMinStr = String(Math.floor(focusLeftSec / 60)).padStart(2, '0');
  const focusSecStr = String(focusLeftSec % 60).padStart(2, '0');

  return (
    <>
      <div className="stat-strip">
        <div className="stat-cell">
          <div className="stat-label">Phoenix Flame</div>
          <div className="stat-value">{phoenixScore}%</div>
          <div className="stat-sub">City momentum</div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">Promises</div>
          <div className="stat-value">
            {keptCount}/{todayPromises.length}
          </div>
          <div className="stat-sub">Kept today</div>
        </div>
        <div className="stat-cell">
          <div className="stat-label">Skills Tracked</div>
          <div className="stat-value">{state.skills.length}</div>
          <div className="stat-sub">
            {(state.skills.reduce((a, s) => a + s.loggedMinutes, 0) / 60).toFixed(1)}h logged
          </div>
        </div>
      </div>

      <div className="tabs-row" role="tablist" aria-label="Town Hall sections">
        <button type="button" className={`tab-btn ${tab === 'promises' ? 'active' : ''}`} onClick={() => setTab('promises')}>
          Promises
        </button>
        <button type="button" className={`tab-btn ${tab === 'habits' ? 'active' : ''}`} onClick={() => setTab('habits')}>
          Habits
        </button>
        <button type="button" className={`tab-btn ${tab === 'skills' ? 'active' : ''}`} onClick={() => setTab('skills')}>
          10 Skills
        </button>
        <button type="button" className={`tab-btn ${tab === 'tools' ? 'active' : ''}`} onClick={() => setTab('tools')}>
          Focus Tools
        </button>
      </div>

      {tab === 'promises' && (
        <>
          <form className="surface-block field-group" onSubmit={addPromise}>
            <div className="section-label">Make a promise to yourself today</div>
            <input
              className="input"
              placeholder="e.g. Finish 25m voice drill before Maghrib..."
              value={promiseText}
              onChange={(e) => setPromiseText(e.target.value)}
            />
            <div className="input-row">
              <select
                className="select"
                aria-label="Promise building category"
                value={promiseCat}
                onChange={(e) => setPromiseCat(e.target.value as BuildingId)}
              >
                <option value="townhall">Town Hall</option>
                <option value="masjid">Masjid</option>
                <option value="gym">Gym</option>
                <option value="kitchen">Kitchen</option>
                <option value="restaurant">Restaurant HQ</option>
                <option value="datacenter">Data Center</option>
                <option value="dojo">Dojo</option>
              </select>
              <button type="submit" className="btn btn-primary" style={{ flexShrink: 0 }}>
                <Plus size={16} /> Add
              </button>
            </div>
          </form>

          <div className="list-stack">
            {todayPromises.length === 0 ? (
              <div className="empty-state">No promises set for today yet. Add 2 to 4 concrete ones you will keep.</div>
            ) : (
              todayPromises.map((p) => (
                <div key={p.id} className="list-item">
                  <button
                    type="button"
                    aria-label={p.status === 'kept' ? 'Mark promise pending' : 'Mark promise kept'}
                    className={`check-circle ${p.status === 'kept' ? 'checked' : p.status === 'missed' ? 'missed' : ''}`}
                    onClick={() => setPromiseStatus(p.id, p.status === 'kept' ? 'pending' : 'kept')}
                  >
                    {p.status === 'kept' && <Check size={14} />}
                    {p.status === 'missed' && <X size={14} />}
                  </button>
                  <div className="list-item-main">
                    <div className={`list-item-title ${p.status === 'kept' ? 'done' : ''}`}>{p.text}</div>
                    <div className="list-item-meta">
                      {p.category} — {p.status === 'kept' ? 'Kept' : p.status === 'missed' ? 'Missed' : 'In progress'}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      title="Mark honestly missed"
                      onClick={() => setPromiseStatus(p.id, p.status === 'missed' ? 'pending' : 'missed')}
                    >
                      Missed
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" aria-label="Delete promise" onClick={() => deletePromise(p.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="surface-block field-group">
            <div className="section-label">Honest end-of-day log ({todayKey})</div>
            <label className="field-group">
              <span className="field-label">What I followed through on</span>
              <textarea className="textarea" placeholder="Even small wins count..." value={reflection.wins} onChange={(e) => updateReflection('wins', e.target.value)} />
            </label>
            <label className="field-group">
              <span className="field-label">Where I slacked or broke a promise</span>
              <textarea className="textarea" placeholder="Be direct with yourself, no excuses..." value={reflection.slipped} onChange={(e) => updateReflection('slipped', e.target.value)} />
            </label>
            <label className="field-group">
              <span className="field-label">Tomorrow’s #1 non-negotiable</span>
              <input className="input" placeholder="One thing that makes tomorrow a win" value={reflection.tomorrowFocus} onChange={(e) => updateReflection('tomorrowFocus', e.target.value)} />
            </label>
          </div>
        </>
      )}

      {tab === 'habits' && (
        <>
          <form className="input-row" onSubmit={addHabit}>
            <input className="input" placeholder="New daily habit..." value={habitName} onChange={(e) => setHabitName(e.target.value)} />
            <button type="submit" className="btn btn-primary" style={{ flexShrink: 0 }}>
              <Plus size={16} /> Add
            </button>
          </form>

          <div className="list-stack">
            {state.habits.map((h) => {
              const doneToday = h.completedDates.includes(todayKey);
              const streak = calcStreak(h.completedDates, todayKey);
              return (
                <div key={h.id} className="list-item">
                  <button
                    type="button"
                    aria-label={`Toggle ${h.name}`}
                    className={`check-circle ${doneToday ? 'checked' : ''}`}
                    onClick={() => toggleHabitToday(h.id)}
                  >
                    {doneToday && <Check size={14} />}
                  </button>
                  <div className="list-item-main">
                    <div className={`list-item-title ${doneToday ? 'done' : ''}`}>{h.name}</div>
                    <div className="list-item-meta">
                      Streak: <span className="mono">{streak}d</span> · Total: <span className="mono">{h.completedDates.length}</span>
                    </div>
                    {/* 7-Day Visual Habit Consistency Strip */}
                    <div style={{ display: 'flex', gap: 5, marginTop: 7 }} aria-label="Last 7 days completion">
                      {last7.map((d) => {
                        const hit = h.completedDates.includes(d);
                        return (
                          <span
                            key={d}
                            title={`${d}: ${hit ? 'Done' : 'Missed'}`}
                            style={{
                              width: 14,
                              height: 6,
                              borderRadius: 3,
                              background: hit ? 'var(--sage)' : 'var(--bg-track)',
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Delete ${h.name}`}
                    onClick={() =>
                      updateState((prev) => ({ ...prev, habits: prev.habits.filter((x) => x.id !== h.id) }))
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'skills' && (
        <>
          {activeSkillId && (
            <div className="surface-block surface-row">
              <div>
                <div className="list-item-meta" style={{ marginTop: 0 }}>
                  Live session · {state.skills.find((s) => s.id === activeSkillId)?.name}
                </div>
                <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--ember-text)' }}>
                  {String(Math.floor(skillElapsedSec / 60)).padStart(2, '0')}:
                  {String(skillElapsedSec % 60).padStart(2, '0')}
                </div>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={stopAndLogSkill}>
                <Square size={14} /> Stop & Log
              </button>
            </div>
          )}

          <div className="tag-row">
            {(['all', 'restaurant', 'personal'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn-sm ${skillFilter === f ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSkillFilter(f)}
              >
                {f === 'all' ? 'All 10 Skills' : f === 'restaurant' ? 'Restaurant Track (2)' : 'Personal Track (8)'}
              </button>
            ))}
          </div>

          <div className="list-stack">
            {filteredSkills.map((sk) => {
              const hrs = sk.loggedMinutes / 60;
              const pct = Math.min(1, hrs / Math.max(1, sk.targetHours));
              const isTiming = activeSkillId === sk.id;
              return (
                <div key={sk.id} className="surface-block field-group">
                  <div className="surface-row">
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ fontSize: 15.5 }}>{sk.name}</h3>
                      <div className="list-item-meta">
                        {sk.track === 'restaurant' ? 'Ember Smoke & Flavor' : 'Personal'} · Cap {sk.dailyCapMinutes}m/day
                      </div>
                    </div>
                    <div className="mono" style={{ fontSize: 13.5, color: 'var(--brass-text)', flexShrink: 0 }}>
                      {hrs.toFixed(1)} / {sk.targetHours}h
                    </div>
                  </div>

                  <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{sk.summary}</p>

                  <div className="progress-track">
                    <div
                      className={`progress-fill ${sk.track === 'restaurant' ? '' : 'brass'}`}
                      style={{ transform: `scaleX(${pct})` }}
                    />
                  </div>

                  <div className="tag-row">
                    {sk.subtopics.map((st) => (
                      <span key={st} className="tag">
                        {st}
                      </span>
                    ))}
                  </div>

                  <div className="input-row" style={{ flexWrap: 'wrap' }}>
                    {!isTiming ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setActiveSkillId(sk.id);
                          setSkillElapsedSec(0);
                        }}
                      >
                        <Play size={13} /> Start Timer
                      </button>
                    ) : (
                      <button type="button" className="btn btn-danger btn-sm" onClick={stopAndLogSkill}>
                        <Square size={13} /> Log Session
                      </button>
                    )}
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMinutes(sk.id, 15)}>
                      +15m
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMinutes(sk.id, 30)}>
                      +30m
                    </button>
                    {sk.dailyCapMinutes >= 60 && (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMinutes(sk.id, 60)}>
                        +1h
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'tools' && (
        <>
          <div className="surface-block field-group">
            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Wind size={18} color="var(--ember)" />
                <h3 style={{ fontSize: 16 }}>Composure Breathing Pacer</h3>
              </div>
              <div className="input-row">
                <button
                  type="button"
                  className={`btn btn-sm ${breathMode === 'sigh' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setBreathMode('sigh');
                    setBreathTick(0);
                  }}
                >
                  Phys. Sigh
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${breathMode === 'box' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setBreathMode('box');
                    setBreathTick(0);
                  }}
                >
                  Box 4-4-4-4
                </button>
              </div>
            </div>

            <div className="breathing-stage">
              <div
                className="breathing-orb"
                style={{ transform: `scale(${breathActive ? activePhase.scale : 1})` }}
              >
                {breathActive ? `${phaseCountdown}s` : 'Ready'}
              </div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>
                {breathActive ? activePhase.label : breathMode === 'sigh' ? 'Double inhale nose → long exhale' : 'Inhale 4 · Hold 4 · Exhale 4 · Hold 4'}
              </div>
              <button
                type="button"
                className={`btn ${breathActive ? 'btn-secondary' : 'btn-primary'}`}
                onClick={() => {
                  setBreathActive((v) => !v);
                  if (!breathActive) setBreathTick(0);
                }}
              >
                {breathActive ? <Pause size={16} /> : <Play size={16} />}
                {breathActive ? 'Pause Pacer' : 'Start Pacer'}
              </button>
            </div>
          </div>

          <div className="surface-block field-group">
            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Flame size={18} color="var(--brass)" />
                <h3 style={{ fontSize: 16 }}>Ultradian Deep Work Timer</h3>
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 600 }}>
                {focusMinStr}:{focusSecStr}
              </div>
            </div>
            <div className="tag-row">
              {[25, 45, 90].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${focusPresetMin === m ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusPresetMin(m);
                    setFocusLeftSec(m * 60);
                  }}
                >
                  {m} min
                </button>
              ))}
            </div>
            <div className="input-row">
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => setFocusRunning((r) => !r)}>
                {focusRunning ? <Pause size={16} /> : <Play size={16} />}
                {focusRunning ? 'Pause' : 'Start Focus Block'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label="Reset focus timer"
                onClick={() => {
                  setFocusRunning(false);
                  setFocusLeftSec(focusPresetMin * 60);
                }}
              >
                <RotateCcw size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
};
