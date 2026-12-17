import React, { useEffect, useRef, useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import { Building2, Check, ChefHat, Clapperboard, Flame, Layers, Link2, Loader2, Sparkles, X } from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { ingestCinemaUrl } from '../services/cinemaApi';
import { classifyLinkHeuristic, classifySharedVideo, type ClassifiedLinkResult } from '../services/gemini';
import { usePhoenix } from '../store/phoenixContext';
import type { BuildingId, DailyPromise, RecipeItem, RestaurantTask } from '../types/phoenix';
import { extractFirstUrl, newId, sanitizeHttpUrl } from '../utils/safety';
import { playWarmChime } from '../utils/sound';

interface ShareRouterModalProps {
  initialUrl?: string;
  initialNote?: string;
  onClose: () => void;
  onRouted: (building: BuildingId) => void;
}

type RouterDestination = 'gym' | 'restaurant' | 'townhall' | 'cinema';
type ClassificationWithOptionalReason = Omit<ClassifiedLinkResult, 'destination'> & {
  destination: RouterDestination;
  errorReason?: string;
};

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
  const [savingCinema, setSavingCinema] = useState(false);
  const [cinemaError, setCinemaError] = useState<string | null>(null);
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
      if (!cancelled) {
        setResult(classified as ClassificationWithOptionalReason);
        if (cleanUrl && !initialUrl) setUrlInput(cleanUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialUrl, initialNote, state.settings.geminiApiKey, state.settings.geminiModel]);

  const saveToCinema = async (rawUrl: string, rawNote: string) => {
    const safeUrl = sanitizeHttpUrl(rawUrl) || extractFirstUrl(rawNote);
    if (!safeUrl) {
      setCinemaError('Please enter a valid video URL to save to The Cinema.');
      return;
    }
    if (!state.settings.vpsToken.trim()) {
      setCinemaError('Please configure your VPS Token in Settings before saving to The Cinema.');
      return;
    }
    setCinemaError(null);
    setSavingCinema(true);
    try {
      const res = await ingestCinemaUrl(state.settings.vpsUrl, state.settings.vpsToken, {
        url: safeUrl,
        note: rawNote.trim() || undefined,
        source: 'share_target',
        analyze: true,
      });
      if (!res.ok) {
        setCinemaError(res.error || 'Failed to save video to The Cinema.');
        return;
      }
      playWarmChime(state.settings.soundEnabled);
      onRouted('cinema');
      onClose();
    } finally {
      setSavingCinema(false);
    }
  };

  const commitRoute = async () => {
    if (!result || savingCinema) return;
    if (result.destination === 'cinema') {
      await saveToCinema(
        urlInput || extractFirstUrl(noteInput),
        result.summary.trim() || noteInput.trim()
      );
      return;
    }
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
    } else if (result.destination === 'restaurant') {
      const newTask: RestaurantTask = {
        id: newId('rt'),
        title: result.title,
        area: result.taskArea ?? 'marketing',
        done: false,
        notes: [result.summary, safeUrl].filter(Boolean).join(' · '),
      };
      updateState((prev) => ({
        ...prev,
        restaurantTasks: [newTask, ...prev.restaurantTasks],
      }));
      onRouted('restaurant');
    } else {
      const newPromise: DailyPromise = {
        id: newId('prm'),
        date: todayKey,
        text: safeUrl ? `${result.title} — ${safeUrl}` : result.title,
        status: 'pending',
        category: 'townhall',
      };
      updateState((prev) => ({
        ...prev,
        promises: [newPromise, ...prev.promises],
      }));
      onRouted('townhall');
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
    const addedTasks: RestaurantTask[] = [];
    const addedPromises: DailyPromise[] = [];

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
      } else if (cls.destination === 'restaurant') {
        addedTasks.unshift({
          id: newId('rt'),
          title: cls.title,
          area: cls.taskArea ?? 'marketing',
          done: false,
          notes: [cls.summary, url].filter(Boolean).join(' · '),
        });
      } else {
        addedPromises.unshift({
          id: newId('prm'),
          date: todayKey,
          text: url ? `${cls.title} — ${url}` : cls.title,
          status: 'pending',
          category: 'townhall',
        });
      }
    }

    const nutritionCount = addedRecipes.length;
    const restCount = addedTasks.length;
    const thCount = addedPromises.length;

    updateState((prev) => ({
      ...prev,
      recipes: [...addedRecipes, ...prev.recipes],
      restaurantTasks: [...addedTasks, ...prev.restaurantTasks],
      promises: [...addedPromises, ...prev.promises],
    }));

    playWarmChime(state.settings.soundEnabled);
    setBulkText('');
    setBulkSummary(
      `Sorted ${lines.length} saved links: ${nutritionCount} to Gym Nutrition, ${restCount} to ESF BBQ, ${thCount} to Town Hall.`
    );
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
              <div className="sheet-subtitle">Save to The Cinema, Gym, ESF BBQ, or Town Hall</div>
            </div>
          </div>
          <GlassButton
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            icon={<X size={18} aria-hidden="true" />}
            aria-label="Close router"
            onClick={onClose}
            style={{ width: 44, height: 44, minWidth: 44, minHeight: 44 }}
          />
        </div>

        <div className="sheet-body">
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <GlassSegmented
              className="phoenix-seg-2"
              size="lg"
              aria-label="Router mode"
              value={mode}
              onValueChange={(val) => setMode(val as 'single' | 'bulk')}
              items={[
                { value: 'single', label: 'Single Reel' },
                { value: 'bulk', label: 'Bulk Saved Messages' },
              ]}
            />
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
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (cinemaError) setCinemaError(null);
                  }}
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

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: '1 1 160px', minHeight: 44 }}
                  disabled={savingCinema || analyzing || (!urlInput.trim() && !noteInput.trim())}
                  onClick={() => void saveToCinema(urlInput, noteInput)}
                >
                  {savingCinema ? (
                    <Loader2 size={16} className="spin" aria-hidden="true" />
                  ) : (
                    <Clapperboard size={16} aria-hidden="true" />
                  )}
                  {savingCinema ? 'Saving to Cinema...' : 'Save to Cinema'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ flex: '1 1 160px', minHeight: 44 }}
                  disabled={analyzing || savingCinema || (!urlInput.trim() && !noteInput.trim())}
                  onClick={() => void runClassify()}
                >
                  <Sparkles size={16} aria-hidden="true" />
                  {analyzing
                    ? 'Analyzing link...'
                    : state.settings.geminiApiKey
                    ? 'Analyze with Gemini'
                    : 'Auto-Classify Link'}
                </button>
              </div>

              {cinemaError && (
                <p className="router-fallback-note" role="alert">
                  {cinemaError}
                </p>
              )}

              {result && (
                <div className="panel-section">
                  <div className="router-dest-header">
                    <span className="field-label">
                      Destination ({result.usedAI ? 'Gemini' : 'Local smart match'})
                    </span>
                    <div className="router-dest-grid">
                      <button
                        type="button"
                        className={`btn btn-sm ${result.destination === 'cinema' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setCinemaError(null);
                          setResult({ ...result, destination: 'cinema' });
                        }}
                      >
                        <Clapperboard size={14} aria-hidden="true" /> The Cinema
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${result.destination === 'gym' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setCinemaError(null);
                          setResult({ ...result, destination: 'gym' });
                        }}
                      >
                        <ChefHat size={14} aria-hidden="true" /> Gym Nutrition
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${result.destination === 'restaurant' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setCinemaError(null);
                          setResult({ ...result, destination: 'restaurant' });
                        }}
                      >
                        <Flame size={14} aria-hidden="true" /> ESF BBQ
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${result.destination === 'townhall' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ minHeight: 44 }}
                        onClick={() => {
                          setCinemaError(null);
                          setResult({ ...result, destination: 'townhall' });
                        }}
                      >
                        <Building2 size={14} aria-hidden="true" /> Town Hall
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
                Paste up to 40 links with optional notes on each line. Recipe videos file into Gym Nutrition, promo/marketing ideas route to ESF BBQ, and skills or action notes file into Town Hall.
              </p>
              <textarea
                className="textarea"
                rows={5}
                placeholder={`https://instagram.com/reel/abc High protein chicken pasta recipe\nhttps://youtube.com/shorts/xyz Viral brisket promo hook for ESF`}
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
                      onRouted('townhall');
                      onClose();
                    }}
                  >
                    Open Town Hall
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {mode === 'single' && result && (
          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-primary"
              style={{ minHeight: 44 }}
              disabled={savingCinema}
              onClick={() => void commitRoute()}
            >
              {savingCinema ? (
                <Loader2 size={16} className="spin" aria-hidden="true" />
              ) : (
                <Check size={16} aria-hidden="true" />
              )}
              {savingCinema
                ? 'Saving to The Cinema...'
                : `Save to ${
                    result.destination === 'cinema'
                      ? 'The Cinema'
                      : result.destination === 'gym'
                        ? 'Gym Nutrition'
                        : result.destination === 'restaurant'
                          ? 'ESF BBQ'
                          : 'Town Hall'
                  }`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
