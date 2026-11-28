import React, { useState } from 'react';
import { Check, Flame, Mic, Plus, Trash2, Users } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { OutreachContact, RestaurantTask } from '../../types/phoenix';
import { newId } from '../../utils/safety';

type RestTab = 'tasks' | 'outreach' | 'skills';

const STATUS_ORDER: OutreachContact['status'][] = ['to-contact', 'pitched', 'booked', 'posted'];

export const RestaurantPanel: React.FC = () => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<RestTab>('tasks');

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskArea, setTaskArea] = useState<RestaurantTask['area']>('marketing');

  // Outreach form
  const [contactName, setContactName] = useState('');
  const [contactHandle, setContactHandle] = useState('');
  const [contactRole, setContactRole] = useState<OutreachContact['role']>('reviewer');
  const [contactNotes, setContactNotes] = useState('');

  const restSkills = state.skills.filter((s) => s.track === 'restaurant');

  const logSkillMin = (id: string, delta: number) => {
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
              onClick={() => updateState((prev) => ({ ...prev, salesRepsLogged: prev.salesRepsLogged + 1 }))}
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
          Action Tasks
        </button>
        <button type="button" className={`tab-btn ${tab === 'outreach' ? 'active' : ''}`} onClick={() => setTab('outreach')}>
          Outreach ({state.outreachContacts.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'skills' ? 'active' : ''}`} onClick={() => setTab('skills')}>
          Voice & Sales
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
                  onClick={() =>
                    updateState((prev) => ({
                      ...prev,
                      restaurantTasks: prev.restaurantTasks.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)),
                    }))
                  }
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

      {tab === 'skills' && (
        <div className="list-stack">
          {restSkills.map((sk) => {
            const hrs = sk.loggedMinutes / 60;
            const ratio = Math.min(1, hrs / Math.max(1, sk.targetHours));
            return (
              <div key={sk.id} className="surface-block field-group">
                <div className="surface-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {sk.id === 'sk-voice' ? <Mic size={16} color="var(--brass)" /> : <Flame size={16} color="var(--ember)" />}
                    <h3 style={{ fontSize: 16 }}>{sk.name}</h3>
                  </div>
                  <span className="mono" style={{ color: 'var(--brass-text)', fontSize: 13.5 }}>
                    {hrs.toFixed(1)} / {sk.targetHours}h
                  </span>
                </div>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{sk.summary}</p>
                <div className="progress-track">
                  <div className="progress-fill" style={{ transform: `scaleX(${ratio})` }} />
                </div>
                <div className="tag-row">
                  {sk.subtopics.map((st) => (
                    <span key={st} className="tag">
                      {st}
                    </span>
                  ))}
                </div>
                <div className="input-row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => logSkillMin(sk.id, 15)}>
                    +15m
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => logSkillMin(sk.id, 30)}>
                    +30m (Daily Cap for Voice)
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};
