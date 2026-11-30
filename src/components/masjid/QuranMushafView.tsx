import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  Eye,
  EyeOff,
  Flame,
  Menu,
  Mic,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  JUZ_LIST,
  SURAH_LIST,
  TOTAL_QURAN_AYAHS,
  computeQuranStreak,
  countArabicLetters,
  doesSpeechMatchAyah,
  fetchAyahTafsir,
  fetchMushafPage,
  getSurahMeta,
  toArabicDigits,
  type MushafAyah,
  type MushafPageData,
} from '../../services/masjidApi';
import type { QuranBookmark, QuranMistake, QuranProgressState } from '../../types/phoenix';
import { newId } from '../../utils/safety';

interface QuranMushafViewProps {
  todayKey: string;
  progress: QuranProgressState;
  onUpdateProgress: (updater: (prev: QuranProgressState) => QuranProgressState) => void;
  onBack: () => void;
}

type SpeechRecInstance = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type StatsRange = 'day' | 'week' | 'month' | 'year' | 'lifetime';

function formatTimerClock(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

function formatCompactDeeds(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return String(n);
}

const WEEK_DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const QuranMushafView: React.FC<QuranMushafViewProps> = ({
  todayKey,
  progress,
  onUpdateProgress,
  onBack,
}) => {
  const [pageNum, setPageNum] = useState(progress.lastPage || 1);
  const [pageData, setPageData] = useState<MushafPageData | null>(null);
  const [pageStatus, setPageStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pageError, setPageError] = useState<string | null>(null);

  // Overlays: Chapters/Parts/Bookmarks Drawer, Dashboard/Mem/Stats, Tafsir Sheet, Mistakes Sheet
  const [showDrawer, setShowDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chapters' | 'parts' | 'bookmarks'>('chapters');
  const [showDashboard, setShowDashboard] = useState(false);
  const [dashTab, setDashTab] = useState<'dashboard' | 'memorization' | 'activity'>('dashboard');
  const [statsRange, setStatsRange] = useState<StatsRange>('lifetime');

  // Tafsir Bottom Sheet (تفسير الميسر + تفسير ابن كثير — IMG_3267)
  const [tafsirAyah, setTafsirAyah] = useState<MushafAyah | null>(null);
  const [tafsirEdition, setTafsirEdition] = useState<'muyassar' | 'ibn-kathir'>('muyassar');
  const [tafsirText, setTafsirText] = useState<string>('');
  const [tafsirLoading, setTafsirLoading] = useState(false);

  // Hybrid Hide-Verses Memorization & Live Arabic Mic Mode (IMG_3271)
  const [hideMode, setHideMode] = useState(false);
  const [revealedCount, setRevealedCount] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [micNote, setMicNote] = useState<string | null>(null);
  const [showMistakes, setShowMistakes] = useState(false);

  const recRef = useRef<SpeechRecInstance | null>(null);
  const pageDataRef = useRef<MushafPageData | null>(null);
  const revealedRef = useRef(0);

  useEffect(() => {
    pageDataRef.current = pageData;
  }, [pageData]);

  useEffect(() => {
    revealedRef.current = revealedCount;
  }, [revealedCount]);

  // Load Mushaf page (offline cached in localStorage after first load)
  useEffect(() => {
    let cancelled = false;
    fetchMushafPage(pageNum)
      .then((data) => {
        if (cancelled) return;
        setPageData(data);
        setPageStatus('ready');
        setPageError(null);
        setRevealedCount(0);
        const first = data.ayahs[0];
        if (first) {
          onUpdateProgress((prev) => {
            const hasToday = prev.readingDays.includes(todayKey);
            return {
              ...prev,
              lastPage: data.page,
              lastSurah: first.surahNumber,
              lastAyah: first.numberInSurah,
              readingDays: hasToday ? prev.readingDays : [...prev.readingDays, todayKey],
            };
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setPageStatus('error');
        setPageError(err instanceof Error ? err.message : 'Could not load Quran page.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageNum]);

  // Load Arabic Tafsir when an ayah or edition is picked
  const openTafsirForAyah = (ayah: MushafAyah, edition: 'muyassar' | 'ibn-kathir' = tafsirEdition) => {
    setTafsirAyah(ayah);
    setTafsirEdition(edition);
    setTafsirLoading(true);
    setTafsirText('');
    void fetchAyahTafsir(ayah.surahNumber, ayah.numberInSurah, edition)
      .then((txt) => setTafsirText(txt))
      .catch(() => setTafsirText('تعذّر تحميل التفسير — تأكد من الاتصال بالإنترنت.'))
      .finally(() => setTafsirLoading(false));
  };

  // Recitation timer tick
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => {
      setRecSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const recordRecitedAyah = (ayah: MushafAyah) => {
    const letters = countArabicLetters(ayah.plainArabic);
    onUpdateProgress((prev) => {
      const cur = prev.dailyStats[todayKey] ?? { seconds: 0, verses: 0, letters: 0 };
      const hasToday = prev.readingDays.includes(todayKey);
      return {
        ...prev,
        readingDays: hasToday ? prev.readingDays : [...prev.readingDays, todayKey],
        dailyStats: {
          ...prev.dailyStats,
          [todayKey]: {
            seconds: cur.seconds,
            verses: cur.verses + 1,
            letters: cur.letters + letters,
          },
        },
      };
    });
  };

  const revealNextAyah = () => {
    const ayahs = pageDataRef.current?.ayahs ?? [];
    if (ayahs.length === 0) return;
    const nextIdx = Math.min(ayahs.length, revealedRef.current + 1);
    if (nextIdx > revealedRef.current && ayahs[nextIdx - 1]) {
      recordRecitedAyah(ayahs[nextIdx - 1]);
    }
    setRevealedCount(nextIdx);
  };

  const stopRecitationSession = () => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    if (recSeconds > 0) {
      const elapsed = recSeconds;
      onUpdateProgress((prev) => {
        const cur = prev.dailyStats[todayKey] ?? { seconds: 0, verses: 0, letters: 0 };
        const hasToday = prev.readingDays.includes(todayKey);
        return {
          ...prev,
          readingDays: hasToday ? prev.readingDays : [...prev.readingDays, todayKey],
          dailyStats: {
            ...prev.dailyStats,
            [todayKey]: {
              ...cur,
              seconds: cur.seconds + elapsed,
            },
          },
        };
      });
    }
    setRecording(false);
    setRecSeconds(0);
  };

  const startRecitationSession = () => {
    setMicNote(null);
    setRecording(true);
    setRecSeconds(0);
    if (!hideMode) {
      setHideMode(true);
      setRevealedCount(0);
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechCtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setMicNote('Live Arabic mic unavailable here — timer is running, tap hidden lines or < to reveal each ayah.');
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        const idx = ev.results.length - 1;
        const transcript = ev.results[idx]?.[0]?.transcript ?? '';
        const ayahs = pageDataRef.current?.ayahs ?? [];
        const curRev = revealedRef.current;
        const target = ayahs[curRev];
        if (target && doesSpeechMatchAyah(transcript, target.plainArabic)) {
          revealNextAyah();
        }
      };
      rec.onerror = () => {
        setMicNote('Mic paused — tap any hidden line or < to reveal ayahs manually.');
      };
      rec.onend = () => {
        // Keep timer running smoothly even if iOS pauses recognition between phrases
      };
      rec.start();
      recRef.current = rec;
    } catch {
      setMicNote('Mic permission unavailable — tap hidden lines or < to step through verses.');
    }
  };

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(1, Math.min(604, nextPage));
    if (clamped === pageNum) return;
    setPageStatus('loading');
    setPageNum(clamped);
    setShowDrawer(false);
  };

  const isPageBookmarked = progress.bookmarks.some((b) => b.page === pageNum);

  const togglePageBookmark = () => {
    if (!pageData) return;
    const first = pageData.ayahs[0];
    if (!first) return;
    onUpdateProgress((prev) => {
      const exists = prev.bookmarks.some((b) => b.page === pageData.page);
      if (exists) {
        return { ...prev, bookmarks: prev.bookmarks.filter((b) => b.page !== pageData.page) };
      }
      const bm: QuranBookmark = {
        id: newId('qbm'),
        page: pageData.page,
        surah: first.surahNumber,
        ayah: first.numberInSurah,
        label: `${first.surahNameEn} · Page ${pageData.page}`,
        createdAt: todayKey,
      };
      return { ...prev, bookmarks: [bm, ...prev.bookmarks] };
    });
  };

  const logAyahMistake = (ayah: MushafAyah) => {
    const m: QuranMistake = {
      id: newId('qmk'),
      surah: ayah.surahNumber,
      ayah: ayah.numberInSurah,
      page: ayah.page,
      note: `${ayah.surahNameAr} (${toArabicDigits(ayah.numberInSurah)})`,
      createdAt: todayKey,
    };
    onUpdateProgress((prev) => ({
      ...prev,
      mistakes: [m, ...prev.mistakes],
    }));
  };

  // Dashboard Streak & Statistics derivations (IMG_3264, IMG_3265, IMG_3266)
  const streakInfo = useMemo(
    () => computeQuranStreak(progress.readingDays, todayKey),
    [progress.readingDays, todayKey]
  );

  const last7Days = useMemo(() => {
    const base = new Date(`${todayKey}T12:00:00`);
    const set = new Set(progress.readingDays);
    return Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(base);
      d.setDate(base.getDate() - (6 - idx));
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      return {
        key,
        label: WEEK_DAY_LABELS[d.getDay()],
        done: set.has(key),
        isToday: key === todayKey,
      };
    });
  }, [progress.readingDays, todayKey]);

  const totalMemorizedAyahs = useMemo(
    () => Object.values(progress.memorizedSurahs).reduce((sum, v) => sum + (v || 0), 0),
    [progress.memorizedSurahs]
  );
  const completionPct = Math.min(100, Math.round((totalMemorizedAyahs / TOTAL_QURAN_AYAHS) * 100));

  const aggregatedStats = useMemo(() => {
    const nowMs = new Date(`${todayKey}T12:00:00`).getTime();
    const maxDays =
      statsRange === 'day'
        ? 0
        : statsRange === 'week'
          ? 6
          : statsRange === 'month'
            ? 29
            : statsRange === 'year'
              ? 364
              : Infinity;

    let seconds = 0;
    let verses = 0;
    let letters = 0;
    for (const [dateKey, st] of Object.entries(progress.dailyStats)) {
      const diff = Math.round((nowMs - new Date(`${dateKey}T12:00:00`).getTime()) / 86_400_000);
      if (diff >= 0 && diff <= maxDays) {
        seconds += st.seconds || 0;
        verses += st.verses || 0;
        letters += st.letters || 0;
      }
    }
    return {
      seconds,
      verses,
      deeds: letters * 10,
    };
  }, [progress.dailyStats, statsRange, todayKey]);

  const toggleSurahMemorized = (surahNum: number, totalAyahs: number) => {
    onUpdateProgress((prev) => {
      const cur = prev.memorizedSurahs[surahNum] ?? 0;
      const next = cur >= totalAyahs ? 0 : totalAyahs;
      return {
        ...prev,
        memorizedSurahs: { ...prev.memorizedSurahs, [surahNum]: next },
      };
    });
  };

  /* =========================================================================
     VIEW 2: QURAN DASHBOARD / MEMORIZATION / ACTIVITY (IMG_3264, 3265, 3266)
     ========================================================================= */
  if (showDashboard) {
    return (
      <div className="cal-screen masjid-screen">
        <header className="cal-topbar">
          <button
            type="button"
            className="cal-circle-btn"
            aria-label="Back to Mushaf"
            onClick={() => setShowDashboard(false)}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <h2 className="cal-topbar-title">Quran Progress</h2>
          <span style={{ width: 38 }} aria-hidden="true" />
        </header>

        <div className="cal-underline-tabs" role="tablist" aria-label="Quran progress tabs">
          {(
            [
              { id: 'dashboard', label: 'Dashboard' },
              { id: 'memorization', label: 'Memorization' },
              { id: 'activity', label: 'Activity' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={dashTab === t.id}
              className={`cal-underline-tab masjid-tab ${dashTab === t.id ? 'active' : ''}`}
              onClick={() => setDashTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="cal-scroll-body">
          {dashTab === 'dashboard' && (
            <>
              <div style={{ padding: '2px 2px 0' }}>
                <strong style={{ fontSize: 18, color: '#4ade80' }}>Salam!</strong>
              </div>

              {/* Weekly Streak Card (IMG_3264 GREEN!) */}
              <div className="cal-card masjid-streak-card">
                <div className="masjid-streak-row">
                  <div className="masjid-flame-ring">
                    <Flame size={22} style={{ color: '#eab308' }} aria-hidden="true" />
                    <span className="masjid-flame-days">
                      {streakInfo.current} {streakInfo.current === 1 ? 'Day' : 'Days'}
                    </span>
                  </div>
                  <div className="masjid-diamond-week">
                    {last7Days.map((d) => (
                      <div key={d.key} className="masjid-diamond-col">
                        <span className={`masjid-diamond-lbl ${d.isToday ? 'today' : ''}`}>{d.label}</span>
                        <div className={`masjid-diamond ${d.done ? 'done' : ''}`}>
                          {d.done && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="cal-tiny-date" style={{ paddingTop: 4 }}>
                  Longest Streak{' '}
                  <strong style={{ color: '#4ade80' }}>
                    {streakInfo.longest} {streakInfo.longest === 1 ? 'Day' : 'Days'}
                  </strong>
                </div>
              </div>

              {/* Quick Resume Card */}
              <button
                type="button"
                className="cal-card"
                style={{ textAlign: 'left', cursor: 'pointer' }}
                onClick={() => setShowDashboard(false)}
              >
                <div className="cal-row-between">
                  <div>
                    <span className="cal-tiny-date">Continue Reciting</span>
                    <strong style={{ display: 'block', fontSize: 16, color: 'var(--cal-ink)', marginTop: 2 }}>
                      {getSurahMeta(progress.lastSurah).nameEn} · Page {progress.lastPage}
                    </strong>
                  </div>
                  <span className="masjid-emerald-badge">{getSurahMeta(progress.lastSurah).nameAr}</span>
                </div>
              </button>
            </>
          )}

          {dashTab === 'memorization' && (
            <>
              <div className="cal-row-between" style={{ padding: '0 2px' }}>
                <span className="cal-card-sub">Tap a Surah to mark memorized ({totalMemorizedAyahs}/{TOTAL_QURAN_AYAHS} ayahs)</span>
                <span className="masjid-emerald-badge">{completionPct}%</span>
              </div>
              <div className="cal-card" style={{ padding: '4px 14px' }}>
                <div className="cal-hairline-list">
                  {SURAH_LIST.map((s) => {
                    const memCount = progress.memorizedSurahs[s.number] ?? 0;
                    const pct = Math.min(100, Math.round((memCount / s.ayahs) * 100));
                    return (
                      <div key={s.number} className="masjid-surah-mem-row">
                        <button
                          type="button"
                          className="cal-hairline-btn"
                          style={{ padding: '10px 0 6px' }}
                          onClick={() => toggleSurahMemorized(s.number, s.ayahs)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
                            <span className="masjid-sec-num">{s.number}</span>
                            <div>
                              <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                                {s.nameEn}
                              </strong>
                              <span className="cal-tiny-date">
                                {s.ayahs} Verses · {s.revelation}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span className="masjid-surah-ar-label">{s.nameAr}</span>
                            <span className={`masjid-mem-check ${pct === 100 ? 'done' : ''}`}>
                              {pct === 100 && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                            </span>
                          </div>
                        </button>
                        <div className="masjid-mem-bar">
                          <div className="masjid-mem-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {dashTab === 'activity' && (
            <>
              <div className="cal-card" style={{ gap: 12 }}>
                <h3 className="cal-card-title">Statistics</h3>
                <div className="masjid-range-bar" role="tablist" aria-label="Statistics range">
                  {(['day', 'week', 'month', 'year', 'lifetime'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      role="tab"
                      aria-selected={statsRange === r}
                      className={`masjid-range-pill ${statsRange === r ? 'active' : ''}`}
                      onClick={() => setStatsRange(r)}
                    >
                      {r.toUpperCase()}
                    </button>
                  ))}
                </div>

                {/* Exact IMG_3266 2-Column Statistics Grid */}
                <div className="cal-grid-2" style={{ gap: 8 }}>
                  <div className="masjid-stat-tile">
                    <strong className="masjid-stat-val">{formatTimerClock(aggregatedStats.seconds)}</strong>
                    <span className="cal-tiny-date">Engagement</span>
                  </div>
                  <div className="masjid-stat-tile">
                    <strong className="masjid-stat-val">{completionPct}%</strong>
                    <span className="cal-tiny-date">Completion</span>
                  </div>
                  <div className="masjid-stat-tile">
                    <strong className="masjid-stat-val">{aggregatedStats.verses}</strong>
                    <span className="cal-tiny-date">Verses Recited</span>
                  </div>
                  <div className="masjid-stat-tile">
                    <strong className="masjid-stat-val">{formatTimerClock(aggregatedStats.seconds)}</strong>
                    <span className="cal-tiny-date">Recitation Time</span>
                  </div>
                  <div className="masjid-stat-tile">
                    <strong className="masjid-stat-val">{formatCompactDeeds(aggregatedStats.deeds)}</strong>
                    <span className="cal-tiny-date">Deeds Estimated</span>
                  </div>
                  <div className="masjid-stat-tile">
                    <strong className="masjid-stat-val">{progress.mistakes.length}</strong>
                    <span className="cal-tiny-date">Mistakes Logged</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  /* =========================================================================
     VIEW 1: TARTEEL-STYLE TAJWEED MUSHAF & HIDE-VERSES MEMORIZATION READER
     ========================================================================= */
  const currentSurahName = pageData?.primarySurahNameEn ?? getSurahMeta(progress.lastSurah).nameEn;
  const currentJuz = pageData?.juz ?? getSurahMeta(progress.lastSurah).juz;
  const currentHizb = pageData?.hizb ?? Math.max(1, currentJuz * 2 - 1);

  return (
    <div className="cal-screen masjid-screen masjid-mushaf-shell">
      {/* Tarteel-Style Compact Top Bar (IMG_3260 / IMG_3271) */}
      <header className="masjid-mushaf-topbar">
        <button
          type="button"
          className="cal-circle-btn"
          aria-label="Back to Masjid"
          onClick={() => {
            if (recording) stopRecitationSession();
            onBack();
          }}
        >
          <ArrowLeft size={17} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="cal-circle-btn"
          aria-label="Open Surahs and Juz index"
          onClick={() => setShowDrawer(true)}
        >
          <Menu size={17} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="masjid-header-pill"
          onClick={() => setShowDrawer(true)}
        >
          <div style={{ textAlign: 'left', minWidth: 0 }}>
            <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--cal-ink)', lineHeight: 1.2 }}>
              {currentSurahName}
            </strong>
            <span className="cal-tiny-date" style={{ fontSize: 11 }}>
              Page {pageNum} | Juz {currentJuz} | Hizb {currentHizb}
            </span>
          </div>
        </button>

        <button
          type="button"
          className="cal-circle-btn"
          aria-label={isPageBookmarked ? 'Remove page bookmark' : 'Bookmark this page'}
          style={{ color: isPageBookmarked ? '#4ade80' : 'var(--cal-ink)' }}
          onClick={togglePageBookmark}
        >
          <Bookmark size={16} fill={isPageBookmarked ? '#4ade80' : 'none'} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="cal-circle-btn"
          aria-label="Quran streak, memorization and stats"
          onClick={() => setShowDashboard(true)}
        >
          <BarChart3 size={16} aria-hidden="true" />
        </button>
      </header>

      {/* Mushaf Page Canvas */}
      <div className="masjid-mushaf-scroll">
        {pageStatus === 'loading' ? (
          <div className="cal-card" style={{ textAlign: 'center', padding: 36, margin: 16 }}>
            <span className="cal-muted-text">Loading Tajweed Mushaf Page {pageNum}…</span>
          </div>
        ) : pageStatus === 'error' || !pageData ? (
          <div className="cal-card" style={{ textAlign: 'center', padding: 28, margin: 16, gap: 12 }}>
            <span className="cal-card-sub" style={{ color: '#ff6b70' }}>
              {pageError ?? 'Could not load Quran page.'}
            </span>
            <button
              type="button"
              className="masjid-primary-btn"
              onClick={() => {
                setPageStatus('loading');
                void fetchMushafPage(pageNum)
                  .then((d) => {
                    setPageData(d);
                    setPageStatus('ready');
                  })
                  .catch(() => setPageStatus('error'));
              }}
            >
              Retry Page {pageNum}
            </button>
          </div>
        ) : (
          <div className="masjid-mushaf-page" dir="rtl">
            {pageData.ayahs.map((ayah, idx) => {
              const prevAyah = idx > 0 ? pageData.ayahs[idx - 1] : null;
              const isNewSurah = ayah.numberInSurah === 1 && (!prevAyah || prevAyah.surahNumber !== ayah.surahNumber);
              const showBismillah = isNewSurah && ayah.surahNumber !== 1 && ayah.surahNumber !== 9;
              const isHidden = hideMode && idx >= revealedCount;

              return (
                <React.Fragment key={ayah.number}>
                  {isNewSurah && (
                    <div className="masjid-surah-banner">
                      <span className="masjid-surah-banner-ornament" aria-hidden="true">۞</span>
                      <span className="masjid-surah-banner-title">سُورَةُ {ayah.surahNameAr}</span>
                      <span className="masjid-surah-banner-ornament" aria-hidden="true">۞</span>
                    </div>
                  )}
                  {showBismillah && (
                    <div className="masjid-bismillah">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>
                  )}

                  {isHidden ? (
                    <button
                      type="button"
                      className="masjid-hidden-ayah-line"
                      aria-label={`Reveal verse ${ayah.numberInSurah}`}
                      onClick={() => {
                        setRevealedCount(idx + 1);
                        recordRecitedAyah(ayah);
                      }}
                    >
                      <span className="masjid-hidden-dash" aria-hidden="true" />
                      <span className="masjid-ayah-medallion">{toArabicDigits(ayah.numberInSurah)}</span>
                    </button>
                  ) : (
                    <span
                      role="button"
                      tabIndex={0}
                      className="masjid-ayah-span"
                      onClick={() => openTafsirForAyah(ayah)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openTafsirForAyah(ayah);
                        }
                      }}
                    >
                      {ayah.segments.map((seg, si) => (
                        <span
                          key={si}
                          className={seg.rule ? `tj-${seg.rule}` : undefined}
                        >
                          {seg.text}
                        </span>
                      ))}
                      <span className="masjid-ayah-medallion">{toArabicDigits(ayah.numberInSurah)}</span>
                    </span>
                  )}
                </React.Fragment>
              );
            })}

            {/* Mushaf Page Footer Navigation */}
            <div className="masjid-page-nav" dir="ltr">
              <button
                type="button"
                className="cal-soft-pill-btn"
                disabled={pageNum >= 604}
                onClick={() => goToPage(pageNum + 1)}
              >
                <ChevronLeft size={15} aria-hidden="true" />
                <span>Next ({Math.min(604, pageNum + 1)})</span>
              </button>
              <span className="masjid-page-num-badge">{pageNum}</span>
              <button
                type="button"
                className="cal-soft-pill-btn"
                disabled={pageNum <= 1}
                onClick={() => goToPage(pageNum - 1)}
              >
                <span>Prev ({Math.max(1, pageNum - 1)})</span>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live Mic / Hint Banner */}
      {micNote && (
        <div className="masjid-mic-hint">
          <span>{micNote}</span>
          <button type="button" className="cal-icon-quiet" aria-label="Dismiss hint" onClick={() => setMicNote(null)}>
            <X size={13} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Tarteel-Style Floating Bottom Controls (IMG_3260 / IMG_3271) */}
      <footer className="masjid-mushaf-controls">
        <div className="masjid-mushaf-ctrl-left">
          {recording && (
            <div className="masjid-rec-timer">
              <span className="masjid-rec-dot" aria-hidden="true" />
              <span>{formatTimerClock(recSeconds)}</span>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="masjid-ctrl-pill"
              onClick={() => setShowMistakes(true)}
            >
              <span>Mistakes</span>
              {progress.mistakes.length > 0 && (
                <span className="masjid-mistake-count">{progress.mistakes.length}</span>
              )}
            </button>

            <button
              type="button"
              className="masjid-ctrl-circle"
              aria-label="Open Arabic Tafsir"
              onClick={() => {
                const first = pageData?.ayahs[Math.max(0, revealedCount - 1)] ?? pageData?.ayahs[0];
                if (first) openTafsirForAyah(first);
              }}
            >
              <BookOpen size={16} aria-hidden="true" />
            </button>

            <div className={`masjid-hide-cluster ${hideMode ? 'active' : ''}`}>
              <button
                type="button"
                className="masjid-ctrl-circle"
                aria-label={hideMode ? 'Show all verses' : 'Hide verses for memorization'}
                onClick={() => {
                  setHideMode((v) => !v);
                  setRevealedCount(0);
                }}
              >
                {hideMode ? <EyeOff size={16} style={{ color: '#4ade80' }} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
              {hideMode && (
                <>
                  <button
                    type="button"
                    className="masjid-ctrl-circle"
                    aria-label="Reveal next verse"
                    onClick={revealNextAyah}
                  >
                    <ChevronLeft size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="masjid-ctrl-circle"
                    aria-label="Hide all verses on page"
                    onClick={() => setRevealedCount(0)}
                  >
                    <ChevronsLeft size={16} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Glowing Emerald Tarteel Mic / Stop Button */}
        <button
          type="button"
          className={`masjid-mic-fab ${recording ? 'recording' : ''}`}
          aria-label={recording ? 'Stop recitation session' : 'Start Arabic recitation mic'}
          onClick={() => (recording ? stopRecitationSession() : startRecitationSession())}
        >
          {recording ? <Square size={20} fill="#ffffff" aria-hidden="true" /> : <Mic size={22} aria-hidden="true" />}
        </button>
      </footer>

      {/* ============================================================
          CHAPTERS / PARTS / BOOKMARKS DRAWER (IMG_3261 & IMG_3262)
         ============================================================ */}
      {showDrawer && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Quran chapters and Juz list"
          onClick={() => setShowDrawer(false)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />

            <div className="cal-row-between">
              <strong style={{ fontSize: 14, color: 'var(--cal-muted)' }}>Recently Read</strong>
              <button type="button" className="cal-circle-btn" aria-label="Close index" onClick={() => setShowDrawer(false)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              className="masjid-recent-pill"
              onClick={() => goToPage(progress.lastPage)}
            >
              <span className="masjid-recent-ref">
                {progress.lastSurah}:{progress.lastAyah}
              </span>
              <div style={{ flex: 1, textAlign: 'left' }}>
                <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                  {getSurahMeta(progress.lastSurah).nameEn}
                </strong>
                <span className="cal-tiny-date">PG. {progress.lastPage}</span>
              </div>
              <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
            </button>

            <div className="cal-seg-row">
              {(
                [
                  { id: 'chapters', label: 'Chapters' },
                  { id: 'parts', label: 'Parts (Juz)' },
                  { id: 'bookmarks', label: `Bookmarks (${progress.bookmarks.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`cal-seg-btn ${drawerTab === t.id ? 'active' : ''}`}
                  style={{ fontSize: 12.5 }}
                  onClick={() => setDrawerTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="masjid-drawer-list">
              {drawerTab === 'chapters' &&
                SURAH_LIST.map((s) => {
                  const memCount = progress.memorizedSurahs[s.number] ?? 0;
                  const pct = Math.min(100, Math.round((memCount / s.ayahs) * 100));
                  return (
                    <div key={s.number} className="masjid-surah-mem-row">
                      <button
                        type="button"
                        className="cal-hairline-btn"
                        style={{ padding: '10px 4px 6px' }}
                        onClick={() => goToPage(s.startPage)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
                          <span className="masjid-sec-num">{s.number}</span>
                          <div>
                            <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                              {s.nameEn}
                            </strong>
                            <span className="cal-tiny-date">
                              {s.ayahs} Verses · {s.revelation} · Pg {s.startPage}
                            </span>
                          </div>
                        </div>
                        <span className="masjid-surah-ar-label">{s.nameAr}</span>
                      </button>
                      <div className="masjid-mem-bar">
                        <div className="masjid-mem-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}

              {drawerTab === 'parts' &&
                JUZ_LIST.map((j) => (
                  <button
                    key={j.juz}
                    type="button"
                    className="cal-hairline-btn"
                    style={{ padding: '11px 4px' }}
                    onClick={() => goToPage(j.startPage)}
                  >
                    <div style={{ textAlign: 'left' }}>
                      <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                        Juz {j.juz}
                      </strong>
                      <span className="cal-tiny-date">
                        {getSurahMeta(j.surah).nameEn} {j.surah}:{j.ayah} · Pg {j.startPage}
                      </span>
                    </div>
                    <span className="masjid-surah-ar-label" style={{ fontSize: 14 }}>
                      {j.openingAr.slice(0, 26)}…
                    </span>
                  </button>
                ))}

              {drawerTab === 'bookmarks' &&
                (progress.bookmarks.length === 0 ? (
                  <p className="cal-muted-text" style={{ textAlign: 'center', padding: 20 }}>
                    Tap the bookmark ribbon in the top bar to save any page.
                  </p>
                ) : (
                  progress.bookmarks.map((bm) => (
                    <div key={bm.id} className="cal-hairline-row">
                      <button
                        type="button"
                        className="cal-plain-btn"
                        style={{ flex: 1, textAlign: 'left' }}
                        onClick={() => goToPage(bm.page)}
                      >
                        <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                          {bm.label}
                        </strong>
                        <span className="cal-tiny-date">{bm.createdAt}</span>
                      </button>
                      <button
                        type="button"
                        className="cal-icon-quiet"
                        aria-label="Remove bookmark"
                        onClick={() =>
                          onUpdateProgress((prev) => ({
                            ...prev,
                            bookmarks: prev.bookmarks.filter((x) => x.id !== bm.id),
                          }))
                        }
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  ))
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          ARABIC TAFSIR SHEET (تفسير الميسر + تفسير ابن كثير — IMG_3267)
         ============================================================ */}
      {tafsirAyah && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Arabic Tafsir"
          onClick={() => setTafsirAyah(null)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <div>
                <strong style={{ fontSize: 16, color: 'var(--cal-ink)' }}>
                  سُورَةُ {tafsirAyah.surahNameAr} · آية {toArabicDigits(tafsirAyah.numberInSurah)}
                </strong>
                <div className="cal-tiny-date">
                  {tafsirAyah.surahNameEn} {tafsirAyah.surahNumber}:{tafsirAyah.numberInSurah}
                </div>
              </div>
              <button type="button" className="cal-circle-btn" aria-label="Close tafsir" onClick={() => setTafsirAyah(null)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="masjid-tafsir-ayah-box" dir="rtl">
              {tafsirAyah.plainArabic}
            </div>

            <div className="cal-seg-row" dir="rtl">
              <button
                type="button"
                className={`cal-seg-btn ${tafsirEdition === 'muyassar' ? 'active' : ''}`}
                onClick={() => openTafsirForAyah(tafsirAyah, 'muyassar')}
              >
                تفسير المُيَسَّر
              </button>
              <button
                type="button"
                className={`cal-seg-btn ${tafsirEdition === 'ibn-kathir' ? 'active' : ''}`}
                onClick={() => openTafsirForAyah(tafsirAyah, 'ibn-kathir')}
              >
                تفسير ابن كثير
              </button>
            </div>

            <div className="masjid-tafsir-body" dir="rtl">
              {tafsirLoading ? 'جاري تحميل التفسير…' : tafsirText}
            </div>

            <div className="cal-seg-row">
              <button
                type="button"
                className="cal-soft-btn"
                style={{ flex: 1 }}
                onClick={() => {
                  logAyahMistake(tafsirAyah);
                  setTafsirAyah(null);
                }}
              >
                <AlertCircle size={15} aria-hidden="true" />
                <span>Mark Mistake</span>
              </button>
              <button
                type="button"
                className="masjid-primary-btn"
                style={{ flex: 1 }}
                onClick={() => setTafsirAyah(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MISTAKES DRAWER (IMG_3271)
         ============================================================ */}
      {showMistakes && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Recitation mistakes"
          onClick={() => setShowMistakes(false)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Mistakes ({progress.mistakes.length})</h3>
              <button type="button" className="cal-circle-btn" aria-label="Close mistakes" onClick={() => setShowMistakes(false)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="masjid-drawer-list">
              {progress.mistakes.length === 0 ? (
                <p className="cal-muted-text" style={{ textAlign: 'center', padding: 20 }}>
                  No mistakes logged yet. Tap any verse in the Mushaf to log a mistake to review later.
                </p>
              ) : (
                progress.mistakes.map((m) => (
                  <div key={m.id} className="cal-hairline-row">
                    <button
                      type="button"
                      className="cal-plain-btn"
                      style={{ flex: 1, textAlign: 'left' }}
                      onClick={() => {
                        setShowMistakes(false);
                        goToPage(m.page);
                      }}
                    >
                      <strong style={{ display: 'block', fontSize: 14.5, color: 'var(--cal-ink)' }}>
                        {m.note}
                      </strong>
                      <span className="cal-tiny-date">
                        Page {m.page} · {m.createdAt}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cal-icon-quiet"
                      aria-label="Clear mistake"
                      onClick={() =>
                        onUpdateProgress((prev) => ({
                          ...prev,
                          mistakes: prev.mistakes.filter((x) => x.id !== m.id),
                        }))
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
