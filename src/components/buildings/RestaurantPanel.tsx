import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Flame,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Trash2,
  Users,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { OutreachContact, RestaurantTask } from '../../types/phoenix';
import { newId, sanitizeHttpUrl } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';
import { VoiceCompareRecorder } from '../restaurant/VoiceCompareRecorder';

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

const VOICE_TIMER_KEY = 'phoenix_esf_voice_timer_v1';

interface PersistedVoiceTimer {
  stepIdx: number;
  running: boolean;
  startedAt: number | null;
  durationMs: number;
  remainingMs: number;
}

function defaultVoiceTimer(): PersistedVoiceTimer {
  const durationMs = VOICE_STEPS[0].mins * 60 * 1000;
  return {
    stepIdx: 0,
    running: false,
    startedAt: null,
    durationMs,
    remainingMs: durationMs,
  };
}

function computeRemainingMs(timer: PersistedVoiceTimer, now: number): number {
  if (!timer.running || timer.startedAt === null) return Math.max(0, timer.remainingMs);
  return Math.max(0, timer.startedAt + timer.durationMs - now);
}

function loadVoiceTimer(): PersistedVoiceTimer {
  try {
    const raw = localStorage.getItem(VOICE_TIMER_KEY);
    if (!raw) return defaultVoiceTimer();
    const parsed = JSON.parse(raw) as Partial<PersistedVoiceTimer>;
    const stepIdx =
      typeof parsed.stepIdx === 'number' && parsed.stepIdx >= 0 && parsed.stepIdx < VOICE_STEPS.length
        ? Math.floor(parsed.stepIdx)
        : 0;
    const stepMs = VOICE_STEPS[stepIdx].mins * 60 * 1000;
    const durationMs =
      typeof parsed.durationMs === 'number' && Number.isFinite(parsed.durationMs) && parsed.durationMs > 0
        ? parsed.durationMs
        : stepMs;
    const remainingMs =
      typeof parsed.remainingMs === 'number' && Number.isFinite(parsed.remainingMs) && parsed.remainingMs >= 0
        ? parsed.remainingMs
        : durationMs;
    const running = Boolean(parsed.running) && typeof parsed.startedAt === 'number' && Number.isFinite(parsed.startedAt);
    const timer: PersistedVoiceTimer = {
      stepIdx,
      running,
      startedAt: running ? (parsed.startedAt as number) : null,
      durationMs,
      remainingMs,
    };
    if (timer.running && computeRemainingMs(timer, Date.now()) <= 0) {
      return {
        stepIdx,
        running: false,
        startedAt: null,
        durationMs: stepMs,
        remainingMs: 0,
      };
    }
    return timer;
  } catch {
    return defaultVoiceTimer();
  }
}

function saveVoiceTimer(timer: PersistedVoiceTimer) {
  try {
    localStorage.setItem(VOICE_TIMER_KEY, JSON.stringify(timer));
  } catch {
    // Ignore storage errors
  }
}

function resolveContactLink(handleRaw: string): { label: string; url: string; kind: 'whatsapp' | 'instagram' } | null {
  const trimmed = handleRaw.trim();
  if (!trimmed) return null;
  const withoutAt = trimmed.replace(/^@+/, '');
  // Phone-like check: mostly digits/+/-/spaces/parens and at least 7 digits
  const digits = trimmed.replace(/\D/g, '');
  const looksLikePhone = /^[\d+\s().-]+$/.test(trimmed) && digits.length >= 7;
  if (looksLikePhone) {
    const url = sanitizeHttpUrl(`https://wa.me/${digits}`);
    if (!url) return null;
    return { label: trimmed, url, kind: 'whatsapp' };
  }
  const cleanHandle = withoutAt.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0].trim();
  if (!cleanHandle) return null;
  const url = sanitizeHttpUrl(`https://instagram.com/${encodeURIComponent(cleanHandle)}`);
  if (!url) return null;
  return { label: `@${cleanHandle}`, url, kind: 'instagram' };
}

