import React, { useEffect, useState } from 'react';
import { Check, ChefHat, Link2, Server, Sparkles, X } from 'lucide-react';
import { classifySharedVideo, type ClassifiedLinkResult } from '../services/gemini';
import { usePhoenix } from '../store/phoenixContext';
import type { BuildingId } from '../types/phoenix';
import { extractFirstUrl, newId, sanitizeHttpUrl } from '../utils/safety';

interface ShareRouterModalProps {
  initialUrl?: string;
  initialNote?: string;
  onClose: () => void;
  onRouted: (building: BuildingId) => void;
}

export const ShareRouterModal: React.FC<ShareRouterModalProps> = ({
  initialUrl = '',
  initialNote = '',
  onClose,
  onRouted,
}) => {
  const { state, todayKey, updateState } = usePhoenix();
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [noteInput, setNoteInput] = useState(initialNote);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<ClassifiedLinkResult | null>(null);

  const runClassify = async (u = urlInput, n = noteInput) => {
    const cleanUrl = sanitizeHttpUrl(u) || extractFirstUrl(n);
    if (!cleanUrl && !n.trim()) return;
    setAnalyzing(true);
    try {
      const classified = await classifySharedVideo(
        cleanUrl,
        n.trim(),
        state.settings.geminiApiKey,
        state.settings.geminiModel
      );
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
      if (!cancelled) setResult(classified);
    });
    return () => {
      cancelled = true;
    };
  }, [initialUrl, initialNote, state.settings.geminiApiKey, state.settings.geminiModel]);

  const commitRoute = () => {
    if (!result) return;
    const safeUrl = sanitizeHttpUrl(urlInput) || extractFirstUrl(noteInput);

    if (result.destination === 'kitchen') {
      updateState((prev) => ({
        ...prev,
        recipes: [
          {
            id: newId('rec'),
            title: result.title,
            sourceUrl: safeUrl,
            tags: result.tags,
            ingredients: result.ingredients ?? [],
            notes: result.summary,
            calories: result.estimatedCalories,
            protein: result.estimatedProtein,
            createdAt: todayKey,
          },
          ...prev.recipes,
        ],
      }));
      onRouted('kitchen');
    } else {
      updateState((prev) => ({
        ...prev,
        dataCenterItems: [
          {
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
          },
          ...prev.dataCenterItems,
        ],
      }));
      onRouted('datacenter');
    }
    onClose();
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Smart Video Link Router">
      <div className="modal-card">
        <div className="sheet-header">
          <div className="sheet-title-wrap">
            <div className="sheet-icon-box">
              <Link2 size={19} />
            </div>
            <div>
              <h2>Smart Reel Router</h2>
              <div className="sheet-subtitle">Auto-sort shared links to Kitchen or Data Center</div>
            </div>
          </div>
          <button type="button" className="sheet-close-btn" aria-label="Close router" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="sheet-body">
          <label className="field-group">
            <span className="field-label">Video / Reel / Post URL</span>
            <input
              className="input"
              placeholder="Paste Instagram Reel, TikTok, YouTube, or GitHub URL..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
          </label>

          <label className="field-group">
            <span className="field-label">Caption or quick note</span>
            <textarea
              className="textarea"
              placeholder="e.g. High protein chicken marinade... OR New Claude MCP skill for browser automation..."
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
            <Sparkles size={16} />
            {analyzing
              ? 'Analyzing link...'
              : state.settings.geminiApiKey
              ? 'Analyze & Route with Gemini'
              : 'Auto-Classify Link'}
          </button>

          {result && (
            <div className="surface-block field-group">
              <div className="surface-row">
                <span className="field-label">
                  Suggested building {result.usedAI ? '(Gemini)' : '(Local smart match)'}
                </span>
                <div className="input-row">
                  <button
                    type="button"
                    className={`btn btn-sm ${result.destination === 'kitchen' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setResult({ ...result, destination: 'kitchen' })}
                  >
                    <ChefHat size={14} /> Kitchen
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${result.destination === 'datacenter' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setResult({ ...result, destination: 'datacenter' })}
                  >
                    <Server size={14} /> Data Center
                  </button>
                </div>
              </div>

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
                  value={result.summary}
                  onChange={(e) => setResult({ ...result, summary: e.target.value })}
                />
              </label>

              <button type="button" className="btn btn-primary" onClick={commitRoute}>
                <Check size={16} />
                Save to {result.destination === 'kitchen' ? 'The Kitchen' : 'Data Center'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
