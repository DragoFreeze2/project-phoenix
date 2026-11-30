import React, { useEffect, useRef, useState } from 'react';
import { Check, ChefHat, Layers, Link2, Server, Sparkles, X } from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { classifyLinkHeuristic, classifySharedVideo, type ClassifiedLinkResult } from '../services/gemini';
import { usePhoenix } from '../store/phoenixContext';
import type { BuildingId, DataCenterItem, RecipeItem } from '../types/phoenix';
import { extractFirstUrl, newId, sanitizeHttpUrl } from '../utils/safety';
import { playWarmChime } from '../utils/sound';

interface ShareRouterModalProps {
  initialUrl?: string;
  initialNote?: string;
  onClose: () => void;
  onRouted: (building: BuildingId) => void;
}

type ClassificationWithOptionalReason = ClassifiedLinkResult & { errorReason?: string };

export const ShareRouterModal: React.FC<ShareRouterModalProps> = ({
  initialUrl = '',
  initialNote = '',
  onClose,
  onRouted,
}) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [noteInput, setNoteInput] = useState(initialNote);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<ClassificationWithOptionalReason | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalFocusTrap(dialogRef, true);

  // Bulk Telegram/WhatsApp Saved Messages paste
  const [bulkText, setBulkText] = useState('');
  const [bulkSummary, setBulkSummary] = useState('');

  const runClassify = async (u = urlInput, n = noteInput) => {
    const cleanUrl = sanitizeHttpUrl(u) || extractFirstUrl(n);
    if (!cleanUrl && !n.trim()) return;
    setAnalyzing(true);
    try {
      const classified = (await classifySharedVideo(
        cleanUrl,
        n.trim(),
        state.settings.geminiApiKey,
        state.settings.geminiModel
      )) as ClassificationWithOptionalReason;
      setResult(classified);
      if (cleanUrl && !u) setUrlInput(cleanUrl);
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (!initialUrl && !initialNote) return;
    let cancelled = false;
    const cleanUrl = sanitizeHttpUrl(initialUrl) || extractFirstUrl(initialNote);
    if (!cleanUrl && !initialNote.trim()) return;

    classifySharedVideo(
      cleanUrl,
      initialNote.trim(),
      state.settings.geminiApiKey,
      state.settings.geminiModel
    ).then((classified) => {
      if (!cancelled) setResult(classified as ClassificationWithOptionalReason);
    });
    return () => {
      cancelled = true;
    };
  }, [initialUrl, initialNote, state.settings.geminiApiKey, state.settings.geminiModel]);

  const commitRoute = () => {
    if (!result) return;
    const safeUrl = sanitizeHttpUrl(urlInput) || extractFirstUrl(noteInput);
    playWarmChime(state.settings.soundEnabled);

    if (result.destination === 'gym') {
      const newRecipe: RecipeItem = {
        id: newId('rec'),
        title: result.title,
        sourceUrl: safeUrl,
        tags: result.tags,
        ingredients: result.ingredients ?? [],
        notes: result.summary,
        calories: result.estimatedCalories,
        protein: result.estimatedProtein,
        createdAt: todayKey,
      };
      updateState((prev) => ({
        ...prev,
        recipes: [newRecipe, ...prev.recipes],
      }));
      onRouted('gym');
    } else {
      const newItem: DataCenterItem = {
        id: newId('dc'),
        title: result.title,
        url: safeUrl,
        category: result.dataCategory ?? 'skill',
        targetAgent: result.targetAgent ?? 'both',
        summary: result.summary,
        promptSnippet:
          result.promptSnippet ?? `Review "${result.title}" and apply it to my workflow.`,
        status: 'inbox',
        createdAt: todayKey,
      };
      updateState((prev) => ({
        ...prev,
        dataCenterItems: [newItem, ...prev.dataCenterItems],
      }));
      onRouted('datacenter');
    }
    onClose();
  };

  const commitBulkImport = () => {
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 3)
      .slice(0, 40);
    if (lines.length === 0) return;

    const addedRecipes: RecipeItem[] = [];
    const addedDc: DataCenterItem[] = [];

    for (const line of lines) {
      const url = extractFirstUrl(line);
      const rawMatch = line.match(/https?:\/\/[^\s<>"']+/i)?.[0] ?? url;
      const note = rawMatch ? line.replace(rawMatch, '').trim() : line;
      const cls = classifyLinkHeuristic(url, note);

      if (cls.destination === 'gym') {
        addedRecipes.unshift({
          id: newId('rec'),
          title: cls.title,
          sourceUrl: url,
          tags: cls.tags,
          ingredients: cls.ingredients ?? [],
          notes: cls.summary,
          createdAt: todayKey,
        });
      } else {
        addedDc.unshift({
          id: newId('dc'),
          title: cls.title,
          url,
          category: cls.dataCategory ?? 'skill',
          targetAgent: cls.targetAgent ?? 'both',
          summary: cls.summary,
          promptSnippet: cls.promptSnippet ?? `Review "${cls.title}"`,
          status: 'inbox',
          createdAt: todayKey,
        });
      }
    }

    const nutritionCount = addedRecipes.length;
    const dcCount = addedDc.length;

    updateState((prev) => ({
      ...prev,
      recipes: [...addedRecipes, ...prev.recipes],
      dataCenterItems: [...addedDc, ...prev.dataCenterItems],
    }));

    playWarmChime(state.settings.soundEnabled);
    setBulkText('');
    setBulkSummary(`Sorted ${lines.length} saved links: ${nutritionCount} to Gym Nutrition, ${dcCount} to Data Center.`);
  };

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-router-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} tabIndex={-1} className="modal-card" data-building={result?.destination ?? 'townhall'}>
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box">
              <Link2 size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="share-router-title">Smart Reel Router</h2>
              <div className="sheet-subtitle">Auto-sort shared links to Gym Nutrition or Data Center</div>
            </div>
          </div>
          <button type="button" className="sheet-close-btn" aria-label="Close router" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="sheet-body">
          <div
            className="tab-bar"
            role="tablist"
            aria-label="Router mode"
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                setMode((prev) => (prev === 'single' ? 'bulk' : 'single'));
              }
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'single'}
              className={`tab-btn ${mode === 'single' ? 'active' : ''}`}
              onClick={() => setMode('single')}
            >
              Single Reel
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'bulk'}
              className={`tab-btn ${mode === 'bulk' ? 'active' : ''}`}
              onClick={() => setMode('bulk')}
            >
              Bulk Saved Messages
            </button>
          </div>

          {mode === 'single' ? (
            <>
              <label className="field-group">
                <span className="field-label">Video / Reel / Post URL</span>
                <input
                  type="url"
                  className="input"
                  placeholder="Instagram, TikTok, YouTube, GitHub URL"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                />
              </label>

              <label className="field-group">
                <span className="field-label">Caption or quick note</span>
                <textarea
                  className="textarea"
                  rows={2}
                  placeholder="e.g. High protein chicken marinade... or Claude MCP workflow skill..."
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                />
              </label>

              <button
                type="button"
                className="btn btn-primary"
                disabled={analyzing || (!urlInput.trim() && !noteInput.trim())}
                onClick={() => void runClassify()}
              >
                <Sparkles size={16} aria-hidden="true" />
                {analyzing
                  ? 'Analyzing link...'
                  : state.settings.geminiApiKey
                  ? 'Analyze with Gemini'
                  : 'Auto-Classify Link'}
              </button>

              {result && (
                <div className="panel-section">
                  <div className="router-dest-header">
                    <span className="field-label">
                      Destination ({result.usedAI ? 'Gemini' : 'Local smart match'})
                    </span>
                    <div className="router-dest-grid">
                      <button
                        type="button"
                        className={`btn btn-sm ${result.destination === 'gym' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setResult({ ...result, destination: 'gym' })}
                      >
                        <ChefHat size={14} aria-hidden="true" /> Gym Nutrition
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${result.destination === 'datacenter' ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => setResult({ ...result, destination: 'datacenter' })}
                      >
                        <Server size={14} aria-hidden="true" /> Data Center
                      </button>
                    </div>
                  </div>

                  {result.errorReason && (
                    <p className="router-fallback-note">
                      Gemini fallback: {result.errorReason}
                    </p>
                  )}

                  <label className="field-group">
                    <span className="field-label">Title</span>
                    <input
                      className="input"
                      value={result.title}
                      onChange={(e) => setResult({ ...result, title: e.target.value })}
                    />
                  </label>

                  <label className="field-group">
                    <span className="field-label">Summary / Notes</span>
                    <textarea
                      className="textarea"
                      rows={2}
                      value={result.summary}
                      onChange={(e) => setResult({ ...result, summary: e.target.value })}
                    />
                  </label>
                </div>
              )}
            </>
          ) : (
            <div className="panel-section">
              <div className="field-label">
                Dump Telegram / WhatsApp Saved Messages (one link per line)
              </div>
              <p className="modal-help-copy">
                Paste up to 40 links with optional notes on each line. Recipe videos file into Gym Nutrition; AI skills, prompts &amp; connectors go straight to The Data Center.
              </p>
              <textarea
                className="textarea"
                rows={5}
                placeholder={`https://instagram.com/reel/abc High protein chicken pasta recipe\nhttps://youtube.com/shorts/xyz New MCP connector prompt for AI Studio`}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={!bulkText.trim()}
                onClick={commitBulkImport}
              >
                <Layers size={16} aria-hidden="true" /> Auto-Sort &amp; Import Batch
              </button>
              {bulkSummary && (
                <div className="router-bulk-result" role="status" aria-live="polite">
                  <span className="router-bulk-text">{bulkSummary}</span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      onRouted('datacenter');
                      onClose();
                    }}
                  >
                    View Vault
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {mode === 'single' && result && (
          <div className="modal-footer">
            <button type="button" className="btn btn-primary" onClick={commitRoute}>
              <Check size={16} aria-hidden="true" />
              Save to {result.destination === 'gym' ? 'Gym Nutrition' : 'Data Center'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