function buildPitchDm(contact: OutreachContact): string {
  const firstName = contact.name.trim() || 'there';
  const note = contact.notes.trim();
  if (note) {
    return `Hey ${firstName}! I run Ember Smoke & Flavor here in Erbil — ${note}. Would love to have you by sometime, zero pressure.`;
  }
  return `Hey ${firstName}! I run Ember Smoke & Flavor here in Erbil — real low-and-slow wood-smoked BBQ. Would love to invite you by for a brisket pull on the house sometime.`;
}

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
  const { state, todayKey, todaySalesReps, updateState } = usePhoenix();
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

  // Wall-clock anchored Voice Routine timer persisted to localStorage
  const [voiceTimer, setVoiceTimer] = useState<PersistedVoiceTimer>(loadVoiceTimer);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [voiceFeedback, setVoiceFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);
  const [drillIdx, setDrillIdx] = useState(0);

  const soundEnabledRef = useRef(state.settings.soundEnabled);
  const feedbackTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    soundEnabledRef.current = state.settings.soundEnabled;
  }, [state.settings.soundEnabled]);

  useEffect(() => {
    saveVoiceTimer(voiceTimer);
  }, [voiceTimer]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!voiceTimer.running) return;
    const syncClock = () => {
      const now = Date.now();
      setNowMs(now);
      if (computeRemainingMs(voiceTimer, now) <= 0) {
        setVoiceTimer((prev) => {
          if (!prev.running) return prev;
          return {
            ...prev,
            running: false,
            startedAt: null,
            remainingMs: 0,
          };
        });
        playWarmChime(soundEnabledRef.current);
      }
    };
    const id = window.setInterval(syncClock, 250);
    const onVis = () => {
      if (document.visibilityState === 'visible') syncClock();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [voiceTimer]);

  const showVoiceFeedback = (kind: 'ok' | 'error', text: string) => {
    setVoiceFeedback({ kind, text });
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setVoiceFeedback(null);
    }, 3200);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = REST_TABS.findIndex((t) => t.id === tab);
    const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % REST_TABS.length : (idx - 1 + REST_TABS.length) % REST_TABS.length;
    setTab(REST_TABS[nextIdx].id);
  };

  const restSkills = state.skills.filter((s) => s.track === 'restaurant');

  const logSkillMin = (id: string, delta: number, fromVoiceRoutine = false) => {
    const targetSkill = state.skills.find((s) => s.id === id);
    if (!targetSkill) {
      if (fromVoiceRoutine) {
        showVoiceFeedback('error', 'Voice skill ("sk-voice") not found in your skills list.');
      }
      return;
    }
    const todayLogged = targetSkill.dailyMinutesByDate?.[todayKey] ?? (targetSkill.lastPracticed === todayKey ? 0 : 0);
    const remainingCap = Math.max(0, targetSkill.dailyCapMinutes - todayLogged);
    const applied = Math.min(delta, remainingCap);
    if (applied <= 0) {
      if (fromVoiceRoutine) {
        showVoiceFeedback('ok', `Daily cap (${targetSkill.dailyCapMinutes}m) reached for Voice today`);
      }
      return;
    }
    playWarmChime(state.settings.soundEnabled);
    updateState((prev) => ({
      ...prev,
      skills: prev.skills.map((s) => {
        if (s.id !== id) return s;
        const prevToday = s.dailyMinutesByDate?.[todayKey] ?? 0;
        const stepApplied = Math.min(delta, Math.max(0, s.dailyCapMinutes - prevToday));
        if (stepApplied <= 0) return s;
        return {
          ...s,
          loggedMinutes: Math.max(0, s.loggedMinutes + stepApplied),
          lastPracticed: todayKey,
          dailyMinutesByDate: {
            ...(s.dailyMinutesByDate ?? {}),
            [todayKey]: prevToday + stepApplied,
          },
        };
      }),
    }));
    if (fromVoiceRoutine) {
      showVoiceFeedback('ok', `+${applied}m logged to Voice`);
    }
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

  const copyContactDm = async (contact: OutreachContact) => {
    const dm = buildPitchDm(contact);
    try {
      await navigator.clipboard.writeText(dm);
      setCopiedContactId(contact.id);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedContactId(null);
      }, 2200);
    } catch {
      // Fallback if clipboard API blocked
      window.prompt('Copy DM:', dm);
    }
  };

  const selectVoiceStep = (idx: number) => {
    const fullMs = VOICE_STEPS[idx].mins * 60 * 1000;
    setVoiceTimer({
      stepIdx: idx,
      running: false,
      startedAt: null,
      durationMs: fullMs,
      remainingMs: fullMs,
    });
  };

  const toggleVoiceTimer = () => {
    const now = Date.now();
    setNowMs(now);
    setVoiceTimer((prev) => {
      if (prev.running) {
        const left = computeRemainingMs(prev, now);
        return {
          ...prev,
          running: false,
          startedAt: null,
          remainingMs: left,
        };
      }
      const stepFullMs = VOICE_STEPS[prev.stepIdx].mins * 60 * 1000;
      const baseMs = prev.remainingMs <= 0 ? stepFullMs : prev.remainingMs;
      return {
        ...prev,
        running: true,
        startedAt: now,
        durationMs: baseMs,
        remainingMs: baseMs,
      };
    });
  };

  const shuffleDrill = () => {
    if (SALES_DRILLS.length <= 1) return;
    setDrillIdx((current) => {
      let next = Math.floor(Math.random() * SALES_DRILLS.length);
      if (next === current) {
        next = (current + 1) % SALES_DRILLS.length;
      }
      return next;
    });
  };

  const openTasks = state.restaurantTasks.filter((t) => !t.done).length;
  const voiceStepIdx = voiceTimer.stepIdx;
  const activeStep = VOICE_STEPS[voiceStepIdx];
  const remainingMs = computeRemainingMs(voiceTimer, nowMs);
  const voiceSecLeft = Math.ceil(remainingMs / 1000);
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
              <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>Sales &amp; Pitch Reps · Today</span>
              <span className="tag">{openTasks} open</span>
            </div>
            <div className="mono" style={{ fontSize: 'var(--text-xl)', fontWeight: 700, color: 'var(--b-accent-text)' }}>
              {todaySalesReps} reps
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
          {todaySalesReps > 0 && (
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
                    <span className="field-label">Handle or WhatsApp</span>
                    <input
                      className="input"
                      placeholder="@handle or +964..."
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
                  const link = resolveContactLink(c.handle);
                  const isCopied = copiedContactId === c.id;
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
                          {link ? (
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mono"
                              style={{
                                fontSize: 'var(--text-xs)',
                                color: 'var(--b-accent-text)',
                                fontWeight: 500,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                                textDecoration: 'underline',
                                textUnderlineOffset: 2,
                              }}
                              title={link.kind === 'whatsapp' ? 'Open WhatsApp chat' : 'Open Instagram profile'}
                            >
                              {link.label}
                              <ExternalLink size={11} aria-hidden="true" />
                            </a>
                          ) : (
                            c.handle && (
                              <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)', fontWeight: 400 }}>
                                {c.handle}
                              </span>
                            )
                          )}
                        </div>
                        <div className="meta-row" style={{ marginTop: 4 }}>
                          <span className="tag">{ROLE_LABELS[c.role]}</span>
                          {c.notes && <span style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-secondary)' }}>{c.notes}</span>}
                        </div>
                        <div className="row-wrap" style={{ marginTop: 6, gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 'var(--text-xs)' }}
                            onClick={() => void copyContactDm(c)}
                          >
                            {isCopied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
                            {isCopied ? 'Copied DM' : 'Copy DM'}
                          </button>
                          {link && (
                            <a
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn btn-secondary btn-sm"
                              style={{ minHeight: 32, padding: '4px 10px', fontSize: 'var(--text-xs)', textDecoration: 'none' }}
                            >
                              <ExternalLink size={12} aria-hidden="true" />
                              {link.kind === 'whatsapp' ? 'WhatsApp' : 'Instagram'}
                            </a>
                          )}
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
          {/* Integrated 30m 4-Step Voice Routine Timer (wall-clock anchored & persisted) */}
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
                  onClick={() => selectVoiceStep(idx)}
                >
                  {idx + 1}. {st.mins}m
                </button>
              ))}
            </div>

            {/* Integrated Step Cue separated by hairline */}
            <div style={{ paddingTop: 'var(--sp-3)', borderTop: '1px solid var(--line-subtle)' }}>
              <div style={{ fontSize: 'var(--text-base)', fontWeight: 600, color: 'var(--ink-primary)' }}>
                {activeStep.label}
              </div>
              <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)', marginTop: 4 }}>{activeStep.cue}</p>
              {voiceStepIdx === 2 && <VoiceCompareRecorder />}
            </div>

            <div className="input-row">
              <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={toggleVoiceTimer}>
                {voiceTimer.running ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
                {voiceTimer.running ? 'Pause Step' : voiceSecLeft === 0 ? 'Restart Step' : 'Start Step'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => logSkillMin('sk-voice', activeStep.mins, true)}
              >
                Log +{activeStep.mins}m
              </button>
            </div>

            {voiceFeedback && (
              <div
                role="status"
                style={{
                  padding: '8px 10px',
                  borderRadius: 'var(--rad-control)',
                  fontSize: 'var(--text-xs)',
                  fontWeight: 600,
                  background: voiceFeedback.kind === 'ok' ? 'var(--semantic-ok-soft)' : 'var(--semantic-danger-soft)',
                  color: voiceFeedback.kind === 'ok' ? 'var(--semantic-ok-text)' : 'var(--semantic-danger-text)',
                  border: `1px solid ${
                    voiceFeedback.kind === 'ok' ? 'var(--semantic-ok-border)' : 'var(--semantic-danger-border)'
                  }`,
                }}
              >
                {voiceFeedback.text}
              </div>
            )}
          </div>

          {/* Chris Voss / ESF Sales Rehearsal Deck */}
          <div className="panel-section">
            <div className="surface-row stack-xs">
              <div className="row" style={{ gap: 8 }}>
                <h3 style={{ fontSize: 'var(--text-md)' }}>ESF Live Sales Rehearsal</h3>
                <span className="tag mono">
                  {drillIdx + 1}/{SALES_DRILLS.length}
                </span>
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDrillIdx((i) => (i + 1) % SALES_DRILLS.length)}
                >
                  <RefreshCw size={13} aria-hidden="true" /> Next
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={shuffleDrill}
                >
                  <Shuffle size={13} aria-hidden="true" /> Shuffle
                </button>
              </div>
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
            {restSkills.length === 0 ? (
              <div className="empty-state" style={{ padding: 'var(--sp-4) var(--sp-3)' }}>
                <div>No Restaurant track skills seeded yet. Practice logging will activate once ESF skills are loaded.</div>
              </div>
            ) : (
              <div className="hairline-list">
                {restSkills.map((sk) => {
                  const hrs = sk.loggedMinutes / 60;
                  const ratio = Math.min(1, hrs / Math.max(1, sk.targetHours));
                  const todayMins = sk.dailyMinutesByDate?.[todayKey] ?? 0;
                  return (
                    <div key={sk.id} className="hairline-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 'var(--sp-2)' }}>
                      <div className="row-between">
                        <div className="row" style={{ gap: 6, minWidth: 0 }}>
                          <span style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>{sk.name}</span>
                          {todayMins > 0 && <span className="tag tag-ok mono">{todayMins}m today</span>}
                        </div>
                        <span className="mono" style={{ color: 'var(--b-accent-text)', fontSize: 'var(--text-sm)' }}>
                          {hrs.toFixed(1)} / {sk.targetHours}h
                        </span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ transform: `scaleX(${ratio})` }} />
                      </div>
                      <div className="row-between">
                        <div className="row">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMin(sk.id, 15)}>
                            +15m
                          </button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMin(sk.id, 30)}>
                            +30m
                          </button>
                        </div>
                        <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                          {todayMins}/{sk.dailyCapMinutes}m cap today
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
