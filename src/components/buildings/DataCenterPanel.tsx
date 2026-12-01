import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  ClipboardPaste,
  Copy,
  ExternalLink,
  FolderGit2,
  Link2,
  MoreHorizontal,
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

function guessCategoryFromUrl(rawUrl: string): DataCenterItem['category'] {
  const clean = sanitizeHttpUrl(rawUrl);
  if (!clean) return 'skill';
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    const full = clean.toLowerCase();
    if (full.includes('mcp') || host.includes('smithery.ai')) return 'connector';
    if (host.includes('n8n.io') || host.includes('make.com') || host.includes('zapier.com')) {
      return 'workflow';
    }
    if (host.includes('chatgpt.com') || host.includes('claude.ai') || full.includes('prompt')) {
      return 'prompt';
    }
    if (
      host.includes('github.com') ||
      host.includes('gitlab.com') ||
      host.includes('huggingface.co') ||
      host.includes('npmjs.com') ||
      host.includes('vercel.com')
    ) {
      return 'tool';
    }
    if (
      host.includes('instagram.com') ||
      host.includes('tiktok.com') ||
      host.includes('youtube.com') ||
      host.includes('youtu.be')
    ) {
      return 'skill';
    }
  } catch {
    // Ignore malformed URL
  }
  return 'skill';
}

function guessCategoryFromTitle(title: string): DataCenterItem['category'] | null {
  const lower = title.toLowerCase();
  if (/\b(prompt|prompts)\b/.test(lower)) return 'prompt';
  if (/\b(mcp|connector|connectors)\b/.test(lower)) return 'connector';
  if (/\b(workflow|automation|n8n|zapier)\b/.test(lower)) return 'workflow';
  if (/\b(tool|cli|sdk|repo|library|extension)\b/.test(lower)) return 'tool';
  return null;
}

