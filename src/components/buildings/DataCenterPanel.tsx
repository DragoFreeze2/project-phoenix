import React, { useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Copy,
  ExternalLink,
  FolderGit2,
  Link2,
  Plus,
  RotateCcw,
  Search,
  Send,
  Server,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { usePhoenix } from '../../store/phoenixContext';
import type { AIProjectLink, DataCenterItem } from '../../types/phoenix';
import { newId, sanitizeHttpUrl } from '../../utils/safety';

type DcTab = 'inbox' | 'projects';

interface DataCenterPanelProps {
  onOpenShareRouter: () => void;
  onSendToPhoenixAI: (promptText: string) => void;
}

const DC_TABS: Array<{ id: DcTab; label: string }> = [
  { id: 'inbox', label: 'AI Reels Vault' },
  { id: 'projects', label: 'AI Projects' },
];

const CATEGORY_LABELS: Record<'all' | DataCenterItem['category'], string> = {
  all: 'All',
  skill: 'Skill',
  prompt: 'Prompt',
  connector: 'Connector',
  workflow: 'Workflow',
  tool: 'Tool',
};

const AGENT_LABELS: Record<DataCenterItem['targetAgent'], string> = {
  antigravity: 'Antigravity',
  'ai-studio': 'AI Studio',
  both: 'AG + AI Studio',
};

const ITEM_STATUS_LABELS: Record<DataCenterItem['status'], string> = {
  inbox: 'Inbox',
  sent: 'Sent',
  archived: 'Archived',
};

const PLATFORM_LABELS: Record<AIProjectLink['platform'], string> = {
  antigravity: 'Antigravity',
  'ai-studio': 'AI Studio',
  github: 'GitHub',
  vercel: 'Vercel',
};

const PROJECT_STATUS_ORDER: AIProjectLink['status'][] = ['idea', 'active', 'shipped'];

const PROJECT_STATUS_LABELS: Record<AIProjectLink['status'], string> = {
  idea: 'Idea',
  active: 'Active',
  shipped: 'Shipped',
};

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
  const [showArchived, setShowArchived] = useState(false);

  // Collapsible forms (progressive disclosure)
  const [showSaveItem, setShowSaveItem] = useState(false);
  const [showAddProject, setShowAddProject] = useState(false);

  const [dcTitle, setDcTitle] = useState('');
  const [dcUrl, setDcUrl] = useState('');
  const [dcCat, setDcCat] = useState<DataCenterItem['category']>('skill');
  const [dcTarget, setDcTarget] = useState<DataCenterItem['targetAgent']>('both');
  const [dcSummary, setDcSummary] = useState('');

  const [projName, setProjName] = useState('');
  const [projPlatform, setProjPlatform] = useState<AIProjectLink['platform']>('antigravity');
  const [projUrl, setProjUrl] = useState('');
  const [projNotes, setProjNotes] = useState('');

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setTab((prev) => (prev === 'inbox' ? 'projects' : 'inbox'));
  };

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
    setShowSaveItem(false);
  };

  const setItemStatus = (id: string, status: DataCenterItem['status']) => {
    updateState((prev) => ({
      ...prev,
      dataCenterItems: prev.dataCenterItems.map((x) => (x.id === id ? { ...x, status } : x)),
    }));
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
    setShowAddProject(false);
  };

  const cycleProjectStatus = (id: string) => {
    updateState((prev) => ({
      ...prev,
      aiProjects: prev.aiProjects.map((p) => {
        if (p.id !== id) return p;
        const nextIdx = (PROJECT_STATUS_ORDER.indexOf(p.status) + 1) % PROJECT_STATUS_ORDER.length;
        return { ...p, status: PROJECT_STATUS_ORDER[nextIdx] };
      }),
    }));
  };

  const copyPrompt = async (item: DataCenterItem) => {
    const text = `${item.promptSnippet}${item.url ? `\nReference: ${item.url}` : ''}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 1800);
    } catch {
      // Clipboard unavailable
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
          `${idx + 1}. [${CATEGORY_LABELS[item.category]} -> ${AGENT_LABELS[item.targetAgent]}] ${item.title}\n   Notes: ${item.summary}${item.url ? `\n   Link: ${item.url}` : ''}`
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(digest);
      setCopiedDigest(true);
      window.setTimeout(() => setCopiedDigest(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const inboxCount = state.dataCenterItems.filter((i) => i.status === 'inbox').length;
  const archivedCount = state.dataCenterItems.filter((i) => i.status === 'archived').length;
  const filteredItems = state.dataCenterItems.filter((item) => {
    if (!showArchived && item.status === 'archived') return false;
    if (showArchived && item.status !== 'archived') return false;
    if (catFilter !== 'all' && item.category !== catFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return item.title.toLowerCase().includes(q) || item.summary.toLowerCase().includes(q);
  });

  const hasActiveFilter = catFilter !== 'all' || search.trim().length > 0 || showArchived;

  return (
    <div className="panel-stack">
      {/* Clean Vault Header */}
      <div className="surface-block surface-row stack-xs">
        <div className="row" style={{ gap: 'var(--sp-3)', minWidth: 0 }}>
          <Server size={18} color="var(--b-accent)" style={{ flexShrink: 0 }} aria-hidden="true" />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 'var(--text-base)' }}>AI Reels Vault</div>
            <div className="meta-row" style={{ marginTop: 2 }}>
              <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--b-accent-text)' }}>
                {inboxCount} queued
              </span>
              {archivedCount > 0 && (
                <span className="mono" style={{ fontSize: 'var(--text-xs)', color: 'var(--ink-muted)' }}>
                  {archivedCount} archived
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="row">
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenShareRouter}>
            <Link2 size={14} aria-hidden="true" /> Route Link
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={inboxCount === 0}
            onClick={copyInboxDigest}
          >
            {copiedDigest ? <Check size={14} aria-hidden="true" /> : <ClipboardList size={14} aria-hidden="true" />}
            {copiedDigest ? 'Copied' : 'Copy Digest'}
          </button>
        </div>
      </div>

      {/* WAI-ARIA Tab Bar */}
      <div className="tab-bar" role="tablist" aria-label="Data Center sections" onKeyDown={handleTabKeyDown}>
        {DC_TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab-btn ${tab === item.id ? 'active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.id === 'inbox'
              ? `AI Reels Vault (${state.dataCenterItems.length})`
              : `AI Projects (${state.aiProjects.length})`}
          </button>
        ))}
      </div>

      {tab === 'inbox' && (
        <>
          {/* Search + Horizontally Scrollable Single-Row Capitalized Filter Chips */}
          <div className="field-group">
            <input
              className="input"
              aria-label="Search saved AI items"
              placeholder="Search saved skills, prompts, connectors..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div
              className="chip-scroll-strip"
              role="group"
              aria-label="Filter by category"
            >
              {(['all', 'skill', 'prompt', 'connector', 'workflow', 'tool'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={!showArchived && catFilter === c}
                  className={`btn btn-sm ${!showArchived && catFilter === c ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    setShowArchived(false);
                    setCatFilter(c);
                  }}
                >
                  {CATEGORY_LABELS[c]}
                </button>
              ))}
              {archivedCount > 0 && (
                <button
                  type="button"
                  aria-pressed={showArchived}
                  className={`btn btn-sm ${showArchived ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setShowArchived((v) => !v)}
                >
                  Archived ({archivedCount})
                </button>
              )}
            </div>
          </div>

          {/* Collapsible + Save Item Form */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showSaveItem}
              onClick={() => setShowSaveItem((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Save Item Manually</span>
              </span>
              {showSaveItem ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showSaveItem && (
              <form className="disclosure-body" onSubmit={addItem}>
                <label className="field-group">
                  <span className="field-label">Title</span>
                  <input
                    className="input"
                    placeholder="e.g. MCP Connector or Prompt Skill"
                    value={dcTitle}
                    onChange={(e) => setDcTitle(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Source URL</span>
                  <input
                    className="input"
                    placeholder="Reel, YouTube, or GitHub URL"
                    value={dcUrl}
                    onChange={(e) => setDcUrl(e.target.value)}
                  />
                </label>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Category</span>
                    <select
                      className="select"
                      value={dcCat}
                      onChange={(e) => setDcCat(e.target.value as DataCenterItem['category'])}
                    >
                      <option value="skill">Skill</option>
                      <option value="prompt">Prompt</option>
                      <option value="connector">Connector</option>
                      <option value="workflow">Workflow</option>
                      <option value="tool">Dev Tool</option>
                    </select>
                  </label>
                  <label className="field-group">
                    <span className="field-label">Target AI</span>
                    <select
                      className="select"
                      value={dcTarget}
                      onChange={(e) => setDcTarget(e.target.value as DataCenterItem['targetAgent'])}
                    >
                      <option value="both">Both (AG + Studio)</option>
                      <option value="antigravity">Antigravity</option>
                      <option value="ai-studio">AI Studio</option>
                    </select>
                  </label>
                </div>
                <label className="field-group">
                  <span className="field-label">Why You Saved This</span>
                  <input
                    className="input"
                    placeholder="Key takeaway or how to use it"
                    value={dcSummary}
                    onChange={(e) => setDcSummary(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Save to Vault
                </button>
              </form>
            )}
          </div>

          {/* Saved Reels Immediately Visible First */}
          {filteredItems.length === 0 ? (
            <div className="empty-state">
              {state.dataCenterItems.length === 0 ? (
                <>
                  <Server size={22} color="var(--b-accent)" aria-hidden="true" />
                  <div>Your AI Reels Vault is empty. Route an AI Reel or save a skill, prompt, or connector.</div>
                  <div className="row">
                    <button type="button" className="btn btn-primary btn-sm" onClick={onOpenShareRouter}>
                      Route Link
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowSaveItem(true)}>
                      + Save Item
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Search size={20} color="var(--b-accent)" aria-hidden="true" />
                  <div>No saved items match your current filter.</div>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setSearch('');
                        setCatFilter('all');
                        setShowArchived(false);
                      }}
                    >
                      Clear Filters
                    </button>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="panel-stack">
              {filteredItems.map((item) => {
                const safeHref = sanitizeHttpUrl(item.url);
                return (
                  <div key={item.id} className="panel-section">
                    <div className="surface-row">
                      <div style={{ minWidth: 0 }}>
                        <h3 style={{ fontSize: 'var(--text-base)' }}>{item.title}</h3>
                        <div className="tag-row" style={{ marginTop: 6 }}>
                          <span className="tag tag-accent">{CATEGORY_LABELS[item.category]}</span>
                          <span className="tag tag-warn">{AGENT_LABELS[item.targetAgent]}</span>
                          <span className={`tag ${item.status === 'sent' ? 'tag-ok' : ''}`}>
                            {ITEM_STATUS_LABELS[item.status]}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete ${item.title}`}
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            dataCenterItems: prev.dataCenterItems.filter((x) => x.id !== item.id),
                          }))
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>

                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>{item.summary}</p>

                    {safeHref && (
                      <a className="inline-link" href={safeHref} target="_blank" rel="noopener noreferrer">
                        Open saved link <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}

                    <div className="row-wrap">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => copyPrompt(item)}>
                        {copiedId === item.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        {copiedId === item.id ? 'Copied' : 'Copy Prompt'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          setItemStatus(item.id, 'sent');
                          onSendToPhoenixAI(
                            `From my Data Center vault — "${item.title}": ${item.summary}\n${item.url ? `Link: ${item.url}\n` : ''}${item.promptSnippet}`
                          );
                        }}
                      >
                        <Sparkles size={14} aria-hidden="true" /> Ask Phoenix AI
                      </button>
                      {item.status === 'inbox' && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setItemStatus(item.id, 'sent')}
                        >
                          <Send size={13} aria-hidden="true" /> Mark Sent
                        </button>
                      )}
                      {item.status !== 'archived' ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => setItemStatus(item.id, 'archived')}
                        >
                          <Archive size={13} aria-hidden="true" /> Archive
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setItemStatus(item.id, 'inbox')}
                        >
                          <RotateCcw size={13} aria-hidden="true" /> Restore
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'projects' && (
        <>
          {/* Collapsible + Add Project Form */}
          <div className="panel-section">
            <button
              type="button"
              className="disclosure-bar"
              aria-expanded={showAddProject}
              onClick={() => setShowAddProject((v) => !v)}
            >
              <span className="row">
                <Plus size={15} color="var(--b-accent-text)" aria-hidden="true" />
                <span>Add AI Project</span>
              </span>
              {showAddProject ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
            </button>

            {showAddProject && (
              <form className="disclosure-body" onSubmit={addProject}>
                <div className="grid-2">
                  <label className="field-group">
                    <span className="field-label">Project Name</span>
                    <input
                      className="input"
                      placeholder="e.g. Project Phoenix"
                      value={projName}
                      onChange={(e) => setProjName(e.target.value)}
                    />
                  </label>
                  <label className="field-group">
                    <span className="field-label">Platform</span>
                    <select
                      className="select"
                      value={projPlatform}
                      onChange={(e) => setProjPlatform(e.target.value as AIProjectLink['platform'])}
                    >
                      <option value="antigravity">Antigravity</option>
                      <option value="ai-studio">AI Studio</option>
                      <option value="github">GitHub</option>
                      <option value="vercel">Vercel</option>
                    </select>
                  </label>
                </div>
                <label className="field-group">
                  <span className="field-label">Workspace URL</span>
                  <input
                    className="input"
                    placeholder="https://..."
                    value={projUrl}
                    onChange={(e) => setProjUrl(e.target.value)}
                  />
                </label>
                <label className="field-group">
                  <span className="field-label">Milestone / Notes</span>
                  <input
                    className="input"
                    placeholder="Current focus or next deploy"
                    value={projNotes}
                    onChange={(e) => setProjNotes(e.target.value)}
                  />
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} aria-hidden="true" /> Add Project
                </button>
              </form>
            )}
          </div>

          {/* AI Projects List Visible First */}
          {state.aiProjects.length === 0 ? (
            <div className="empty-state">
              <FolderGit2 size={22} color="var(--b-accent)" aria-hidden="true" />
              <div>No AI projects linked yet. Track your Antigravity, AI Studio, GitHub, or Vercel builds.</div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowAddProject(true)}>
                <Plus size={14} aria-hidden="true" /> Add Project
              </button>
            </div>
          ) : (
            <div className="panel-section">
              <div className="hairline-list">
                {state.aiProjects.map((p) => {
                  const safeHref = sanitizeHttpUrl(p.url);
                  const statusStyle: React.CSSProperties =
                    p.status === 'shipped'
                      ? {
                          background: 'var(--semantic-ok-soft)',
                          color: 'var(--semantic-ok-text)',
                          border: '1px solid var(--semantic-ok-border)',
                        }
                      : p.status === 'active'
                      ? {
                          background: 'var(--b-accent-soft)',
                          color: 'var(--b-accent-text)',
                          border: '1px solid var(--b-accent-border)',
                        }
                      : {};

                  return (
                    <div key={p.id} className="hairline-row">
                      <div className="list-item-main">
                        <div className="list-item-title">{p.name}</div>
                        <div className="meta-row" style={{ marginTop: 6 }}>
                          <span className="tag tag-accent">{PLATFORM_LABELS[p.platform]}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            style={{ fontSize: 'var(--text-xs)', ...statusStyle }}
                            title="Tap to cycle project status"
                            onClick={() => cycleProjectStatus(p.id)}
                          >
                            {PROJECT_STATUS_LABELS[p.status]}
                          </button>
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
                            Launch workspace <ExternalLink size={13} aria-hidden="true" />
                          </a>
                        )}
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        aria-label={`Delete project ${p.name}`}
                        onClick={() =>
                          updateState((prev) => ({
                            ...prev,
                            aiProjects: prev.aiProjects.filter((x) => x.id !== p.id),
                          }))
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
    </div>
  );
};
