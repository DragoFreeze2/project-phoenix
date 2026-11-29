import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Flame,
  ListChecks,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { BuildingId } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type TownTab = 'promises' | 'habits' | 'skills' | 'tools';

const TOWN_TABS: Array<{ id: TownTab; label: string }> = [
  { id: 'promises', label: 'Promises' },
  { id: 'habits', label: 'Habits' },
  { id: 'skills', label: '10 Skills' },
  { id: 'tools', label: 'Focus Tools' },
];

const BUILDING_LABELS: Record<BuildingId, string> = {
  townhall: 'Town Hall',
  masjid: 'Masjid',
  gym: 'Iron Loft Gym',
  kitchen: 'Kitchen',
  restaurant: 'ESF HQ',
  datacenter: 'Data Center',
  dojo: 'Dojo',
};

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
  const [showReflection, setShowReflection] = useState(false);

  const [habitName, setHabitName] = useState('');
  const [skillFilter, setSkillFilter] = useState<'all' | 'restaurant' | 'personal'>('all');
  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);

  const promiseInputRef = useRef<HTMLInputElement | null>(null);
  const habitInputRef = useRef<HTMLInputElement | null>(null);

  // Live skill stopwatch
  const [activeSkillId, setActiveSkillId] = useState<string | null>(null);
  const [skillElapsedSec, setSkillElapsedSec] = useState(0);

  // Breathing Pacer
  const [breathMode, setBreathMode] = useState<'sigh' | 'box'>('sigh');
  const [breathActive, setBreathActive] = useState(false);
  const [breathTick, setBreathTick] = useState(0);

  // Ultradian Focus Timer (StrictMode-safe ref-backed countdown)
  const [focusPresetMin, setFocusPresetMin] = useState(45);
  const [focusLeftSec, setFocusLeftSec] = useState(45 * 60);
  const [focusRunning, setFocusRunning] = useState(false);
  const focusLeftRef = useRef(focusLeftSec);
  const soundEnabledRef = useRef(state.settings.soundEnabled);

  useEffect(() => {
    focusLeftRef.current = focusLeftSec;
  }, [focusLeftSec]);

  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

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
      const next = focusLeftRef.current - 1;
      if (next <= 0) {
        focusLeftRef.current = 0;
        setFocusLeftSec(0);
        setFocusRunning(false);
        playWarmChime(soundEnabledRef.current);
      } else {
        focusLeftRef.current = next;
        setFocusLeftSec(next);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning]);

  const todayPromises = state.promises.filter((p) => p.date === todayKey);
  const keptCount = todayPromises.filter((p) => p.status === 'kept').length;
  const totalSkillHours = state.skills.reduce((a, s) => a + s.loggedMinutes, 0) / 60;
  const last7 = getLast7Days(todayKey);

  const reflection = state.reflections[todayKey] ?? {
    date: todayKey,
    wins: '',
    slipped: '',
    tomorrowFocus: '',
  };
  const reflectionFilledToday = Boolean(
    reflection.wins.trim() || reflection.slipped.trim() || reflection.tomorrowFocus.trim()
  );
  const pastReflections = Object.values(state.reflections)
    .filter((r) => r.date !== todayKey && Boolean(r.wins.trim() || r.slipped.trim() || r.tomorrowFocus.trim()))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = TOWN_TABS.findIndex((t) => t.id === tab);
    const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % TOWN_TABS.length : (idx - 1 + TOWN_TABS.length) % TOWN_TABS.length;
    setTab(TOWN_TABS[nextIdx].id);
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

  const cancelSkillTimer = () => {
    setActiveSkillId(null);
    setSkillElapsedSec(0);
  };

  const toggleFocusTimer = () => {
    if (!focusRunning && focusLeftSec === 0) {
      const fullSec = focusPresetMin * 60;
      focusLeftRef.current = fullSec;
      setFocusLeftSec(fullSec);
    }
    setFocusRunning((r) => !r);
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

  const esfSkillCount = state.skills.filter((s) => s.track === 'restaurant').length;
  const personalSkillCount = state.skills.filter((s) => s.track === 'personal').length;
  const filteredSkills = state.skills.filter((s) => (skillFilter === 'all' ? true : s.track === skillFilter));
  const focusMinStr = String(Math.floor(focusLeftSec / 60)).padStart(2, '0');
  const focusSecStr = String(focusLeftSec % 60).padStart(2, '0');
  const activeSkillObj = activeSkillId ? state.skills.find((s) => s.id === activeSkillId) : null;

  return (
    <div className="panel-stack">
      {/* Sleek Inline Momentum Strip */}
      <div className="momentum-strip">
        <div className="row" style={{ flex: '1 1 130px', minWidth: 0 }}>
          <Flame size={16} color="var(--b-accent)" style={{ flexShrink: 0 }} aria-hidden="true" />
          <span className="mono" style={{ fontSize: 'var(--text-sm)', fontWeight: 700, color: 'var(--b-accent-text)' }}>
            {phoenixScore}%
          </span>
          <div className="progress-track" style={{ flex: 1, minWidth: 56 }}>
            <div className="progress-fill" style={{ transform: `scaleX(${Math.min(1, phoenixScore / 100)})` }} />
          </div>
        </div>
        <div className="meta-row">
          <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-primary)' }}>
            {keptCount}/{todayPromises.length} promises
          </span>
          <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
            {totalSkillHours.toFixed(1)}h skills
          </span>
        </div>
      </div>

      {/* WAI-ARIA Tablist */}
      <div className="tab-bar" role="tablist" aria-label="Town Hall sections" onKeyDown={handleTabKeyDown}>
        {TOWN_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'promises' && (
        <>
          {/* Compact Inline Quick-Add Promise Bar */}
          <form className="panel-section" style={{ gap: 'var(--sp-2)', padding: 'var(--sp-3)' }} onSubmit={addPromise}>
            <div className="input-row">
              <input
                ref={promiseInputRef}
                className="input"
                aria-label="New daily promise"
                placeholder="Add a concrete promise for today..."
                value={promiseText}
                onChange={(e) => setPromiseText(e.target.value)}
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={15} aria-hidden="true" /> Add
              </button>
            </div>
            <div className="row-between">
              <label className="field-label" htmlFor="promise-cat-select">
                District
              </label>
              <select
                id="promise-cat-select"
                className="select"
                style={{ width: 'auto', minHeight: 40, padding: '6px 10px', fontSize: 'var(--text-sm)' }}
                value={promiseCat}
                onChange={(e) => setPromiseCat(e.target.value as BuildingId)}
              >
                {(Object.keys(BUILDING_LABELS) as BuildingId[]).map((bId) => (
                  <option key={bId} value={bId}>
                    {BUILDING_LABELS[bId]}
                  </option>
                ))}
              </select>
            </div>
          </form>

          {/* Promises Hairline List */}
          {todayPromises.length === 0 ? (
            <div className="empty-state">
              <Flame size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No promises set for today yet. Pick 2 to 4 concrete ones you will keep.</div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => promiseInputRef.current?.focus()}
              >
                <Plus size={14} aria-hidden="true" /> Write First Promise
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <div className="hairline-list">
                {todayPromises.map((p) => (
                  <div key={p.id} className="hairline-row">
                    <button
                      type="button"
                      className="check-hit"
                      aria-label={p.status === 'kept' ? `Mark "${p.text}" pending` : `Mark "${p.text}" kept`}
                      onClick={() => setPromiseStatus(p.id, p.status === 'kept' ? 'pending' : 'kept')}
                    >
                      <span className={`check-circle ${p.status === 'kept' ? 'checked' : p.status === 'missed' ? 'missed' : ''}`}>
                        {p.status === 'kept' && <Check size={13} aria-hidden="true" />}
                        {p.status === 'missed' && <X size={13} aria-hidden="true" />}
                      </span>
                    </button>
                    <div className="list-item-main">
                      <div className={`list-item-title ${p.status === 'kept' ? 'done' : ''}`}>{p.text}</div>
                      <div className="meta-row" style={{ marginTop: 4 }}>
                        <span className="tag">{BUILDING_LABELS[p.category] ?? p.category}</span>
                        <span
                          className={`tag ${
                            p.status === 'kept' ? 'tag-ok' : p.status === 'missed' ? 'tag-danger' : 'tag-accent'
                          }`}
                        >
                          {p.status === 'kept' ? 'Kept' : p.status === 'missed' ? 'Missed' : 'In Progress'}
                        </span>
                      </div>
                    </div>
                    <div className="row" style={{ gap: 2, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-pressed={p.status === 'missed'}
                        title="Mark honestly missed"
                        onClick={() => setPromiseStatus(p.id, p.status === 'missed' ? 'pending' : 'missed')}
                      >
                        Missed
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete promise ${p.text}`}
                        onClick={() => deletePromise(p.id)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Collapsible End-of-Day Honest Reflection Accordion */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showReflection}
              onClick={() => setShowReflection((v) => !v)}
            >
              <span className="row">
                <BookOpen size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>End-of-Day Honest Log</span>
              </span>
              <span className="row">
                <span className={`tag ${reflectionFilledToday ? 'tag-ok' : ''}`}>
                  {reflectionFilledToday ? 'Filled' : 'Open'}
                </span>
                {showReflection ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
              </span>
            </button>

            {showReflection && (
              <div className="disclosure-body">
                <div className="meta-row">
                  <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                    Log date: {todayKey}
                  </span>
                </div>
                <label className="field-group">
                  <span className="field-label">What I followed through on</span>
                  <textarea
                    className="textarea"
                    placeholder="Even small wins count..."
                    value={reflection.wins}
                    onChange={(e) => updateReflection('wins', e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Where I slacked or broke a promise</span>
                  <textarea
                    className="textarea"
                    placeholder="Be direct with yourself, no excuses..."
                    value={reflection.slipped}
                    onChange={(e) => updateReflection('slipped', e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Tomorrow’s #1 non-negotiable</span>
                  <input
                    className="input"
                    placeholder="One thing that makes tomorrow a win"
                    value={reflection.tomorrowFocus}
                    onChange={(e) => updateReflection('tomorrowFocus', e.target.value)}
                  />
                </label>

                {pastReflections.length > 0 && (
                  <div className="field-group" style={{ paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--line-subtle)' }}>
                    <span className="field-label">Recent Past Reflections</span>
                    <div className="hairline-list">
                      {pastReflections.map((r) => (
                        <div key={r.date} className="hairline-row" style={{ flexDirection: 'column', gap: 4 }}>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--b-accent-text)' }}>
                            {r.date}
                          </span>
                          {r.wins && (
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-primary)' }}>Wins: {r.wins}</p>
                          )}
                          {r.slipped && (
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>Slipped: {r.slipped}</p>
                          )}
                          {r.tomorrowFocus && (
                            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-muted)' }}>
                              Focus: {r.tomorrowFocus}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'habits' && (
        <>
          <form className="input-row" onSubmit={addHabit}>
            <input
              ref={habitInputRef}
              className="input"
              aria-label="New daily habit"
              placeholder="New daily habit..."
              value={habitName}
              onChange={(e) => setHabitName(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm">
              <Plus size={15} aria-hidden="true" /> Add
            </button>
          </form>

          {state.habits.length === 0 ? (
            <div className="empty-state">
              <ListChecks size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No daily habits tracked yet. Start with one anchor habit you do every day.</div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => habitInputRef.current?.focus()}
              >
                <Plus size={14} aria-hidden="true" /> Add First Habit
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <div className="hairline-list">
                {state.habits.map((h) => {
                  const doneToday = h.completedDates.includes(todayKey);
                  const streak = calcStreak(h.completedDates, todayKey);
                  return (
                    <div key={h.id} className="hairline-row">
                      <button
                        type="button"
                        className="check-hit"
                        aria-label={`Toggle ${h.name}`}
                        onClick={() => toggleHabitToday(h.id)}
                      >
                        <span className={`check-circle ${doneToday ? 'checked' : ''}`}>
                          {doneToday && <Check size={13} aria-hidden="true" />}
                        </span>
                      </button>
                      <div className="list-item-main">
                        <div className={`list-item-title ${doneToday ? 'done' : ''}`}>{h.name}</div>
                        <div className="meta-row" style={{ marginTop: 3 }}>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)' }}>
                            Streak {streak}d
                          </span>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                            Total {h.completedDates.length}
                          </span>
                        </div>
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
                                  background: hit ? 'var(--semantic-ok)' : 'var(--bg-track)',
                                }}
                              />
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete ${h.name}`}
                        onClick={() =>
                          updateState((prev) => ({ ...prev, habits: prev.habits.filter((x) => x.id !== h.id) }))
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'skills' && (
        <>
          {activeSkillObj && (
            <div className="surface-block surface-row stack-xs">
              <div style={{ minWidth: 0 }}>
                <div className="meta-row">
                  <span className="tag tag-accent">Live Timer</span>
                  <span style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>{activeSkillObj.name}</span>
                </div>
                <div className="mono" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--b-accent-text)', marginTop: 4 }}>
                  {String(Math.floor(skillElapsedSec / 60)).padStart(2, '0')}:
                  {String(skillElapsedSec % 60).padStart(2, '0')}
                </div>
              </div>
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={stopAndLogSkill}>
                  <Square size={13} aria-hidden="true" /> Stop & Log
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={cancelSkillTimer}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* Single-Row Segmented Track Filter */}
          <div className="grid-3" role="group" aria-label="Filter skills by track">
            {(
              [
                { id: 'all', label: `All (${state.skills.length})` },
                { id: 'restaurant', label: `ESF (${esfSkillCount})` },
                { id: 'personal', label: `Personal (${personalSkillCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={skillFilter === f.id}
                className={`btn btn-sm ${skillFilter === f.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSkillFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {/* Compact Expandable Skill Rows (fits 5-6 per mobile screen) */}
          <div className="panel-section">
            <div className="hairline-list">
              {filteredSkills.map((sk) => {
                const hrs = sk.loggedMinutes / 60;
                const pct = Math.min(1, hrs / Math.max(1, sk.targetHours));
                const isTiming = activeSkillId === sk.id;
                const isExpanded = expandedSkillId === sk.id;
                return (
                  <div key={sk.id} className="hairline-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 'var(--sp-2)' }}>
                    <div className="row-between" style={{ gap: 'var(--sp-2)' }}>
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedSkillId(isExpanded ? null : sk.id)}
                        style={{
                          flex: 1,
                          minWidth: 0,
                          textAlign: 'left',
                          padding: '2px 0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                        }}
                      >
                        <div className="row" style={{ gap: 6, minWidth: 0 }}>
                          <span
                            style={{
                              fontSize: 'var(--text-base)',
                              fontWeight: 600,
                              color: 'var(--ink-primary)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {sk.name}
                          </span>
                        </div>
                        <div className="meta-row" style={{ gap: 6 }}>
                          <span className={`tag ${sk.track === 'restaurant' ? 'tag-accent' : ''}`}>
                            {sk.track === 'restaurant' ? 'ESF' : 'Personal'}
                          </span>
                          <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>
                            {hrs.toFixed(1)}/{sk.targetHours}h
                          </span>
                          <span style={{ color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center' }}>
                            {isExpanded ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
                          </span>
                        </div>
                      </button>

                      <div className="row" style={{ gap: 6, flexShrink: 0 }}>
                        {!isTiming ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={`Start timer for ${sk.name}`}
                            onClick={() => {
                              setActiveSkillId(sk.id);
                              setSkillElapsedSec(0);
                            }}
                            style={{ padding: '0 10px' }}
                          >
                            <Play size={13} aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            aria-label={`Stop and log ${sk.name}`}
                            onClick={stopAndLogSkill}
                            style={{ padding: '0 10px' }}
                          >
                            <Square size={13} aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => logSkillMinutes(sk.id, 15)}
                        >
                          +15m
                        </button>
                      </div>
                    </div>

                    <div className="progress-track">
                      <div
                        className={`progress-fill ${sk.track === 'restaurant' ? '' : 'warn'}`}
                        style={{ transform: `scaleX(${pct})` }}
                      />
                    </div>

                    {isExpanded && (
                      <div className="disclosure-body" style={{ paddingTop: 'var(--sp-2)', gap: 'var(--sp-2)' }}>
                        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>{sk.summary}</p>
                        <div className="meta-row">
                          <span className="tag">Cap {sk.dailyCapMinutes}m/day</span>
                          {sk.lastPracticed && (
                            <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                              Last {sk.lastPracticed}
                            </span>
                          )}
                        </div>
                        <div className="tag-row">
                          {sk.subtopics.map((st) => (
                            <span key={st} className="tag">
                              {st}
                            </span>
                          ))}
                        </div>
                        <div className="row-wrap">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => logSkillMinutes(sk.id, 30)}
                          >
                            +30m
                          </button>
                          {sk.dailyCapMinutes >= 60 && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => logSkillMinutes(sk.id, 60)}
                            >
                              +1h
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {tab === 'tools' && (
        <>
          {/* Composure Breathing Pacer */}
          <div className="panel-section">
            <div className="surface-row stack-xs">
              <div className="row">
                <Wind size={18} color="var(--b-accent)" aria-hidden="true" />
                <h3 style={{ fontSize: 'var(--text-md)' }}>Composure Breathing Pacer</h3>
              </div>
              <div className="row">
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
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, textAlign: 'center' }}>
                {breathActive
                  ? activePhase.label
                  : breathMode === 'sigh'
                  ? 'Double inhale nose, then long exhale'
                  : 'Inhale 4s / Hold 4s / Exhale 4s / Hold 4s'}
              </div>
              <button
                type="button"
                className={`btn ${breathActive ? 'btn-secondary' : 'btn-primary'}`}
                onClick={() => {
                  setBreathActive((v) => !v);
                  if (!breathActive) setBreathTick(0);
                }}
              >
                {breathActive ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {breathActive ? 'Pause Pacer' : 'Start Pacer'}
              </button>
            </div>
          </div>

          {/* Ultradian Deep Work Timer */}
          <div className="panel-section">
            <div className="surface-row">
              <div className="row">
                <Flame size={18} color="var(--semantic-warn)" aria-hidden="true" />
                <h3 style={{ fontSize: 'var(--text-md)' }}>Ultradian Deep Work</h3>
              </div>
              <div className="mono" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--b-accent-text)' }}>
                {focusMinStr}:{focusSecStr}
              </div>
            </div>

            <div className="grid-3">
              {[25, 45, 90].map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`btn btn-sm ${focusPresetMin === m ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setFocusRunning(false);
                    setFocusPresetMin(m);
                    focusLeftRef.current = m * 60;
                    setFocusLeftSec(m * 60);
                  }}
                >
                  {m} min
                </button>
              ))}
            </div>

            <div className="input-row">
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={toggleFocusTimer}>
                {focusRunning ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                {focusRunning ? 'Pause' : 'Start Focus Block'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-label="Reset focus timer"
                onClick={() => {
                  setFocusRunning(false);
                  focusLeftRef.current = focusPresetMin * 60;
                  setFocusLeftSec(focusPresetMin * 60);
                }}
              >
                <RotateCcw size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