function readDeepLinkSaveParams(): { hasSave: boolean; url: string; title: string } {
  if (typeof window === 'undefined') return { hasSave: false, url: '', title: '' };
  const params = new URLSearchParams(window.location.search);
  const rawSave = params.get('save');
  if (!rawSave) return { hasSave: false, url: '', title: '' };
  const cleanUrl = sanitizeHttpUrl(rawSave) || rawSave.trim().slice(0, 1000);
  const rawTitle = (params.get('title') || '').trim().slice(0, 300);
  return { hasSave: true, url: cleanUrl, title: rawTitle };
}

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
  const [initialSave] = useState(readDeepLinkSaveParams);
  const [tab, setTab] = useState<DcTab>('inbox');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedDigest, setCopiedDigest] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | DataCenterItem['category']>('all');
  const [showArchived, setShowArchived] = useState(false);

  // Collapsible forms (progressive disclosure)
  const [showSaveItem, setShowSaveItem] = useState(initialSave.hasSave);
  const [showAddProject, setShowAddProject] = useState(false);

  const [dcTitle, setDcTitle] = useState(initialSave.title);
  const [dcUrl, setDcUrl] = useState(initialSave.url);
  const [dcCat, setDcCat] = useState<DataCenterItem['category']>(() =>
    initialSave.hasSave ? guessCategoryFromUrl(initialSave.url) : 'skill'
  );
  const [dcTarget, setDcTarget] = useState<DataCenterItem['targetAgent']>('both');
  const [dcSummary, setDcSummary] = useState('');

  const [projName, setProjName] = useState('');
  const [projPlatform, setProjPlatform] = useState<AIProjectLink['platform']>('antigravity');
  const [projUrl, setProjUrl] = useState('');
  const [projNotes, setProjNotes] = useState('');

  const fetchSeqRef = useRef(0);

  const fetchNoembedMeta = useCallback(async (rawUrl: string) => {
    const clean = sanitizeHttpUrl(rawUrl);
    if (!clean) return;
    const seq = ++fetchSeqRef.current;
    try {
      const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(clean)}`);
      if (!res.ok || seq !== fetchSeqRef.current) return;
      const data = (await res.json()) as { title?: unknown };
      if (seq !== fetchSeqRef.current) return;
      if (typeof data?.title === 'string') {
        const fetchedTitle = data.title.trim();
        if (fetchedTitle) {
          setDcTitle((prev) => (prev.trim() ? prev : fetchedTitle));
          const titleCat = guessCategoryFromTitle(fetchedTitle);
          if (titleCat) {
            setDcCat(titleCat);
          }
        }
      }
    } catch {
      // Fail silently on network/CORS/parse errors
    }
  }, []);

  const handleUrlMetadataLookup = useCallback(
    (rawUrl: string) => {
      const clean = sanitizeHttpUrl(rawUrl);
      if (!clean) return;
      setDcCat(guessCategoryFromUrl(clean));
      void fetchNoembedMeta(clean);
    },
    [fetchNoembedMeta]
  );

  // Clean ?save= deep-link query string on mount and auto-fetch title if missing
  useEffect(() => {
    if (!initialSave.hasSave) return;
    window.history.replaceState({}, '', window.location.pathname);
    if (!initialSave.url || initialSave.title) return;
    const clean = sanitizeHttpUrl(initialSave.url);
    if (!clean) return;

    let cancelled = false;
    fetch(`https://noembed.com/embed?url=${encodeURIComponent(clean)}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ title?: unknown }>) : null))
      .then((data) => {
        if (cancelled || typeof data?.title !== 'string') return;
        const fetchedTitle = data.title.trim();
        if (!fetchedTitle) return;
        setDcTitle((prev) => (prev.trim() ? prev : fetchedTitle));
        const titleCat = guessCategoryFromTitle(fetchedTitle);
        if (titleCat) {
          setDcCat(titleCat);
        }
      })
      .catch(() => {
        // Fail silently
      });

    return () => {
      cancelled = true;
    };
  }, [initialSave]);

  // Close overflow menu on outside pointerdown or Escape
  useEffect(() => {
    if (!openMenuId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('[data-dc-overflow-menu]')) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  const handleClipboardPaste = async () => {
    try {
      if (!navigator.clipboard?.readText) return;
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return;
      setDcUrl(text);
      handleUrlMetadataLookup(text);
    } catch {
      // Clipboard unavailable or denied; fail silently
    }
  };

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
                <div className="field-group">
                  <label htmlFor="dc-save-url" className="field-label">Source URL</label>
                  <div className="input-row">
                    <input
                      id="dc-save-url"
                      className="input"
                      placeholder="Reel, YouTube, or GitHub URL"
                      value={dcUrl}
                      onPaste={(e) => {
                        const pasted = e.clipboardData?.getData('text')?.trim();
                        if (pasted) {
                          handleUrlMetadataLookup(pasted);
                        }
                      }}
                      onChange={(e) => {
                        const next = e.target.value;
                        setDcUrl(next);
                        if (/^https?:\/\/\S+\.\S+/i.test(next.trim()) && next.length - dcUrl.length > 6) {
                          handleUrlMetadataLookup(next);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleClipboardPaste()}
                      aria-label="Paste URL from clipboard"
                    >
                      <ClipboardPaste size={14} aria-hidden="true" /> Paste
                    </button>
                  </div>
                </div>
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
              ) : !hasActiveFilter && archivedCount > 0 ? (
                <>
                  <Archive size={20} color="var(--b-accent)" aria-hidden="true" />
                  <div>All saved items are archived.</div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => setShowArchived(true)}
                    >
                      View Archived ({archivedCount})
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
              {filteredItems.map((item, idx) => {
                const safeHref = sanitizeHttpUrl(item.url);
                const isMenuOpen = openMenuId === item.id;
                const openUpward = idx === filteredItems.length - 1 && filteredItems.length > 1;
                return (
                  <div key={item.id} className="panel-section">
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

                    <p style={{ fontSize: 'var(--text-sm)', color: 'var(--ink-secondary)' }}>{item.summary}</p>

                    {safeHref && (
                      <a className="inline-link" href={safeHref} target="_blank" rel="noopener noreferrer">
                        Open saved link <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}

                    <div className="surface-row" style={{ gap: 'var(--sp-2)' }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ flex: 1 }}
                        onClick={() => copyPrompt(item)}
                      >
                        {copiedId === item.id ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                        {copiedId === item.id ? 'Copied' : 'Copy Prompt'}
                      </button>

                      <div style={{ position: 'relative' }} data-dc-overflow-menu>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          aria-haspopup="menu"
                          aria-expanded={isMenuOpen}
                          aria-label={`More actions for ${item.title}`}
                          onClick={() => setOpenMenuId((curr) => (curr === item.id ? null : item.id))}
                        >
                          <MoreHorizontal size={15} aria-hidden="true" />
                        </button>

                        {isMenuOpen && (
                          <div
                            role="menu"
                            aria-label={`Actions for ${item.title}`}
                            style={{
                              position: 'absolute',
                              right: 0,
                              ...(openUpward ? { bottom: 'calc(100% + 6px)' } : { top: 'calc(100% + 6px)' }),
                              minWidth: 184,
                              padding: 4,
                              background: 'var(--bg-raised)',
                              border: '1px solid var(--line-default)',
                              borderRadius: 'var(--rad-control)',
                              boxShadow: 'var(--shadow-float)',
                              zIndex: 25,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 2,
                            }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              className="btn btn-ghost btn-sm"
                              style={{ justifyContent: 'flex-start', width: '100%' }}
                              onClick={() => {
                                setOpenMenuId(null);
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
                                role="menuitem"
                                className="btn btn-ghost btn-sm"
                                style={{ justifyContent: 'flex-start', width: '100%' }}
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setItemStatus(item.id, 'sent');
                                }}
                              >
                                <Send size={14} aria-hidden="true" /> Mark Sent
                              </button>
                            )}

                            <button
                              type="button"
                              role="menuitem"
                              className="btn btn-ghost btn-sm"
                              style={{ justifyContent: 'flex-start', width: '100%' }}
                              onClick={() => {
                                setOpenMenuId(null);
                                setItemStatus(item.id, item.status === 'archived' ? 'inbox' : 'archived');
                              }}
                            >
                              {item.status === 'archived' ? (
                                <>
                                  <RotateCcw size={14} aria-hidden="true" /> Restore
                                </>
                              ) : (
                                <>
                                  <Archive size={14} aria-hidden="true" /> Archive
                                </>
                              )}
                            </button>

                            <div style={{ height: 1, background: 'var(--line-subtle)', margin: '2px 6px' }} />

                            <button
                              type="button"
                              role="menuitem"
                              className="btn btn-ghost btn-sm"
                              style={{
                                justifyContent: 'flex-start',
                                width: '100%',
                                color: 'var(--semantic-danger-text)',
                              }}
                              onClick={() => {
                                setOpenMenuId(null);
                                updateState((prev) => ({
                                  ...prev,
                                  dataCenterItems: prev.dataCenterItems.filter((x) => x.id !== item.id),
                                }));
                              }}
                            >
                              <Trash2 size={14} aria-hidden="true" /> Delete
                            </button>
                          </div>
                        )}
                      </div>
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
