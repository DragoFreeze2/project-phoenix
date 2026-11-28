import React, { useState } from 'react';
import { Check, ClipboardList, Copy, ExternalLink, Plus, Send, Server, Sparkles, Trash2 } from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { AIProjectLink, DataCenterItem } from '../../types/phoenix';
import { newId, sanitizeHttpUrl } from '../../utils/safety';

type DcTab = 'inbox' | 'projects';

interface DataCenterPanelProps {
  onOpenShareRouter: () => void;
  onSendToPhoenixAI: (promptText: string) => void;
}

export const DataCenterPanel: React.FC<DataCenterPanelProps> = ({
  onOpenShareRouter,
  onSendToPhoenixAI,
}) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [tab, setTab] = useState<DcTab>('inbox');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | DataCenterItem['category']>('all');

  const [dcTitle, setDcTitle] = useState('');
  const [dcUrl, setDcUrl] = useState('');
  const [dcCat, setDcCat] = useState<DataCenterItem['category']>('skill');
  const [dcTarget, setDcTarget] = useState<DataCenterItem['targetAgent']>('both');
  const [dcSummary, setDcSummary] = useState('');

  const [projName, setProjName] = useState('');
  const [projPlatform, setProjPlatform] = useState<AIProjectLink['platform']>('antigravity');
  const [projUrl, setProjUrl] = useState('');
  const [projNotes, setProjNotes] = useState('');

  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dcTitle.trim()) return;
    const safeUrl = sanitizeHttpUrl(dcUrl);
    updateState((prev) => ({
      ...prev,
      dataCenterItems: [
        {
          id: newId('dc'),
          title: dcTitle.trim(),
          url: safeUrl,
          category: dcCat,
          targetAgent: dcTarget,
          summary: dcSummary.trim() || 'Saved for AI review.',
          promptSnippet: `Help me apply "${dcTitle.trim()}"${safeUrl ? ` (${safeUrl})` : ''} to my workflow or Project Phoenix.`,
          status: 'inbox',
          createdAt: todayKey,
        },
        ...prev.dataCenterItems,
      ],
    }));
    setDcTitle('');
    setDcUrl('');
    setDcSummary('');
  };

  const addProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    updateState((prev) => ({
      ...prev,
      aiProjects: [
        {
          id: newId('proj'),
          name: projName.trim(),
          platform: projPlatform,
          url: sanitizeHttpUrl(projUrl),
          status: 'active',
          notes: projNotes.trim(),
        },
        ...prev.aiProjects,
      ],
    }));
    setProjName('');
    setProjUrl('');
    setProjNotes('');
  };

  const copyPrompt = async (item: DataCenterItem) => {
    const text = `${item.promptSnippet}${item.url ? `\nReference: ${item.url}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1800);
    } catch {
      // Clipboard fallback
    }
  };

  const copyInboxDigest = async () => {
    const queued = state.dataCenterItems.filter((i) => i.status === 'inbox');
    if (queued.length === 0) return;
    const digest = [
      `Here are ${queued.length} saved AI Reels/ideas from my Project Phoenix Data Center inbox — help me prioritize and implement the highest-leverage ones:`,
      '',
      ...queued.map(
        (item, idx) =>
          `${idx + 1}. [${item.category.toUpperCase()} → ${item.targetAgent}] ${item.title}\n   Notes: ${item.summary}${item.url ? `\n   Link: ${item.url}` : ''}`
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(digest);
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2000);
    } catch {
      // Clipboard fallback
    }
  };

  const inboxCount = state.dataCenterItems.filter((i) => i.status === 'inbox').length;
  const filteredItems = state.dataCenterItems.filter((item) => {
    if (catFilter !== 'all' && item.category !== catFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return item.title.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);
  });

  return (
    <>
      <div className="surface-block field-group">
        <div className="surface-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Server size={18} color="var(--sage)" />
            <div>
              <div style={{ fontWeight: 600, fontSize: 14.5 }}>Saved Reels → AI Vault</div>
              <div className="list-item-meta">{inboxCount} queued for Antigravity / AI Studio</div>
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenShareRouter}>
            Route Link
          </button>
        </div>

        {inboxCount > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={copyInboxDigest}>
            {copiedDigest ? <Check size={14} /> : <ClipboardList size={14} />}
            {copiedDigest ? 'Copied Full Inbox Digest!' : `Copy All ${inboxCount} Queued Items for Antigravity`}
          </button>
        )}
      </div>

      <div className="tabs-row" role="tablist" aria-label="Data Center sections">
        <button type="button" className={`tab-btn ${tab === 'inbox' ? 'active' : ''}`} onClick={() => setTab('inbox')}>
          AI Reels Vault ({state.dataCenterItems.length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'projects' ? 'active' : ''}`} onClick={() => setTab('projects')}>
          AI Projects ({state.aiProjects.length})
        </button>
      </div>

      {tab === 'inbox' && (
        <>
          <div className="field-group">
            <input
              className="input"
              placeholder="Search saved skills, prompts, connectors..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="tag-row">
              {(['all', 'skill', 'prompt', 'connector', 'workflow', 'tool'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`btn btn-sm ${catFilter === c ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setCatFilter(c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <form className="surface-block field-group" onSubmit={addItem}>
            <div className="section-label">Save AI skill, prompt, or connector reel</div>
            <input
              className="input"
              placeholder="Title (e.g. MCP connector or Claude/Gemini skill)"
              value={dcTitle}
              onChange={(e) => setDcTitle(e.target.value)}
            />
            <input
              className="input"
              placeholder="Reel / YouTube / GitHub URL"
              value={dcUrl}
              onChange={(e) => setDcUrl(e.target.value)}
            />
            <div className="input-grid-2">
              <select
                className="select"
                aria-label="Category"
                value={dcCat}
                onChange={(e) => setDcCat(e.target.value as DataCenterItem['category'])}
              >
                <option value="skill">Agent Skill</option>
                <option value="prompt">Prompt Pattern</option>
                <option value="connector">Connector / MCP</option>
                <option value="workflow">Workflow / Automation</option>
                <option value="tool">Dev Tool</option>
              </select>
              <select
                className="select"
                aria-label="Target AI"
                value={dcTarget}
                onChange={(e) => setDcTarget(e.target.value as DataCenterItem['targetAgent'])}
              >
                <option value="both">Antigravity & AI Studio</option>
                <option value="antigravity">Antigravity</option>
                <option value="ai-studio">Google AI Studio</option>
              </select>
            </div>
            <input
              className="input"
              placeholder="Why did you save this?"
              value={dcSummary}
              onChange={(e) => setDcSummary(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary">
              <Plus size={15} /> Store in Data Center
            </button>
          </form>

          <div className="list-stack">
            {filteredItems.map((item) => {
              const safeHref = sanitizeHttpUrl(item.url);
              return (
                <div key={item.id} className="surface-block field-group">
                  <div className="surface-row">
                    <div style={{ minWidth: 0 }}>
                      <h3 style={{ fontSize: 15 }}>{item.title}</h3>
                      <div className="tag-row" style={{ marginTop: 5 }}>
                        <span className="tag sage">{item.category}</span>
                        <span className="tag brass">{item.targetAgent}</span>
                        <span className="tag">{item.status}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label="Delete item"
                      onClick={() =>
                        updateState((prev) => ({
                          ...prev,
                          dataCenterItems: prev.dataCenterItems.filter((x) => x.id !== item.id),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>{item.summary}</p>

                  {safeHref && (
                    <a className="inline-link" href={safeHref} target="_blank" rel="noopener noreferrer">
                      Open saved link <ExternalLink size={13} />
                    </a>
                  )}

                  <div className="input-row" style={{ flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyPrompt(item)}>
                      {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                      {copiedId === item.id ? 'Copied Prompt' : 'Copy Prompt'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        updateState((prev) => ({
                          ...prev,
                          dataCenterItems: prev.dataCenterItems.map((x) =>
                            x.id === item.id ? { ...x, status: 'sent' } : x
                          ),
                        }));
                        onSendToPhoenixAI(
                          `From my Data Center vault — "${item.title}": ${item.summary}\n${item.url ? `Link: ${item.url}\n` : ''}${item.promptSnippet}`
                        );
                      }}
                    >
                      <Sparkles size={14} /> Ask Phoenix AI
                    </button>
                    {item.status !== 'sent' && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            dataCenterItems: prev.dataCenterItems.map((x) =>
                              x.id === item.id ? { ...x, status: 'sent' } : x
                            ),
                          }))
                        }
                      >
                        <Send size={13} /> Mark Sent
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {tab === 'projects' && (
        <>
          <form className="surface-block field-group" onSubmit={addProject}>
            <div className="section-label">Track Antigravity, AI Studio & Vercel projects</div>
            <div className="input-grid-2">
              <input
                className="input"
                placeholder="Project name"
                value={projName}
                onChange={(e) => setProjName(e.target.value)}
              />
              <select
                className="select"
                aria-label="Platform"
                value={projPlatform}
                onChange={(e) => setProjPlatform(e.target.value as AIProjectLink['platform'])}
              >
                <option value="antigravity">Antigravity</option>
                <option value="ai-studio">Google AI Studio</option>
                <option value="github">GitHub</option>
                <option value="vercel">Vercel</option>
              </select>
            </div>
            <input
              className="input"
              placeholder="Project URL (https://...)"
              value={projUrl}
              onChange={(e) => setProjUrl(e.target.value)}
            />
            <input
              className="input"
              placeholder="Current milestone or notes"
              value={projNotes}
              onChange={(e) => setProjNotes(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={15} /> Add Project
            </button>
          </form>

          <div className="list-stack">
            {state.aiProjects.map((p) => {
              const safeHref = sanitizeHttpUrl(p.url);
              return (
                <div key={p.id} className="list-item">
                  <div className="list-item-main">
                    <div className="list-item-title">{p.name}</div>
                    <div className="tag-row" style={{ marginTop: 4 }}>
                      <span className="tag ember">{p.platform}</span>
                      <span className="tag">{p.status}</span>
                    </div>
                    {p.notes && <div className="list-item-meta">{p.notes}</div>}
                    {safeHref && (
                      <a
                        className="inline-link"
                        style={{ marginTop: 6 }}
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Launch workspace <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label="Delete project"
                    onClick={() =>
                      updateState((prev) => ({ ...prev, aiProjects: prev.aiProjects.filter((x) => x.id !== p.id) }))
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
    </>
  );
};
