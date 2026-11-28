import React, { useEffect, useState } from 'react';
import { Check, Flame, Mic, Pause, Play, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { OutreachContact, RestaurantTask } from '../../types/phoenix';
import { newId } from '../../utils/safety';
import { playWarmChime } from '../../utils/sound';

type RestTab = 'tasks' | 'outreach' | 'drills';

const STATUS_ORDER: OutreachContact['status'][] = ['to-contact', 'pitched', 'booked', 'posted'];

const VOICE_STEPS = [
  { label: 'Diaphragmatic breathing', mins: 5, cue: 'Belly expands on inhale, shoulders relaxed, slow controlled hiss exhale.' },
  { label: 'Humming & lip trills', mins: 5, cue: 'Feel vibration behind your lips & chest — zero throat tension.' },
  { label: 'Lower-pitch read-aloud & playback', mins: 15, cue: 'Read 10% slower at your natural chest resonance, record & compare.' },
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

  const [taskTitle, setTaskTitle] = useState('');
  const [taskArea, setTaskArea] = useState<RestaurantTask['area']>('marketing');

  const [contactName, setContactName] = useState('');
  const [contactHandle, setContactHandle] = useState('');
  const [contactRole, setContactRole] = useState<OutreachContact['role']>('reviewer');
  const [contactNotes, setContactNotes] = useState('');

  // Voice routine live timer
  const [voiceStepIdx, setVoiceStepIdx] = useState(0);
  const [voiceSecLeft, setVoiceSecLeft] = useState(VOICE_STEPS[0].mins * 60);
  const [voiceRunning, setVoiceRunning] = useState(false);
  const [drillIdx, setDrillIdx] = useState(0);

  useEffect(() => {
    if (!voiceRunning) return;
    const id = window.setInterval(() => {
      setVoiceSecLeft((prev) => {
        if (prev > 1) return prev - 1;
        playWarmChime(state.settings.soundEnabled);
        setVoiceRunning(false);
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [voiceRunning, state.settings.soundEnabled]);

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
        { id: newId('rt'), title: taskTitle.trim(), area: taskArea, done: false },
        ...prev.restaurantTasks,
      ],
    }));
    setTaskTitle('');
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

  const openTasks = state.restaurantTasks.filter((t) => !t.done).length;
  const activeStep = VOICE_STEPS[voiceStepIdx];
  const vMin = String(Math.floor(voiceSecLeft / 60)).padStart(2, '0');
  const vSec = String(voiceSecLeft % 60).padStart(2, '0');
  const activeDrill = SALES_DRILLS[drillIdx];

  return (
    <>
      <div className="surface-block field-group">
        <div className="surface-row">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Flame size={17} color="var(--ember)" />
              <h3 style={{ fontSize: 16 }}>Ember Smoke & Flavor · Erbil</h3>
            </div>
            <div className="list-item-meta">
              Active tracks: Marketing & Sales + Voice Training · {openTasks} open tasks
            </div>
          </div>
        </div>

        <div className="surface-row" style={{ paddingTop: 4 }}>
          <div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Live sales & pitch reps</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 600, color: 'var(--brass-text)' }}>
              {state.salesRepsLogged} reps
            </div>
          </div>
          <div className="input-row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                playWarmChime(state.settings.soundEnabled);
                updateState((prev) => ({ ...prev, salesRepsLogged: prev.salesRepsLogged + 1 }));
              }}
            >
              +1 Live Rep
            </button>
            {state.salesRepsLogged > 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  updateState((prev) => ({ ...prev, salesRepsLogged: Math.max(0, prev.salesRepsLogged - 1) }))
                }
              >
                −1
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="tabs-row" role="tablist" aria-label="Restaurant HQ sections">
        <button type="button" className={`tab-btn ${tab === 'tasks' ? 'active' : ''}`} onClick={() => setTab('tasks')}>
          Tasks
        </button>
        <button type="button" className={`tab-btn ${tab === 'outreach' ? 'active' : ''}`} onClick={() => setTab('outreach')}>
          Outreach ({state.outreachContacts.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'drills' ? 'active' : ''}`} onClick={() => setTab('drills')}>
          Voice & Sales Drills
        </button>
      </div>

      {tab === 'tasks' && (
        <>
          <form className="surface-block field-group" onSubmit={addTask}>
            <div className="section-label">Add restaurant task</div>
            <input
              className="input"
              placeholder="e.g. Film brisket pull hook or DM 3 Erbil reviewers..."
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
            />
            <div className="input-row">
              <select
                className="select"
                aria-label="Task area"
                value={taskArea}
                onChange={(e) => setTaskArea(e.target.value as RestaurantTask['area'])}
              >
                <option value="marketing">Marketing</option>
                <option value="sales">Sales</option>
                <option value="voice">Voiceover / Speaking</option>
                <option value="ops">Restaurant Ops</option>
              </select>
              <button type="submit" className="btn btn-primary" style={{ flexShrink: 0 }}>
                <Plus size={15} /> Add
              </button>
            </div>
          </form>

          <div className="list-stack">
            {state.restaurantTasks.map((t) => (
              <div key={t.id} className="list-item">
                <button
                  type="button"
                  aria-label={`Toggle ${t.title}`}
                  className={`check-circle ${t.done ? 'checked' : ''}`}
                  onClick={() => {
                    if (!t.done) playWarmChime(state.settings.soundEnabled);
                    updateState((prev) => ({
                      ...prev,
                      restaurantTasks: prev.restaurantTasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)),
                    }));
                  }}
                >
                  {t.done && <Check size={14} />}
                </button>
                <div className="list-item-main">
                  <div className={`list-item-title ${t.done ? 'done' : ''}`}>{t.title}</div>
                  <div className="list-item-meta">
                    <span className="tag ember" style={{ marginRight: 6 }}>
                      {t.area}
                    </span>
                    {t.notes}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label="Delete task"
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      restaurantTasks: prev.restaurantTasks.filter((x) => x.id !== t.id),
                    }))
                  }
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'outreach' && (
        <>
          <form className="surface-block field-group" onSubmit={addContact}>
            <div className="section-label">Track Erbil reviewers, influencers & local pages</div>
            <div className="input-grid-2">
              <input
                className="input"
                placeholder="Name / Page"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
              <input
                className="input"
                placeholder="@handle"
                value={contactHandle}
                onChange={(e) => setContactHandle(e.target.value)}
              />
            </div>
            <div className="input-grid-2">
              <select
                className="select"
                aria-label="Contact role"
                value={contactRole}
                onChange={(e) => setContactRole(e.target.value as OutreachContact['role'])}
              >
                <option value="reviewer">Food Reviewer</option>
                <option value="influencer">Influencer</option>
                <option value="local-page">Local Erbil Page</option>
                <option value="customer">VIP Customer</option>
              </select>
              <input
                className="input"
                placeholder="Pitch note"
                value={contactNotes}
                onChange={(e) => setContactNotes(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary">
              <Users size={15} /> Add Contact
            </button>
          </form>

          <div className="list-stack">
            {state.outreachContacts.map((c) => (
              <div key={c.id} className="list-item">
                <div className="list-item-main">
                  <div className="list-item-title">
                    {c.name}{' '}
                    {c.handle && <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{c.handle}</span>}
                  </div>
                  <div className="list-item-meta">
                    {c.role} {c.notes ? `· ${c.notes}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${c.status === 'posted' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => cycleContactStatus(c.id)}
                    title="Tap to advance outreach stage"
                  >
                    {c.status}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Delete contact"
                    onClick={() =>
                      updateState((prev) => ({
                        ...prev,
                        outreachContacts: prev.outreachContacts.filter((x) => x.id !== c.id),
                      }))
                    }
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {tab === 'drills' && (
        <>
          {/* Guided Voice Training Daily Routine */}
          <div className="surface-block field-group">
            <div className="surface-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Mic size={17} color="var(--brass)" />
                <h3 style={{ fontSize: 16 }}>Daily Voice Routine (30m Hard Cap)</h3>
              </div>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--brass-text)' }}>
                {vMin}:{vSec}
              </span>
            </div>

            <div className="tag-row">
              {VOICE_STEPS.map((st, idx) => (
                <button
                  key={st.label}
                  type="button"
                  className={`btn btn-sm ${voiceStepIdx === idx ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setVoiceRunning(false);
                    setVoiceStepIdx(idx);
                    setVoiceSecLeft(st.mins * 60);
                  }}
                >
                  {idx + 1}. {st.mins}m
                </button>
              ))}
            </div>

            <div className="list-item" style={{ flexDirection: 'column', gap: 4 }}>
              <div className="list-item-title">{activeStep.label}</div>
              <div className="list-item-meta">{activeStep.cue}</div>
            </div>

            <div className="input-row">
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => setVoiceRunning((r) => !r)}
              >
                {voiceRunning ? <Pause size={15} /> : <Play size={15} />}
                {voiceRunning ? 'Pause Step' : 'Start Step'}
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
          <div className="surface-block field-group">
            <div className="surface-row">
              <h3 style={{ fontSize: 16 }}>ESF Live Sales Rehearsal</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setDrillIdx((i) => (i + 1) % SALES_DRILLS.length)}
              >
                <RefreshCw size={13} /> Next Card ({drillIdx + 1}/{SALES_DRILLS.length})
              </button>
            </div>
            <span className="tag brass" style={{ width: 'fit-content' }}>
              {activeDrill.framework}
            </span>
            <div style={{ fontWeight: 600, fontSize: 14.5 }}>{activeDrill.scenario}</div>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>{activeDrill.script}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                playWarmChime(state.settings.soundEnabled);
                updateState((prev) => ({ ...prev, salesRepsLogged: prev.salesRepsLogged + 1 }));
                setDrillIdx((i) => (i + 1) % SALES_DRILLS.length);
              }}
            >
              Rehearsed Out Loud (+1 Live Rep)
            </button>
          </div>

          {/* Linked Track Progress */}
          <div className="list-stack">
            {restSkills.map((sk) => {
              const hrs = sk.loggedMinutes / 60;
              const ratio = Math.min(1, hrs / Math.max(1, sk.targetHours));
              return (
                <div key={sk.id} className="surface-block field-group">
                  <div className="surface-row">
                    <h3 style={{ fontSize: 15.5 }}>{sk.name}</h3>
                    <span className="mono" style={{ color: 'var(--brass-text)', fontSize: 13.5 }}>
                      {hrs.toFixed(1)} / {sk.targetHours}h
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ transform: `scaleX(${ratio})` }} />
                  </div>
                  <div className="input-row">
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
        </>
      )}
    </>
  );
};
