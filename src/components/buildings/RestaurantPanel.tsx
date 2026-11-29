import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Flame,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { OutreachContact, RestaurantTask } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type RestTab = 'tasks' | 'outreach' | 'drills';

const REST_TABS: Array<{ id: RestTab; label: string }> = [
  { id: 'tasks', label: 'Tasks' },
  { id: 'outreach', label: 'Outreach' },
  { id: 'drills', label: 'Voice & Drills' },
];

const AREA_LABELS: Record<RestaurantTask['area'], string> = {
  marketing: 'Marketing',
  sales: 'Sales',
  voice: 'Voice',
  ops: 'Ops',
};

const ROLE_LABELS: Record<OutreachContact['role'], string> = {
  reviewer: 'Food Reviewer',
  influencer: 'Influencer',
  'local-page': 'Local Page',
  customer: 'Customer',
};

const STATUS_ORDER: OutreachContact['status'][] = ['to-contact', 'pitched', 'booked', 'posted'];

const STATUS_LABELS: Record<OutreachContact['status'], string> = {
  'to-contact': 'To Contact',
  pitched: 'Pitched',
  booked: 'Booked',
  posted: 'Posted',
};

const VOICE_STEPS = [
  { label: 'Diaphragmatic breathing', mins: 5, cue: 'Belly expands on inhale, shoulders relaxed, slow controlled hiss exhale.' },
  { label: 'Humming & lip trills', mins: 5, cue: 'Feel vibration behind your lips and chest with zero throat tension.' },
  { label: 'Lower-pitch read-aloud & playback', mins: 15, cue: 'Read 10% slower at your natural chest resonance, record and compare.' },
  { label: 'Resonance placement wrap', mins: 5, cue: 'Stop at 30m hard cap — vocal strain slows progress.' },
];

const SALES_DRILLS = [
  {
    scenario: 'Customer asks: "Why is smoked brisket more expensive than regular grill?"',
    framework: 'Chris Voss Labeling + Value Frame',
    script:
      '"It sounds like you want to know what actually makes smoked meat different from a quick grill. Regular kabab takes 10 minutes — this brisket sits over real wood smoke for 12+ hours and loses almost half its raw weight while rendering down. Want to try a small taste first?"',
  },
  {
    scenario: 'Pitching an Erbil food reviewer for an Ember Smoke & Flavor tasting Reel',
    framework: 'PREP + No-Oriented Question (Chris Voss)',
    script:
      '"Hey [Name], huge fan of your Erbil spot breakdowns. We’re running real low-and-slow wood-smoked BBQ at Ember Smoke & Flavor — almost nobody here does authentic pit smoking. Would you be opposed to stopping by for a private brisket pull on the house this week, zero obligation to post unless you genuinely love it?"',
  },
  {
    scenario: 'Upselling a solo sandwich order into a full combo / family platter',
    framework: 'Specific Contrast Anchor',
    script:
      '"Good choice on the brisket sandwich — most regulars pair it with our smoked mac or pickled sumac slaw because the acidity cuts right through the smoke. Want me to make it the full plate for just a little extra?"',
  },
];

export const RestaurantPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<RestTab>('tasks');

  // Collapsible drawers (Data First)
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [showContactForm, setShowContactForm] = useState(false);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskArea, setTaskArea] = useState<RestaurantTask['area']>('marketing');
  const [taskNotes, setTaskNotes] = useState('');

  const [contactName, setContactName] = useState('');
  const [contactHandle, setContactHandle] = useState('');
  const [contactRole, setContactRole] = useState<OutreachContact['role']>('reviewer');
  const [contactNotes, setContactNotes] = useState('');

  // StrictMode-safe Voice Routine timer
  const [voiceStepIdx, setVoiceStepIdx] = useState(0);
  const [voiceSecLeft, setVoiceSecLeft] = useState(VOICE_STEPS[0].mins * 60);
  const [voiceRunning, setVoiceRunning] = useState(false);
  const [drillIdx, setDrillIdx] = useState(0);

  const voiceSecRef = useRef(voiceSecLeft);
  const soundEnabledRef = useRef(state.settings.soundEnabled);

  useEffect(() => {
    voiceSecRef.current = voiceSecLeft;
  }, [voiceSecLeft]);

  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

  useEffect(() => {
    if (!voiceRunning) return;
    const id = window.setInterval(() => {
      const next = voiceSecRef.current - 1;
      if (next <= 0) {
        voiceSecRef.current = 0;
        setVoiceSecLeft(0);
        setVoiceRunning(false);
        playWarmChime(soundEnabledRef.current);
      } else {
        voiceSecRef.current = next;
        setVoiceSecLeft(next);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [voiceRunning]);

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = REST_TABS.findIndex((t) => t.id === tab);
    const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % REST_TABS.length : (idx - 1 + REST_TABS.length) % REST_TABS.length;
    setTab(REST_TABS[nextIdx].id);
  };

  const restSkills = state.skills.filter((s) => s.track === 'restaurant');

  const logSkillMin = (id: string, delta: number) => {
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      skills: prev.skills.map((s) =>
        s.id === id ? { ...s, loggedMinutes: Math.max(0, s.loggedMinutes + delta), lastPracticed: todayKey } : s
      ),
    }));
  };

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    updateState((prev) => ({
      ...prev,
      restaurantTasks: [
        {
          id: newId('rt'),
          title: taskTitle.trim(),
          area: taskArea,
          done: false,
          notes: taskNotes.trim() || undefined,
        },
        ...prev.restaurantTasks,
      ],
    }));
    setTaskTitle('');
    setTaskNotes('');
    setShowTaskForm(false);
  };

  const addContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim()) return;
    updateState((prev) => ({
      ...prev,
      outreachContacts: [
        {
          id: newId('oc'),
          name: contactName.trim(),
          handle: contactHandle.trim(),
          role: contactRole,
          status: 'to-contact',
          notes: contactNotes.trim(),
        },
        ...prev.outreachContacts,
      ],
    }));
    setContactName('');
    setContactHandle('');
    setContactNotes('');
    setShowContactForm(false);
  };

  const cycleContactStatus = (id: string) => {
    updateState((prev) => ({
      ...prev,
      outreachContacts: prev.outreachContacts.map((c) => {
        if (c.id !== id) return c;
        const nextIdx = (STATUS_ORDER.indexOf(c.status) + 1) % STATUS_ORDER.length;
        return { ...c, status: STATUS_ORDER[nextIdx] };
      }),
    }));
  };

  const toggleVoiceTimer = () => {
    if (!voiceRunning && voiceSecLeft === 0) {
      const fullSec = VOICE_STEPS[voiceStepIdx].mins * 60;
      voiceSecRef.current = fullSec;
      setVoiceSecLeft(fullSec);
    }
    setVoiceRunning((r) => !r);
  };

  const openTasks = state.restaurantTasks.filter((t) => !t.done).length;
  const activeStep = VOICE_STEPS[voiceStepIdx];
  const vMin = String(Math.floor(voiceSecLeft / 60)).padStart(2, '0');
  const vSec = String(voiceSecLeft % 60).padStart(2, '0');
  const activeDrill = SALES_DRILLS[drillIdx];

  return (
    <div className="panel-stack">
      {/* Compact ESF Sales Reps Strip (no redundant double header) */}
      <div className="surface-block surface-row stack-xs">
        <div className="row" style={{ gap: 'var(--sp-3)' }}>
          <Flame size={18} color="var(--b-accent)" style={{ flexShrink: 0 }} aria-hidden="true" />
          <div>
            <div className="meta-row">
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>Sales & Pitch Reps</span>
              <span className="tag">{openTasks} open</span>
            </div>
            <div className="mono" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--b-accent-text)' }}>
              {state.salesRepsLogged} reps
            </div>
          </div>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              playWarmChime(state.settings.soundEnabled);
              updateState((prev) => ({ ...prev, salesRepsLogged: prev.salesRepsLogged + 1 }));
            }}
          >
            +1 Rep
          </button>
          {state.salesRepsLogged > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-label="Decrement sales reps"
              onClick={() =>
                updateState((prev) => ({ ...prev, salesRepsLogged: Math.max(0, prev.salesRepsLogged - 1) }))
              }
            >
              −1
            </button>
          )}
        </div>
      </div>

      {/* WAI-ARIA Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Restaurant HQ sections" onKeyDown={handleTabKeyDown}>
        {REST_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.id === 'outreach' ? `Outreach (${state.outreachContacts.length})` : item.label}
          </button>
        ))}
      </div>

      {tab === 'tasks' && (
        <>
          {/* Collapsible + New Task Drawer */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showTaskForm}
              onClick={() => setShowTaskForm((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>New Task</span>
              </span>
              {showTaskForm ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showTaskForm && (
              <form className="disclosure-body" onSubmit={addTask}>
                <label className="field-group">
                  <span className="field-label">Task</span>
                  <input
                    className="input"
                    placeholder="e.g. Film brisket pull hook or DM 3 reviewers"
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Area</span>
                  <select
                    className="select"
                    value={taskArea}
                    onChange={(e) => setTaskArea(e.target.value as RestaurantTask['area'])}
                  >
                    <option value="marketing">Marketing</option>
                    <option value="sales">Sales</option>
                    <option value="voice">Voice</option>
                    <option value="ops">Ops</option>
                  </select>
                </label>
                <label className="field-group">
                  <span className="field-label">Notes (optional)</span>
                  <input
                    className="input"
                    placeholder="Shot list, angle, or key detail..."
                    value={taskNotes}
                    onChange={(e) => setTaskNotes(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Add Task
                </button>
              </form>
            )}
          </div>

          {/* Active Tasks Hairline List FIRST */}
          {state.restaurantTasks.length === 0 ? (
            <div className="empty-state">
              <ClipboardCheck size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No restaurant tasks queued yet. Add your next marketing, sales, or ops move.</div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowTaskForm(true)}>
                <Plus size={14} aria-hidden="true" /> New Task
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <div className="hairline-list">
                {state.restaurantTasks.map((t) => (
                  <div key={t.id} className="hairline-row">
                    <button
                      type="button"
                      className="check-hit"
                      aria-label={`Toggle ${t.title}`}
                      onClick={() => {
                        if (!t.done) playWarmChime(state.settings.soundEnabled);
                        updateState((prev) => ({
                          ...prev,
                          restaurantTasks: prev.restaurantTasks.map((x) =>
                            x.id === t.id ? { ...x, done: !x.done } : x
                          ),
                        }));
                      }}
                    >
                      <span className={`check-circle ${t.done ? 'checked' : ''}`}>
                        {t.done && <Check size={13} aria-hidden="true" />}
                      </span>
                    </button>
                    <div className="list-item-main">
                      <div className={`list-item-title ${t.done ? 'done' : ''}`}>{t.title}</div>
                      <div className="meta-row" style={{ marginTop: 4 }}>
                        <span className="tag tag-accent">{AREA_LABELS[t.area]}</span>
                        {t.notes && <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>{t.notes}</span>}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      aria-label={`Delete task ${t.title}`}
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          restaurantTasks: prev.restaurantTasks.filter((x) => x.id !== t.id),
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

      {tab === 'outreach' && (
        <>
          {/* Collapsible + Add Contact Drawer */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showContactForm}
              onClick={() => setShowContactForm((v) => !v)}
            >
              <span className="row">
                <Users size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Add Erbil Outreach Contact</span>
              </span>
              {showContactForm ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showContactForm && (
              <form className="disclosure-body" onSubmit={addContact}>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Name / Page</span>
                    <input
                      className="input"
                      placeholder="e.g. Erbil Foodies"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Handle</span>
                    <input
                      className="input"
                      placeholder="@handle"
                      value={contactHandle}
                      onChange={(e) => setContactHandle(e.target.value)}
                    />
                  </label>
                </div>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Contact Type</span>
                    <select
                      className="select"
                      value={contactRole}
                      onChange={(e) => setContactRole(e.target.value as OutreachContact['role'])}
                    >
                      <option value="reviewer">Food Reviewer</option>
                      <option value="influencer">Influencer</option>
                      <option value="local-page">Local Page</option>
                      <option value="customer">Customer</option>
                    </select>
                  </label>
                  <label className="field-group">
                    <span className="field-label">Pitch Note</span>
                    <input
                      className="input"
                      placeholder="Brisket tasting invite"
                      value={contactNotes}
                      onChange={(e) => setContactNotes(e.target.value)}
                    />
                  </label>
                </div>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Add Contact
                </button>
              </form>
            )}
          </div>

          {/* Active Outreach Contacts FIRST */}
          {state.outreachContacts.length === 0 ? (
            <div className="empty-state">
              <Users size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No Erbil reviewers or local pages tracked yet. Add your first tasting pitch target.</div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowContactForm(true)}>
                <Plus size={14} aria-hidden="true" /> Add Contact
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <div className="hairline-list">
                {state.outreachContacts.map((c) => {
                  const stageBtnStyle: React.CSSProperties =
                    c.status === 'posted'
                      ? {
                          background: 'var(--semantic-ok-soft)',
                          color: 'var(--semantic-ok-text)',
                          border: '1px solid var(--semantic-ok-border)',
                        }
                      : c.status === 'booked'
                      ? {
                          background: 'var(--b-accent-soft)',
                          color: 'var(--b-accent-text)',
                          border: '1px solid var(--b-accent-border)',
                        }
                      : c.status === 'pitched'
                      ? {
                          background: 'var(--semantic-warn-soft)',
                          color: 'var(--semantic-warn-text)',
                          border: '1px solid var(--semantic-warn-border)',
                        }
                      : {};

                  return (
                    <div key={c.id} className="hairline-row">
                      <div className="list-item-main">
                        <div className="list-item-title">
                          {c.name}{' '}
                          {c.handle && (
                            <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)', fontWeight: 400 }}>
                              {c.handle}
                            </span>
                          )}
                        </div>
                        <div className="meta-row" style={{ marginTop: 4 }}>
                          <span className="tag">{ROLE_LABELS[c.role]}</span>
                          {c.notes && <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>{c.notes}</span>}
                        </div>
                      </div>
                      <div className="row" style={{ gap: 4, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={stageBtnStyle}
                          onClick={() => cycleContactStatus(c.id)}
                          title="Tap to advance outreach stage"
                        >
                          {STATUS_LABELS[c.status]}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost"
                          aria-label={`Delete contact ${c.name}`}
                          onClick={() =>
                            updateState((prev) => ({
                              ...prev,
                              outreachContacts: prev.outreachContacts.filter((x) => x.id !== c.id),
                            }))
                          }
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'drills' && (
        <>
          {/* Integrated 30m 4-Step Voice Routine Timer (zero nested card!) */}
          <div className="panel-section">
            <div className="surface-row">
              <div className="row">
                <Mic size={17} color="var(--b-accent)" aria-hidden="true" />
                <h3 style={{ fontSize: 'var(--text-md)' }}>Daily Voice Routine (30m)</h3>
              </div>
              <span className="mono" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--b-accent-text)' }}>
                {vMin}:{vSec}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
              {VOICE_STEPS.map((st, idx) => (
                <button
                  key={st.label}
                  type="button"
                  className={`btn btn-sm ${voiceStepIdx === idx ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ padding: '0 6px' }}
                  onClick={() => {
                    setVoiceRunning(false);
                    setVoiceStepIdx(idx);
                    voiceSecRef.current = st.mins * 60;
                    setVoiceSecLeft(st.mins * 60);
                  }}
                >
                  {idx + 1}. {st.mins}m
                </button>
              ))}
            </div>

            {/* Integrated Step Cue separated by hairline (NO nested .list-item) */}
            <div style={{ paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line-subtle)' }}>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--ink-primary)' }}>
                {activeStep.label}
              </div>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)', marginTop: 4 }}>{activeStep.cue}</p>
            </div>

            <div className="input-row">
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={toggleVoiceTimer}>
                {voiceRunning ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                {voiceRunning ? 'Pause Step' : voiceSecLeft === 0 ? 'Restart Step' : 'Start Step'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => logSkillMin('sk-voice', activeStep.mins)}
              >
                Log +{activeStep.mins}m
              </button>
            </div>
          </div>

          {/* Chris Voss / ESF Sales Rehearsal Deck */}
          <div className="panel-section">
            <div className="surface-row stack-xs">
              <h3 style={{ fontSize: 'var(--text-md)' }}>ESF Live Sales Rehearsal</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDrillIdx((i) => (i + 1) % SALES_DRILLS.length)}
              >
                <RefreshCw size={13} aria-hidden="true" /> Next Card ({drillIdx + 1}/{SALES_DRILLS.length})
              </button>
            </div>
            <span className="tag tag-warn" style={{ width: 'fit-content' }}>
              {activeDrill.framework}
            </span>
            <div style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>{activeDrill.scenario}</div>
            <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)', lineHeight: 1.55 }}>{activeDrill.script}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                playWarmChime(state.settings.soundEnabled);
                updateState((prev) => ({ ...prev, salesRepsLogged: prev.salesRepsLogged + 1 }));
                setDrillIdx((i) => (i + 1) % SALES_DRILLS.length);
              }}
            >
              Rehearsed Out Loud (+1 Rep)
            </button>
          </div>

          {/* Linked Restaurant Track Skills */}
          <div className="panel-section">
            <span className="field-label">Restaurant Track Skills</span>
            <div className="hairline-list">
              {restSkills.map((sk) => {
                const hrs = sk.loggedMinutes / 60;
                const ratio = Math.min(1, hrs / Math.max(1, sk.targetHours));
                return (
                  <div key={sk.id} className="hairline-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 'var(--sp-2)' }}>
                    <div className="row-between">
                      <span style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>{sk.name}</span>
                      <span className="mono" style={{ color: 'var(--b-accent-text)', fontSize: 'var(--text-sm)' }}>
                        {hrs.toFixed(1)} / {sk.targetHours}h
                      </span>
                    </div>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ transform: `scaleX(${ratio})` }} />
                    </div>
                    <div className="row">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMin(sk.id, 15)}>
                        +15m
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMin(sk.id, 30)}>
                        +30m
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
