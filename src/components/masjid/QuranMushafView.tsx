import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Switch as GlassSwitch } from 'glisse';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  FileText,
  Flame,
  Menu,
  Mic,
  Pause,
  Play,
  Search,
  Settings,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import {
  ARABIC_TAFSIR_BOOKS,
  DIBIROV_AVAILABLE_SURAHS,
  JUZ_LIST,
  LUHAIDAN_FEATURED_SURAHS,
  QARI_RECITERS,
  SURAH_LIST,
  TOTAL_QURAN_AYAHS,
  clearOfflineQuranStorage,
  computeQuranStreak,
  countArabicLetters,
  downloadFullQuranOffline,
  ensureFallbackUthmaniFontCached,
  estimateVersePage,
  fetchAyahTafsir,
  fetchMushafPage,
  fetchVersePageNumber,
  findAyahAcrossQuran,
  getAyahAudioUrl,
  getOfflineQuranStatus,
  getQpcDarkPalette,
  getReciterMeta,
  getSurahAudioUrl,
  getSurahMeta,
  loadQpcPageFont,
  matchPageRecitation,
  matchSpokenWordsProgress,
  normalizeArabicForMatch,
  normalizeSearchDigits,
  parseQuranReference,
  searchQuranArabic,
  searchSurahs,
  toArabicDigits,
  type MushafAyah,
  type MushafPageData,
  type MushafWord,
  type OfflineDownloadProgress,
  type OfflineQuranStatus,
  type PageWordItem,
  type QariReciterMeta,
  type QuranSearchHit,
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
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type StatsRange = 'day' | 'week' | 'month' | 'year' | 'lifetime';

interface LineWordToken {
  word: MushafWord;
  ayah: MushafAyah;
  ayahIdx: number;
  wordInAyahIdx: number; // -1 for end rosette
}

interface MushafRenderedLine {
  lineNumber: number;
  surahHeader?: { surahNumber: number; surahNameAr: string; showBismillah: boolean };
  tokens: LineWordToken[];
}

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

/** Authentic Classical Arabesque Surah Header Cartouche (matching Tarteel IMG_3260 & IMG_3271) */
const SurahCartouche: React.FC<{ surahNameAr: string }> = ({ surahNameAr }) => (
  <div className="tr-surah-cartouche" dir="rtl">
    <svg viewBox="0 0 360 44" className="tr-cartouche-svg" preserveAspectRatio="none" aria-hidden="true">
      <rect x="2" y="2" width="356" height="40" rx="3" fill="#0d0d0d" stroke="rgba(255,255,255,0.75)" strokeWidth="1.2" />
      <rect x="6" y="6" width="348" height="32" rx="2" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="0.9" />
      <circle cx="88" cy="22" r="14" fill="#0a0a0a" stroke="rgba(255,255,255,0.7)" strokeWidth="1.1" />
      <circle cx="88" cy="22" r="10" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" />
      <circle cx="272" cy="22" r="14" fill="#0a0a0a" stroke="rgba(255,255,255,0.7)" strokeWidth="1.1" />
      <circle cx="272" cy="22" r="10" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="0.8" />
      <path d="M12 22 Q32 8 52 22 Q32 36 12 22 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
      <path d="M22 22 Q42 12 68 22 Q42 32 22 22 Z" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="0.9" />
      <path d="M348 22 Q328 8 308 22 Q328 36 348 22 Z" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
      <path d="M338 22 Q318 12 292 22 Q318 32 338 22 Z" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="0.9" />
      <path d="M104 8 L256 8 Q266 22 256 36 L104 36 Q94 22 104 8 Z" fill="#0d0d0d" stroke="rgba(255,255,255,0.8)" strokeWidth="1.1" />
    </svg>
    <span className="tr-cartouche-text">سُورَةُ {surahNameAr}</span>
  </div>
);

function buildPageLines(pageData: MushafPageData): MushafRenderedLine[] {
  const lines: MushafRenderedLine[] = [];
  const byLineNum = new Map<number, MushafRenderedLine>();

  pageData.ayahs.forEach((ayah, ayahIdx) => {
    const prevAyah = ayahIdx > 0 ? pageData.ayahs[ayahIdx - 1] : null;
    const isNewSurah =
      ayah.numberInSurah === 1 && (!prevAyah || prevAyah.surahNumber !== ayah.surahNumber);
    let pendingHeader: MushafRenderedLine['surahHeader'] = isNewSurah
      ? {
          surahNumber: ayah.surahNumber,
          surahNameAr: ayah.surahNameAr,
          showBismillah: ayah.surahNumber !== 1 && ayah.surahNumber !== 9,
        }
      : undefined;

    let wordInAyahCounter = 0;
    for (const word of ayah.words) {
      const lineNum = word.lineNumber || 1;
      let line = byLineNum.get(lineNum);
      if (!line) {
        line = { lineNumber: lineNum, tokens: [] };
        byLineNum.set(lineNum, line);
        lines.push(line);
      }
      if (pendingHeader && !line.surahHeader) {
        line.surahHeader = pendingHeader;
        pendingHeader = undefined;
      }
      const wordInAyahIdx = word.isEnd ? -1 : wordInAyahCounter++;
      line.tokens.push({ word, ayah, ayahIdx, wordInAyahIdx });
    }
  });

  return lines;
}

interface MushafPageBlockProps {
  pageNum: number;
  pageData?: MushafPageData;
  pageError?: string;
  fontInfo?: { mode: 'tajweed' | 'plain'; family: string };
  fontFailed?: boolean;
  fontScale: 'sm' | 'md' | 'lg';
  hideMode: boolean;
  pageHideState: 'none' | 'active' | 'revealed' | 'hidden';
  recording: boolean;
  isRecitePage: boolean;
  recCursor: { ayahIdx: number; wordIdx: number };
  playingVerseKey: string | null;
  highlightedVerseKey: string | null;
  onRetryPage: (p: number) => void;
  onRevealAyah: (pageNum: number, ayahIdx: number, ayah: MushafAyah) => void;
  onSelectAyah: (ayah: MushafAyah) => void;
  registerPageNode: (pageNum: number, el: HTMLElement | null) => void;
}

const MushafPageBlock: React.FC<MushafPageBlockProps> = React.memo(
  ({
    pageNum,
    pageData,
    pageError,
    fontInfo,
    fontFailed,
    fontScale,
    hideMode,
    pageHideState,
    recording,
    isRecitePage,
    recCursor,
    playingVerseKey,
    highlightedVerseKey,
    onRetryPage,
    onRevealAyah,
    onSelectAyah,
    registerPageNode,
  }) => {
    const pageLines = useMemo(() => (pageData ? buildPageLines(pageData) : []), [pageData]);
    const activeQpcFamily = fontInfo?.family ?? null;
    const pageFontReady = Boolean(activeQpcFamily) || Boolean(fontFailed);

    return (
      <section
        className="tr-mushaf-page-section"
        data-mushaf-page={pageNum}
        ref={(el) => registerPageNode(pageNum, el)}
      >
        {pageError && !pageData ? (
          <div className="tr-loading-box">
            <span style={{ color: '#ff6b70' }}>{pageError}</span>
            <button
              type="button"
              className="masjid-primary-btn"
              style={{ minHeight: 44 }}
              onClick={() => onRetryPage(pageNum)}
            >
              Retry Page {pageNum}
            </button>
          </div>
        ) : !pageData || !pageFontReady ? (
          <div className="tr-page-loading-slot" dir="rtl">
            <span>جاري تحميل صفحة {toArabicDigits(pageNum)}…</span>
          </div>
        ) : (
          <div
            className={`tr-mushaf-page size-${fontScale} ${hideMode ? 'hide-mode' : ''}`}
            dir="rtl"
          >
            <div className="tr-mushaf-lines">
              {pageLines.map((line, lineIdx) => {
                const nextLine = pageLines[lineIdx + 1];
                const isShortSurahEnd =
                  line.tokens.length <= 4 &&
                  (!nextLine || Boolean(nextLine.surahHeader));
                const isActiveReciteLine =
                  recording && isRecitePage && line.tokens.some((t) => t.ayahIdx === recCursor.ayahIdx);
                const isCurrentWordLine =
                  recording &&
                  isRecitePage &&
                  line.tokens.some(
                    (t) =>
                      t.ayahIdx === recCursor.ayahIdx &&
                      !t.word.isEnd &&
                      t.wordInAyahIdx === recCursor.wordIdx
                  );
                const firstHiddenToken =
                  pageHideState === 'active'
                    ? line.tokens.find(
                        (t) =>
                          !t.word.isEnd &&
                          (t.ayahIdx > recCursor.ayahIdx ||
                            (t.ayahIdx === recCursor.ayahIdx && t.wordInAyahIdx >= recCursor.wordIdx))
                      )
                    : pageHideState === 'hidden'
                      ? line.tokens.find((t) => !t.word.isEnd)
                      : undefined;

                return (
                  <React.Fragment key={`${pageData.page}-L${line.lineNumber}`}>
                    {line.surahHeader && (
                      <>
                        <SurahCartouche surahNameAr={line.surahHeader.surahNameAr} />
                        {line.surahHeader.showBismillah && (
                          <div className="tr-bismillah">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>
                        )}
                      </>
                    )}
                    <div
                      data-active-recite-line={
                        isCurrentWordLine || (isActiveReciteLine && recCursor.wordIdx === 0) ? '1' : undefined
                      }
                      className={`tr-mushaf-line ${pageData.page <= 2 || isShortSurahEnd ? 'centered-line' : ''} ${hideMode ? 'hide-mode' : ''} ${isActiveReciteLine ? 'reciting-line' : ''}`}
                      style={
                        activeQpcFamily
                          ? ({
                              fontFamily: `'${activeQpcFamily}', 'KFGQPC Uthmanic HAFS', serif`,
                              fontPalette:
                                fontInfo?.mode === 'tajweed' ? getQpcDarkPalette(pageNum) : 'normal',
                            } as React.CSSProperties)
                          : undefined
                      }
                      onClick={() => {
                        if (hideMode && firstHiddenToken) {
                          onRevealAyah(pageNum, firstHiddenToken.ayahIdx, firstHiddenToken.ayah);
                        }
                      }}
                    >
                      {line.tokens.map((tok) => {
                        const isWordRevealed =
                          pageHideState === 'none' ||
                          pageHideState === 'revealed' ||
                          tok.word.isEnd ||
                          (pageHideState === 'active' &&
                            (tok.ayahIdx < recCursor.ayahIdx ||
                              (tok.ayahIdx === recCursor.ayahIdx && tok.wordInAyahIdx < recCursor.wordIdx)));
                        const isPlaying =
                          playingVerseKey === tok.ayah.verseKey ||
                          highlightedVerseKey === tok.ayah.verseKey;
                        const isRecitingWord =
                          recording &&
                          isRecitePage &&
                          tok.ayahIdx === recCursor.ayahIdx &&
                          !tok.word.isEnd &&
                          tok.wordInAyahIdx === recCursor.wordIdx;

                        const glyphText = activeQpcFamily
                          ? tok.word.codeV2
                          : tok.word.isEnd
                            ? `﴿${toArabicDigits(tok.ayah.numberInSurah)}﴾`
                            : tok.word.textUthmani;

                        return (
                          <span
                            key={`${tok.ayah.verseKey}-${tok.word.position}`}
                            data-verse-key={tok.ayah.verseKey}
                            role="button"
                            tabIndex={0}
                            className={`tr-qpc-word ${tok.word.isEnd ? 'rosette' : ''} ${!isWordRevealed ? 'hidden-word' : ''} ${isPlaying ? 'playing' : ''} ${isRecitingWord ? 'reciting' : ''}`}
                            aria-label={
                              tok.word.isEnd
                                ? `End of verse ${tok.ayah.numberInSurah}`
                                : isWordRevealed
                                  ? tok.word.textUthmani
                                  : `Hidden word in verse ${tok.ayah.numberInSurah}`
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              if (
                                hideMode &&
                                (!isWordRevealed || (pageHideState === 'active' && tok.ayahIdx >= recCursor.ayahIdx))
                              ) {
                                onRevealAyah(pageNum, tok.ayahIdx, tok.ayah);
                              } else {
                                onSelectAyah(tok.ayah);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                if (
                                  hideMode &&
                                  (!isWordRevealed || (pageHideState === 'active' && tok.ayahIdx >= recCursor.ayahIdx))
                                ) {
                                  onRevealAyah(pageNum, tok.ayahIdx, tok.ayah);
                                } else {
                                  onSelectAyah(tok.ayah);
                                }
                              }
                            }}
                          >
                            {glyphText}
                          </span>
                        );
                      })}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Tarteel-style minimal double-hairline page number strip */}
            <div
              className="tr-page-divider"
              aria-label={`Page ${pageData.page}, Juz ${pageData.juz}`}
            >
              <span className="tr-page-divider-label">{pageData.page}</span>
            </div>
          </div>
        )}
      </section>
    );
  }
);

export const QuranMushafView: React.FC<QuranMushafViewProps> = ({
  todayKey,
  progress,
  onUpdateProgress,
  onBack,
}) => {
  const initialPage = Math.max(1, Math.min(604, progress.lastPage || 1));
  const [pageStart, setPageStart] = useState(initialPage);
  const [pageEnd, setPageEnd] = useState(Math.min(604, initialPage + 2));
  const [activePage, setActivePage] = useState(initialPage);
  const [pagesData, setPagesData] = useState<Record<number, MushafPageData>>({});
  const [pageErrors, setPageErrors] = useState<Record<number, string>>({});
  const [pageFonts, setPageFonts] = useState<
    Record<number, { mode: 'tajweed' | 'plain'; family: string }>
  >({});
  const [pageFontFailed, setPageFontFailed] = useState<Record<number, boolean>>({});

  // Reader preferences (persisted in component state)
  const [tajweedEnabled, setTajweedEnabled] = useState(true);
  const [fontScale, setFontScale] = useState<'sm' | 'md' | 'lg'>('md');
  const [activeTafsirSlug, setActiveTafsirSlug] = useState<string>('ar-tafsir-muyassar');
  const [reciterId, setReciterId] = useState<QariReciterMeta['id']>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('phoenix_quran_reciter_v1');
      if (
        saved === 'AlLuhaidan' ||
        saved === 'Dibirov' ||
        saved === 'Alafasy' ||
        saved === 'Minshawi' ||
        saved === 'AbdulBaset'
      ) {
        return saved;
      }
    }
    return 'AlLuhaidan';
  });

  // Overlays & sheets
  const [showDrawer, setShowDrawer] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'chapters' | 'parts' | 'bookmarks'>('chapters');
  const [drawerFilter, setDrawerFilter] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState<QuranSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDashboard, setShowDashboard] = useState(false);
  const [dashTab, setDashTab] = useState<'dashboard' | 'memorization' | 'activity'>('dashboard');
  const [statsRange, setStatsRange] = useState<StatsRange>('lifetime');

  // Active Ayah & Tafsir Sheet (IMG_3267)
  const [selectedAyah, setSelectedAyah] = useState<MushafAyah | null>(null);
  const [tafsirText, setTafsirText] = useState('');
  const [tafsirLoading, setTafsirLoading] = useState(false);

  // Qari Audio Playback (supports both full-surah reciters like Al-Luhaidan and ayah-by-ayah reciters)
  const [playingVerseKey, setPlayingVerseKey] = useState<string | null>(null);
  const [playingSurahNumber, setPlayingSurahNumber] = useState<number | null>(null);
  const [audioPaused, setAudioPaused] = useState(false);
  const [audioTimeSec, setAudioTimeSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Hide-Verses Memorization & Live Arabic Mic Recitation (IMG_3271)
  const [hideMode, setHideMode] = useState(false);
  // Recitation cursor: ayahIdx (0..ayahs.length) and wordIdx within activePage
  const [recCursor, setRecCursor] = useState<{ ayahIdx: number; wordIdx: number }>({ ayahIdx: 0, wordIdx: 0 });
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [heardText, setHeardText] = useState('');
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [speechActive, setSpeechActive] = useState(false);
  const [jumpToast, setJumpToast] = useState<string | null>(null);
  const [highlightedVerseKey, setHighlightedVerseKey] = useState<string | null>(null);
  const [showMistakes, setShowMistakes] = useState(false);

  // Full Offline Quran state (604 pages in IndexedDB + QPC fonts in Cache Storage)
  const [offlineStatus, setOfflineStatus] = useState<OfflineQuranStatus>({
    cachedPages: 0,
    totalPages: 604,
    cachedTajweedFonts: 0,
    cachedPlainFonts: 0,
    hasFallbackFont: false,
  });
  const [offlineDownloading, setOfflineDownloading] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState<OfflineDownloadProgress | null>(null);

  const recordingRef = useRef(false);
  const recRef = useRef<SpeechRecInstance | null>(null);
  const activePageRef = useRef(activePage);
  const pageStartRef = useRef(pageStart);
  const pageEndRef = useRef(pageEnd);
  const pagesDataRef = useRef<Record<number, MushafPageData>>({});
  const pageFontsRef = useRef<Record<number, { mode: 'tajweed' | 'plain'; family: string }>>({});
  const pageDataRef = useRef<MushafPageData | null>(null);
  const cursorRef = useRef<{ ayahIdx: number; wordIdx: number }>({ ayahIdx: 0, wordIdx: 0 });
  const flatWordsRef = useRef<PageWordItem[]>([]);
  const flatCoordsRef = useRef<Array<{ ayahIdx: number; wordIdx: number; verseKey: string }>>([]);
  const mushafScrollRef = useRef<HTMLDivElement | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const pageNodesRef = useRef<Map<number, HTMLElement>>(new Map());
  const visibilityMapRef = useRef<Map<number, number>>(new Map());
  const fetchingPagesRef = useRef<Set<number>>(new Set());
  const fetchingFontsRef = useRef<Set<string>>(new Set());
  const prependAnchorRef = useRef<{ page: number; prevTop: number; targetPrevPage: number } | null>(null);
  const lastScrollTopRef = useRef(0);
  const lastAutoPrependAtRef = useRef(0);
  const suppressObserverUntilRef = useRef(0);
  const lastPersistedPageRef = useRef<number | null>(null);
  const pendingScrollTargetRef = useRef<{ page: number; verseKey?: string; smooth?: boolean } | null>(null);
  const lastScrolledKeyRef = useRef<string>('');
  const lastMatchedWordCountRef = useRef(0);
  const heardTextRef = useRef('');
  const micStatusRef = useRef<string | null>(null);
  const speechActiveRef = useRef(false);
  const speechDecayTimerRef = useRef<number | null>(null);
  const recRestartTimerRef = useRef<number | null>(null);
  const jumpToastTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);
  const offlineAbortRef = useRef<AbortController | null>(null);
  const pendingJumpVerseKeyRef = useRef<string | null>(null);
  const pendingJumpSpokenRef = useRef<string>('');
  const lastGlobalSearchAtRef = useRef(0);
  const lastGlobalQueryRef = useRef('');
  const globalSearchInFlightRef = useRef(false);

  const pageData = pagesData[activePage] ?? null;

  const renderedPages = useMemo(() => {
    const arr: number[] = [];
    for (let p = pageStart; p <= pageEnd; p += 1) {
      arr.push(p);
    }
    return arr;
  }, [pageStart, pageEnd]);

  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);

  useEffect(() => {
    pageStartRef.current = pageStart;
  }, [pageStart]);

  useEffect(() => {
    pageEndRef.current = pageEnd;
  }, [pageEnd]);

  useEffect(() => {
    pagesDataRef.current = pagesData;
    pageDataRef.current = pagesData[activePage] ?? null;
  }, [pagesData, activePage]);

  useEffect(() => {
    pageFontsRef.current = pageFonts;
  }, [pageFonts]);

  useEffect(() => {
    cursorRef.current = recCursor;
  }, [recCursor]);

  const registerPageNode = useCallback((p: number, el: HTMLElement | null) => {
    if (el) {
      pageNodesRef.current.set(p, el);
    } else {
      pageNodesRef.current.delete(p);
      visibilityMapRef.current.delete(p);
    }
  }, []);

  const flatPageWords = useMemo<PageWordItem[]>(() => {
    if (!pageData) return [];
    const out: PageWordItem[] = [];
    for (const ayah of pageData.ayahs) {
      let wIdx = 0;
      for (const w of ayah.words) {
        if (w.isEnd) continue;
        out.push({
          verseKey: ayah.verseKey,
          wordIndex: wIdx,
          text: w.textUthmani,
        });
        wIdx += 1;
      }
    }
    return out;
  }, [pageData]);

  const flatPageCoords = useMemo(() => {
    if (!pageData) return [];
    const coords: Array<{ ayahIdx: number; wordIdx: number; verseKey: string }> = [];
    pageData.ayahs.forEach((ayah, ayahIdx) => {
      let wIdx = 0;
      for (const w of ayah.words) {
        if (w.isEnd) continue;
        coords.push({ ayahIdx, wordIdx: wIdx, verseKey: ayah.verseKey });
        wIdx += 1;
      }
    });
    return coords;
  }, [pageData]);

  useEffect(() => {
    flatWordsRef.current = flatPageWords;
    flatCoordsRef.current = flatPageCoords;
  }, [flatPageWords, flatPageCoords]);

  const fetchSinglePage = useCallback((p: number) => {
    if (pagesDataRef.current[p] || fetchingPagesRef.current.has(p)) return;
    fetchingPagesRef.current.add(p);
    fetchMushafPage(p)
      .then((data) => {
        fetchingPagesRef.current.delete(p);
        setPagesData((prev) => (prev[p] ? prev : { ...prev, [p]: data }));
        setPageErrors((prev) => {
          if (!prev[p]) return prev;
          const next = { ...prev };
          delete next[p];
          return next;
        });
      })
      .catch((err) => {
        fetchingPagesRef.current.delete(p);
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        setPageErrors((prev) => ({
          ...prev,
          [p]: isOffline
            ? `Offline — Page ${p} is not downloaded yet. Connect once and open Settings → Download Full Quran Offline.`
            : err instanceof Error
              ? err.message
              : `Could not load Quran page ${p} from Quran.com.`,
        }));
      });
  }, []);

  // Fetch all pages in the active continuous window [pageStart..pageEnd]
  useEffect(() => {
    for (let p = pageStart; p <= pageEnd; p += 1) {
      fetchSinglePage(p);
    }
  }, [pageStart, pageEnd, fetchSinglePage]);

  // Load official King Fahd Complex QPC v4 COLRv1 (Color Tajweed) or QPC v2 (Monochrome) WOFF2 fonts for all pages in window
  useEffect(() => {
    let cancelled = false;
    const mode: 'tajweed' | 'plain' = tajweedEnabled ? 'tajweed' : 'plain';
    for (let p = pageStart; p <= pageEnd; p += 1) {
      const existing = pageFontsRef.current[p];
      const key = `${p}:${mode}`;
      if (existing?.mode === mode || fetchingFontsRef.current.has(key)) continue;
      fetchingFontsRef.current.add(key);
      loadQpcPageFont(p, mode)
        .then((family) => {
          fetchingFontsRef.current.delete(key);
          if (cancelled) return;
          setPageFonts((prev) => ({ ...prev, [p]: { mode, family } }));
          setPageFontFailed((prev) => {
            if (!prev[p]) return prev;
            const next = { ...prev };
            delete next[p];
            return next;
          });
        })
        .catch(() => {
          fetchingFontsRef.current.delete(key);
          if (cancelled) return;
          setPageFontFailed((prev) => ({ ...prev, [p]: true }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [pageStart, pageEnd, tajweedEnabled]);

  const retryPage = useCallback(
    (p: number) => {
      triggerHaptic('light');
      setPageErrors((prev) => {
        const next = { ...prev };
        delete next[p];
        return next;
      });
      fetchingPagesRef.current.delete(p);
      fetchSinglePage(p);
      const mode: 'tajweed' | 'plain' = tajweedEnabled ? 'tajweed' : 'plain';
      const key = `${p}:${mode}`;
      fetchingFontsRef.current.delete(key);
      void loadQpcPageFont(p, mode)
        .then((family) => {
          setPageFonts((prev) => ({ ...prev, [p]: { mode, family } }));
        })
        .catch(() => {
          setPageFontFailed((prev) => ({ ...prev, [p]: true }));
        });
    },
    [fetchSinglePage, tajweedEnabled]
  );

  // Apply pending voice-jump cursor when target activePage finishes loading
  useEffect(() => {
    const data = pagesData[activePage];
    if (!data) return;
    const pendingKey = pendingJumpVerseKeyRef.current;
    const pendingSpoken = pendingJumpSpokenRef.current;
    if (!pendingKey) return;
    const targetIdx = data.ayahs.findIndex((a) => a.verseKey === pendingKey);
    if (targetIdx >= 0) {
      pendingJumpVerseKeyRef.current = null;
      pendingJumpSpokenRef.current = '';
      let nextCur = { ayahIdx: targetIdx, wordIdx: 0 };
      if (pendingSpoken) {
        const matched = matchSpokenWordsProgress(pendingSpoken, [data.ayahs[targetIdx]], 0, 0);
        if (matched.ayahIdx > 0 && targetIdx + 1 < data.ayahs.length) {
          nextCur = { ayahIdx: targetIdx + 1, wordIdx: 0 };
        } else if (matched.ayahIdx === 0 && matched.wordIdx > 0) {
          nextCur = { ayahIdx: targetIdx, wordIdx: matched.wordIdx };
        }
      }
      setRecCursor(nextCur);
    }
  }, [pagesData, activePage]);

  // Persist reading progress whenever the visible activePage changes & its data is ready
  useEffect(() => {
    const data = pagesData[activePage];
    if (!data || lastPersistedPageRef.current === activePage) return;
    const first = data.ayahs[0];
    if (!first) return;
    lastPersistedPageRef.current = activePage;
    onUpdateProgress((prev) => {
      const hasToday = prev.readingDays.includes(todayKey);
      if (
        prev.lastPage === data.page &&
        prev.lastSurah === first.surahNumber &&
        prev.lastAyah === first.numberInSurah &&
        hasToday
      ) {
        return prev;
      }
      return {
        ...prev,
        lastPage: data.page,
        lastSurah: first.surahNumber,
        lastAyah: first.numberInSurah,
        readingDays: hasToday ? prev.readingDays : [...prev.readingDays, todayKey],
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage, pagesData, todayKey]);

  // Preserve exact scroll position when prepending earlier pages at the top
  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    const scrollEl = mushafScrollRef.current;
    if (!anchor || !scrollEl) return;
    const anchorEl = pageNodesRef.current.get(anchor.page);
    if (anchorEl) {
      const newTop = anchorEl.getBoundingClientRect().top;
      const delta = newTop - anchor.prevTop;
      if (Math.abs(delta) > 0.5) {
        scrollEl.scrollTop += delta;
      }
      anchor.prevTop = anchorEl.getBoundingClientRect().top;
    }
    const prevLoaded =
      Boolean(pagesData[anchor.targetPrevPage]) &&
      (Boolean(pageFonts[anchor.targetPrevPage]) || Boolean(pageFontFailed[anchor.targetPrevPage]));
    if (prevLoaded) {
      prependAnchorRef.current = null;
    }
  }, [pageStart, pagesData, pageFonts, pageFontFailed]);

  const loadPreviousPage = useCallback((withHaptic = false) => {
    const curStart = pageStartRef.current;
    if (curStart <= 1) return;
    if (withHaptic) triggerHaptic('light');
    const anchorEl = pageNodesRef.current.get(curStart);
    if (anchorEl) {
      prependAnchorRef.current = {
        page: curStart,
        prevTop: anchorEl.getBoundingClientRect().top,
        targetPrevPage: curStart - 1,
      };
    }
    lastAutoPrependAtRef.current = Date.now();
    setPageStart((prev) => Math.max(1, prev - 1));
  }, []);

  // Auto-prepend previous page when the user scrolls upward to the top edge
  const handleStreamScroll = useCallback(() => {
    const el = mushafScrollRef.current;
    if (!el) return;
    const st = el.scrollTop;
    const scrollingUp = st < lastScrollTopRef.current;
    lastScrollTopRef.current = st;

    if (
      scrollingUp &&
      st <= 80 &&
      pageStartRef.current > 1 &&
      !prependAnchorRef.current &&
      Boolean(pagesDataRef.current[pageStartRef.current]) &&
      Date.now() - lastAutoPrependAtRef.current > 500
    ) {
      loadPreviousPage(false);
    }
  }, [loadPreviousPage]);

  // Bottom sentinel IntersectionObserver (600px prefetch margin) for seamless infinite scroll to page 604
  useEffect(() => {
    const root = mushafScrollRef.current;
    const sentinel = bottomSentinelRef.current;
    if (!root || !sentinel || pageEnd >= 604) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        const curEnd = pageEndRef.current;
        if (curEnd >= 604) return;
        if (!pagesDataRef.current[curEnd]) return;
        setPageEnd((prev) => Math.min(604, prev + 2));
      },
      { root, rootMargin: '600px 0px 600px 0px', threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [pageEnd, showDashboard]);

  // If the current tail page just finished loading while still near the bottom sentinel, prefetch the next page
  useEffect(() => {
    const root = mushafScrollRef.current;
    const sentinel = bottomSentinelRef.current;
    if (!root || !sentinel || pageEnd >= 604 || !pagesData[pageEnd]) return;
    const rootRect = root.getBoundingClientRect();
    const sentRect = sentinel.getBoundingClientRect();
    if (sentRect.top - rootRect.bottom <= 600) {
      setPageEnd((prev) => Math.min(604, prev + 1));
    }
  }, [pagesData, pageEnd]);

  // Viewport IntersectionObserver across all rendered [data-mushaf-page] containers to live-track activePage
  useEffect(() => {
    const root = mushafScrollRef.current;
    if (!root || showDashboard) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const raw = (entry.target as HTMLElement).dataset.mushafPage;
          const p = Number(raw);
          if (!Number.isFinite(p)) continue;
          if (entry.isIntersecting) {
            visibilityMapRef.current.set(p, entry.intersectionRatio);
          } else {
            visibilityMapRef.current.delete(p);
          }
        }
        if (Date.now() < suppressObserverUntilRef.current) return;
        if (root.scrollTop < 24 && visibilityMapRef.current.has(pageStart)) {
          if (activePageRef.current !== pageStart) {
            setActivePage(pageStart);
          }
          return;
        }
        let bestPage = activePageRef.current;
        let bestRatio = -1;
        visibilityMapRef.current.forEach((ratio, p) => {
          if (ratio > bestRatio || (Math.abs(ratio - bestRatio) < 0.08 && p < bestPage)) {
            bestRatio = ratio;
            bestPage = p;
          }
        });
        if (bestRatio > 0 && bestPage !== activePageRef.current) {
          setActivePage(bestPage);
        }
      },
      {
        root,
        rootMargin: '-12% 0px -48% 0px',
        threshold: [0, 0.1, 0.25, 0.5, 0.75, 1],
      }
    );

    pageNodesRef.current.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [pageStart, pageEnd, showDashboard]);

  // Fulfill programmatic scroll-to-page or scroll-to-ayah target once page data & font are ready
  useEffect(() => {
    const target = pendingScrollTargetRef.current;
    if (!target) return;
    const scrollEl = mushafScrollRef.current;
    if (!scrollEl) return;

    const ready =
      Boolean(pagesData[target.page]) &&
      (Boolean(pageFonts[target.page]) || Boolean(pageFontFailed[target.page]));

    if (target.verseKey) {
      if (!ready) return;
      const verseEl = scrollEl.querySelector<HTMLElement>(`[data-verse-key="${target.verseKey}"]`);
      if (verseEl) {
        pendingScrollTargetRef.current = null;
        verseEl.scrollIntoView({ block: 'center', behavior: target.smooth === false ? 'auto' : 'smooth' });
      }
      return;
    }

    const pageEl = pageNodesRef.current.get(target.page);
    if (pageEl) {
      pendingScrollTargetRef.current = null;
      if (target.page === pageStartRef.current) {
        scrollEl.scrollTo({ top: 0, behavior: target.smooth ? 'smooth' : 'auto' });
      } else {
        pageEl.scrollIntoView({ block: 'start', behavior: target.smooth === false ? 'auto' : 'smooth' });
      }
    }
  }, [pagesData, pageFonts, pageFontFailed, pageStart, pageEnd, activePage]);

  const activePageFont = pageFonts[activePage];
  const activePageFontReady = Boolean(activePageFont) || Boolean(pageFontFailed[activePage]);

  // Smoothly scroll the matched line into center view when reciting
  useEffect(() => {
    if (!recording || !pageData || !activePageFontReady) return;
    const scrollKey = `${activePage}:${recCursor.ayahIdx}`;
    if (lastScrolledKeyRef.current === scrollKey) return;
    const el = mushafScrollRef.current?.querySelector<HTMLElement>('[data-active-recite-line="1"]');
    if (el) {
      lastScrolledKeyRef.current = scrollKey;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activePage, recCursor.ayahIdx, recording, pageData, activePageFontReady]);

  // Live recitation timer
  useEffect(() => {
    if (!recording) return;
    const id = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [recording]);

  const stopAudioPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
      audioRef.current = null;
    }
    setPlayingVerseKey(null);
    setPlayingSurahNumber(null);
    setAudioPaused(false);
    setAudioTimeSec(0);
    setAudioDurationSec(0);
  };

  const updateHeardText = (next: string) => {
    if (heardTextRef.current !== next) {
      heardTextRef.current = next;
      setHeardText(next);
    }
  };

  const updateMicStatus = (next: string | null) => {
    if (micStatusRef.current !== next) {
      micStatusRef.current = next;
      setMicStatus(next);
    }
  };

  const pulseSpeechActivity = () => {
    if (!speechActiveRef.current) {
      speechActiveRef.current = true;
      setSpeechActive(true);
    }
    if (speechDecayTimerRef.current !== null) {
      window.clearTimeout(speechDecayTimerRef.current);
    }
    speechDecayTimerRef.current = window.setTimeout(() => {
      speechDecayTimerRef.current = null;
      speechActiveRef.current = false;
      setSpeechActive(false);
    }, 650);
  };

  const showJumpToast = (msg: string) => {
    setJumpToast(msg);
    if (jumpToastTimerRef.current !== null) {
      window.clearTimeout(jumpToastTimerRef.current);
    }
    jumpToastTimerRef.current = window.setTimeout(() => {
      jumpToastTimerRef.current = null;
      setJumpToast(null);
    }, 2500);
  };

  const cleanupMicResources = () => {
    recordingRef.current = false;
    if (recRestartTimerRef.current !== null) {
      window.clearTimeout(recRestartTimerRef.current);
      recRestartTimerRef.current = null;
    }
    if (speechDecayTimerRef.current !== null) {
      window.clearTimeout(speechDecayTimerRef.current);
      speechDecayTimerRef.current = null;
    }
    speechActiveRef.current = false;
    setSpeechActive(false);
    lastMatchedWordCountRef.current = 0;
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
  };

  useEffect(() => {
    void ensureFallbackUthmaniFontCached();
    void getOfflineQuranStatus().then((st) => setOfflineStatus(st));
    return () => {
      cleanupMicResources();
      if (jumpToastTimerRef.current !== null) {
        window.clearTimeout(jumpToastTimerRef.current);
        jumpToastTimerRef.current = null;
      }
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = null;
      }
      offlineAbortRef.current?.abort();
      offlineAbortRef.current = null;
      stopAudioPlayback();
    };
  }, []);

  const recordRecitedAyah = useCallback(
    (ayah: MushafAyah) => {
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
    },
    [onUpdateProgress, todayKey]
  );

  const handleRevealAyah = useCallback(
    (targetPage: number, ayahIdx: number, ayah: MushafAyah) => {
      triggerHaptic('light');
      if (targetPage !== activePageRef.current) {
        setActivePage(targetPage);
      }
      setRecCursor({ ayahIdx: ayahIdx + 1, wordIdx: 0 });
      recordRecitedAyah(ayah);
    },
    [recordRecitedAyah]
  );

  const revealNextAyah = () => {
    const ayahs = pageDataRef.current?.ayahs ?? [];
    if (ayahs.length === 0) return;
    triggerHaptic('light');
    const cur = cursorRef.current;
    if (cur.ayahIdx < ayahs.length) {
      recordRecitedAyah(ayahs[cur.ayahIdx]);
      setRecCursor({ ayahIdx: cur.ayahIdx + 1, wordIdx: 0 });
    }
  };

  const stopRecitationSession = () => {
    triggerHaptic('light');
    const elapsed = recSeconds;
    cleanupMicResources();
    if (elapsed > 0) {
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
    updateHeardText('');
    updateMicStatus(null);
    pendingJumpVerseKeyRef.current = null;
    pendingJumpSpokenRef.current = '';
  };

  const goToPage = (nextPage: number, targetVerseKey?: string) => {
    const clamped = Math.max(1, Math.min(604, nextPage));
    triggerHaptic('light');
    stopAudioPlayback();
    setShowDrawer(false);
    setShowSearch(false);
    setSelectedAyah(null);
    lastScrolledKeyRef.current = '';
    prependAnchorRef.current = null;
    suppressObserverUntilRef.current = Date.now() + 500;
    visibilityMapRef.current.clear();
    setPageStart(clamped);
    setPageEnd(Math.min(604, clamped + 2));
    setActivePage(clamped);
    setRecCursor({ ayahIdx: 0, wordIdx: 0 });
    pendingScrollTargetRef.current = { page: clamped, verseKey: targetVerseKey, smooth: true };

    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = null;
    }
    if (targetVerseKey) {
      setHighlightedVerseKey(targetVerseKey);
      highlightTimerRef.current = window.setTimeout(() => {
        highlightTimerRef.current = null;
        setHighlightedVerseKey(null);
      }, 2800);
    } else {
      setHighlightedVerseKey(null);
    }
  };

  const spawnSpeechRecognizer = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechCtor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!SpeechCtor) {
      updateMicStatus(
        'Live speech recognition is blocked by this browser — tap hidden lines or < to reveal as you recite, or tap 📄 to play Qari audio.'
      );
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = 'ar-SA';
      rec.continuous = true;
      rec.interimResults = true;
      lastMatchedWordCountRef.current = 0;

      rec.onspeechstart = () => {
        if (!recordingRef.current) return;
        pulseSpeechActivity();
      };
      rec.onspeechend = () => {
        // Decay timer naturally clears speechActive
      };
      rec.onresult = (ev) => {
        if (!recordingRef.current) return;
        pulseSpeechActivity();

        let fullTranscript = '';
        let displayRaw = '';
        const displayStart = Math.max(0, ev.results.length - 3);
        for (let i = 0; i < ev.results.length; i += 1) {
          const piece = ev.results[i]?.[0]?.transcript ?? '';
          if (piece) {
            fullTranscript += `${piece} `;
            if (i >= displayStart) displayRaw += `${piece} `;
          }
        }
        const cleanDisplay = displayRaw.trim();
        if (!cleanDisplay) return;
        updateHeardText(cleanDisplay.slice(-46));
        updateMicStatus(null);

        const allSpokenWords = normalizeArabicForMatch(fullTranscript)
          .split(' ')
          .filter((tok) => tok.length >= 1);
        if (allSpokenWords.length === 0) return;

        if (allSpokenWords.length < lastMatchedWordCountRef.current) {
          lastMatchedWordCountRef.current = Math.max(0, allSpokenWords.length - 1);
        }

        const unconsumedWords = allSpokenWords.slice(lastMatchedWordCountRef.current);
        if (unconsumedWords.length === 0) return;

        const page = pageDataRef.current;
        const flatWords = flatWordsRef.current;
        const coords = flatCoordsRef.current;
        if (!page || flatWords.length === 0) return;

        const cur = cursorRef.current;
        let curFlatIdx = coords.length;
        for (let i = 0; i < coords.length; i += 1) {
          const c = coords[i];
          if (c.ayahIdx > cur.ayahIdx || (c.ayahIdx === cur.ayahIdx && c.wordIdx >= cur.wordIdx)) {
            curFlatIdx = i;
            break;
          }
        }

        const matched = matchPageRecitation(flatWords, curFlatIdx, unconsumedWords.join(' '));
        if (matched.advanced) {
          lastMatchedWordCountRef.current += matched.consumedSpokenCount;

          if (matched.completedVerseKeys.length > 0) {
            const ayahByKey = new Map(page.ayahs.map((a) => [a.verseKey, a]));
            for (const vk of matched.completedVerseKeys) {
              const doneAyah = ayahByKey.get(vk);
              if (doneAyah) recordRecitedAyah(doneAyah);
            }
          }

          const nextCur =
            matched.cursor >= coords.length
              ? { ayahIdx: page.ayahs.length, wordIdx: 0 }
              : { ayahIdx: coords[matched.cursor].ayahIdx, wordIdx: coords[matched.cursor].wordIdx };

          if (cur.ayahIdx !== nextCur.ayahIdx || cur.wordIdx !== nextCur.wordIdx) {
            setRecCursor(nextCur);
          }

          if (matched.cursor >= coords.length && page.page < 604) {
            const nextP = page.page + 1;
            suppressObserverUntilRef.current = Date.now() + 500;
            setPageEnd((prev) => Math.max(prev, Math.min(604, nextP + 1)));
            setActivePage(nextP);
            setRecCursor({ ayahIdx: 0, wordIdx: 0 });
            pendingScrollTargetRef.current = { page: nextP, smooth: true };
          }
          return;
        }

        // Prevent stale unmatched buffer from growing endlessly
        if (unconsumedWords.length > 12) {
          lastMatchedWordCountRef.current = allSpokenWords.length - 6;
        }

        // Whole-Quran Ayah Auto-Jump when >=3 new words don't match the current page
        if (unconsumedWords.length >= 3) {
          const recentSlice = unconsumedWords.slice(-5);
          const phrase = recentSlice.join(' ');
          const now = Date.now();
          if (
            phrase.length >= 10 &&
            !globalSearchInFlightRef.current &&
            phrase !== lastGlobalQueryRef.current &&
            now - lastGlobalSearchAtRef.current >= 1400
          ) {
            lastGlobalSearchAtRef.current = now;
            lastGlobalQueryRef.current = phrase;
            globalSearchInFlightRef.current = true;
            const snapshotLen = allSpokenWords.length;

            void findAyahAcrossQuran(phrase)
              .then((hit) => {
                if (!hit || !recordingRef.current) return;
                const surahMeta = getSurahMeta(hit.surah);
                const curPage = activePageRef.current;

                if (hit.pageNumber === curPage) {
                  const ayahs = pageDataRef.current?.ayahs ?? [];
                  const targetIdx = ayahs.findIndex((a) => a.verseKey === hit.verseKey);
                  if (targetIdx >= 0) {
                    const partial = matchSpokenWordsProgress(phrase, [ayahs[targetIdx]], 0, 0);
                    let nextCur = { ayahIdx: targetIdx, wordIdx: 0 };
                    if (partial.ayahIdx > 0 && targetIdx + 1 < ayahs.length) {
                      nextCur = { ayahIdx: targetIdx + 1, wordIdx: 0 };
                    } else if (partial.ayahIdx === 0 && partial.wordIdx > 0) {
                      nextCur = { ayahIdx: targetIdx, wordIdx: partial.wordIdx };
                    }
                    if (
                      cursorRef.current.ayahIdx !== nextCur.ayahIdx ||
                      cursorRef.current.wordIdx !== nextCur.wordIdx
                    ) {
                      setRecCursor(nextCur);
                    }
                    lastMatchedWordCountRef.current = Math.max(
                      lastMatchedWordCountRef.current,
                      snapshotLen
                    );
                  }
                  return;
                }

                showJumpToast(`Jumping to ${surahMeta.nameEn} ${hit.verseKey} · p.${hit.pageNumber}…`);
                pendingJumpVerseKeyRef.current = hit.verseKey;
                pendingJumpSpokenRef.current = phrase;
                lastMatchedWordCountRef.current = Math.max(
                  lastMatchedWordCountRef.current,
                  snapshotLen
                );
                goToPage(hit.pageNumber, hit.verseKey);
              })
              .finally(() => {
                globalSearchInFlightRef.current = false;
              });
          }
        }
      };
      rec.onerror = (ev) => {
        const err = ev?.error ?? '';
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          updateMicStatus(
            'Microphone/Speech permission denied in Safari Settings — tap hidden lines or < to step through verses.'
          );
        } else if (err !== 'no-speech' && err !== 'aborted') {
          updateMicStatus('Listening… speak clearly in Arabic, or tap < to reveal next ayah.');
        }
      };
      rec.onend = () => {
        // Fast 80ms restart on iOS Safari so continuous recitation recovers immediately after pauses
        if (recordingRef.current) {
          if (recRestartTimerRef.current !== null) {
            window.clearTimeout(recRestartTimerRef.current);
          }
          recRestartTimerRef.current = window.setTimeout(() => {
            recRestartTimerRef.current = null;
            if (recordingRef.current) {
              spawnSpeechRecognizer();
            }
          }, 80);
        }
      };
      recRef.current = rec;
      rec.start();
    } catch {
      updateMicStatus(
        'Speech engine unavailable on this iOS mode — timer is active; tap < or hidden lines to reveal.'
      );
    }
  };

  const startRecitationSession = () => {
    triggerHaptic('light');
    stopAudioPlayback();
    updateMicStatus('Listening in Arabic (ar-SA)…');
    updateHeardText('');
    setRecSeconds(0);
    setRecording(true);
    recordingRef.current = true;
    lastScrolledKeyRef.current = '';
    lastGlobalQueryRef.current = '';
    lastMatchedWordCountRef.current = 0;
    spawnSpeechRecognizer();
  };

  const selectReciter = (nextId: QariReciterMeta['id']) => {
    triggerHaptic('light');
    setReciterId(nextId);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('phoenix_quran_reciter_v1', nextId);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const toggleAudioPause = () => {
    const audio = audioRef.current;
    if (!audio) return;
    triggerHaptic('light');
    if (audio.paused) {
      setAudioPaused(false);
      void audio.play().catch(() => stopAudioPlayback());
    } else {
      audio.pause();
      setAudioPaused(true);
    }
  };

  const seekAudio = (nextSec: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(nextSec)) return;
    audio.currentTime = Math.max(0, nextSec);
    setAudioTimeSec(audio.currentTime);
  };

  const playSurahAudio = (
    surahNumber: number,
    targetReciterId: QariReciterMeta['id'] = reciterId,
    autoAdvanceNextSurah = true
  ) => {
    const recMeta = getReciterMeta(targetReciterId);
    const meta = getSurahMeta(surahNumber);
    if (recMeta.availableSurahs && !recMeta.availableSurahs.includes(surahNumber)) {
      triggerHaptic('light');
      showJumpToast(
        `${recMeta.nameAr}: ${meta.nameEn} not recorded (${recMeta.availableSurahs.length} surahs in Settings ⚙️)`
      );
      return;
    }
    if (playingSurahNumber === surahNumber && audioRef.current && targetReciterId === reciterId) {
      toggleAudioPause();
      return;
    }
    triggerHaptic('light');
    stopAudioPlayback();
    const url = getSurahAudioUrl(surahNumber, targetReciterId);
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingSurahNumber(surahNumber);
    setAudioPaused(false);
    setAudioTimeSec(0);
    setAudioDurationSec(0);

    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) {
        setAudioDurationSec(audio.duration);
      }
    };
    audio.ontimeupdate = () => {
      if (Number.isFinite(audio.currentTime)) {
        setAudioTimeSec(audio.currentTime);
      }
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setAudioDurationSec(audio.duration);
      }
    };
    audio.onended = () => {
      if (autoAdvanceNextSurah) {
        let nextSurahNum: number | null = null;
        if (recMeta.availableSurahs) {
          const idx = recMeta.availableSurahs.indexOf(surahNumber);
          if (idx >= 0 && idx + 1 < recMeta.availableSurahs.length) {
            nextSurahNum = recMeta.availableSurahs[idx + 1];
          }
        } else if (surahNumber < 114) {
          nextSurahNum = surahNumber + 1;
        }
        if (nextSurahNum !== null) {
          const nextSurah = getSurahMeta(nextSurahNum);
          goToPage(nextSurah.startPage);
          playSurahAudio(nextSurah.number, targetReciterId, true);
          return;
        }
      }
      stopAudioPlayback();
    };
    audio.onerror = () => {
      stopAudioPlayback();
      showJumpToast(`Could not stream ${meta.nameEn} — check your connection.`);
    };
    void audio.play().catch(() => {
      stopAudioPlayback();
    });
  };

  const handlePlayFeaturedSurah = (
    surahNumber: number,
    targetReciter: 'AlLuhaidan' | 'Dibirov' = 'AlLuhaidan'
  ) => {
    const meta = getSurahMeta(surahNumber);
    const recMeta = getReciterMeta(targetReciter);
    selectReciter(targetReciter);
    setShowSettings(false);
    goToPage(meta.startPage);
    playSurahAudio(surahNumber, targetReciter, true);
    showJumpToast(`${recMeta.nameAr} · سورة ${meta.nameAr}`);
  };

  const playAyahAudio = (ayah: MushafAyah, autoAdvancePage = false) => {
    const activeReciter = getReciterMeta(reciterId);
    if (activeReciter.mode === 'surah') {
      playSurahAudio(ayah.surahNumber, reciterId, autoAdvancePage);
      return;
    }
    if (playingVerseKey === ayah.verseKey) {
      triggerHaptic('light');
      stopAudioPlayback();
      return;
    }
    triggerHaptic('light');
    stopAudioPlayback();
    const url = getAyahAudioUrl(ayah.surahNumber, ayah.numberInSurah, reciterId);
    const audio = new Audio(url);
    audioRef.current = audio;
    setPlayingVerseKey(ayah.verseKey);
    audio.onended = () => {
      if (autoAdvancePage) {
        const curPageData = pagesDataRef.current[ayah.page] ?? pageDataRef.current;
        if (curPageData) {
          const list = curPageData.ayahs;
          const idx = list.findIndex((a) => a.verseKey === ayah.verseKey);
          if (idx >= 0 && idx + 1 < list.length) {
            const nextAyah = list[idx + 1];
            const el = mushafScrollRef.current?.querySelector<HTMLElement>(
              `[data-verse-key="${nextAyah.verseKey}"]`
            );
            el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            playAyahAudio(nextAyah, true);
            return;
          }
          if (curPageData.page < 604) {
            const nextPageNum = curPageData.page + 1;
            setPageEnd((prev) => Math.max(prev, Math.min(604, nextPageNum + 1)));
            const cachedNext = pagesDataRef.current[nextPageNum];
            const advanceToPage = (nextData: MushafPageData) => {
              const firstNext = nextData.ayahs[0];
              if (!firstNext) {
                setPlayingVerseKey(null);
                return;
              }
              pendingScrollTargetRef.current = {
                page: nextPageNum,
                verseKey: firstNext.verseKey,
                smooth: true,
              };
              playAyahAudio(firstNext, true);
            };
            if (cachedNext) {
              advanceToPage(cachedNext);
            } else {
              void fetchMushafPage(nextPageNum)
                .then((nextData) => {
                  setPagesData((prev) => (prev[nextPageNum] ? prev : { ...prev, [nextPageNum]: nextData }));
                  advanceToPage(nextData);
                })
                .catch(() => {
                  setPlayingVerseKey(null);
                });
            }
            return;
          }
        }
      }
      setPlayingVerseKey(null);
    };
    audio.onerror = () => {
      setPlayingVerseKey(null);
    };
    void audio.play().catch(() => {
      setPlayingVerseKey(null);
    });
  };

  const openTafsirForAyah = useCallback(
    (ayah: MushafAyah, slug?: string) => {
      triggerHaptic('light');
      const resolvedSlug = slug ?? activeTafsirSlug;
      setSelectedAyah(ayah);
      setActiveTafsirSlug(resolvedSlug);
      setTafsirLoading(true);
      setTafsirText('');
      void fetchAyahTafsir(ayah.surahNumber, ayah.numberInSurah, resolvedSlug)
        .then((txt) => setTafsirText(txt))
        .catch(() => setTafsirText('تعذّر تحميل التفسير — تأكد من الاتصال بالإنترنت.'))
        .finally(() => setTafsirLoading(false));
    },
    [activeTafsirSlug]
  );

  const parsedSearchRef = useMemo(() => parseQuranReference(searchInput), [searchInput]);
  const matchedSearchSurahs = useMemo(() => {
    const q = searchInput.trim();
    if (!q) return [];
    if (parsedSearchRef?.kind === 'verse' || parsedSearchRef?.kind === 'page') return [];
    return searchSurahs(q).slice(0, 10);
  }, [searchInput, parsedSearchRef]);

  const directSearchPageNum = useMemo(() => {
    const cleaned = normalizeSearchDigits(searchInput).trim();
    if (!/^\d{1,3}$/.test(cleaned)) return null;
    const n = Number(cleaned);
    return n >= 1 && n <= 604 ? n : null;
  }, [searchInput]);

  const handleJumpVerseRef = async (surahNumber: number, ayahNumber: number) => {
    const verseKey = `${surahNumber}:${ayahNumber}`;
    const surahMeta = getSurahMeta(surahNumber);
    const exactPage = await fetchVersePageNumber(verseKey);
    const targetPage = exactPage ?? estimateVersePage(surahNumber, ayahNumber);
    goToPage(targetPage, verseKey);
    showJumpToast(`${surahMeta.nameEn} ${verseKey} · Page ${targetPage}`);
  };

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchInput.trim();
    if (!raw) return;

    // 1. Direct verse reference ("67:18", "45 12", "Mulk 18", "الملك ١٨")
    if (parsedSearchRef?.kind === 'verse' && parsedSearchRef.surah && parsedSearchRef.ayah) {
      await handleJumpVerseRef(parsedSearchRef.surah.number, parsedSearchRef.ayah);
      return;
    }

    // 2. Direct explicit page reference ("p 562", "page 562", "صفحة 562")
    if (parsedSearchRef?.kind === 'page' && parsedSearchRef.page) {
      goToPage(parsedSearchRef.page);
      return;
    }

    // 3. Direct surah jump when user typed an English surah name or surah number and pressed Enter
    const hasArabic = normalizeArabicForMatch(raw).length >= 2;
    if (!hasArabic && matchedSearchSurahs.length > 0) {
      goToPage(matchedSearchSurahs[0].startPage);
      return;
    }
    if (!hasArabic && directSearchPageNum !== null) {
      goToPage(directSearchPageNum);
      return;
    }

    // 4. Arabic full-text verse search (offline IndexedDB first, then online fallback)
    if (!hasArabic) return;
    setSearching(true);
    try {
      const hits = await searchQuranArabic(raw);
      setSearchResults(hits);
    } finally {
      setSearching(false);
    }
  };

  const handleJumpSearchHit = async (hit: QuranSearchHit) => {
    const exactPage = await fetchVersePageNumber(hit.verseKey);
    goToPage(exactPage ?? hit.page, hit.verseKey);
  };

  const handleStartOfflineDownload = async () => {
    if (offlineDownloading) return;
    triggerHaptic('light');
    const controller = new AbortController();
    offlineAbortRef.current = controller;
    setOfflineDownloading(true);
    try {
      await downloadFullQuranOffline({
        includeFonts: true,
        fontMode: tajweedEnabled ? 'tajweed' : 'plain',
        signal: controller.signal,
        onProgress: (prog) => {
          setOfflineProgress(prog);
        },
      });
    } finally {
      offlineAbortRef.current = null;
      setOfflineDownloading(false);
      const st = await getOfflineQuranStatus();
      setOfflineStatus(st);
      if (st.cachedPages >= st.totalPages) {
        showJumpToast('Full Quran saved offline (all 604 pages)');
      }
    }
  };

  const handlePauseOfflineDownload = () => {
    triggerHaptic('light');
    offlineAbortRef.current?.abort();
    offlineAbortRef.current = null;
  };

  const handleClearOfflineCache = async () => {
    triggerHaptic('light');
    offlineAbortRef.current?.abort();
    offlineAbortRef.current = null;
    await clearOfflineQuranStorage();
    setOfflineProgress(null);
    const st = await getOfflineQuranStatus();
    setOfflineStatus(st);
  };

  const isPageBookmarked = progress.bookmarks.some((b) => b.page === activePage);

  const togglePageBookmark = () => {
    if (!pageData) return;
    const first = pageData.ayahs[0];
    if (!first) return;
    triggerHaptic('light');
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

  const drawerParsedRef = useMemo(() => parseQuranReference(drawerFilter), [drawerFilter]);

  const filteredSurahs = useMemo(() => {
    const q = drawerFilter.trim();
    if (!q) return SURAH_LIST;
    if (drawerParsedRef?.surah) return [drawerParsedRef.surah];
    return searchSurahs(q);
  }, [drawerFilter, drawerParsedRef]);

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
    return { seconds, verses, deeds: letters * 10 };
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
     VIEW 2: TARTEEL PROGRESS DASHBOARD (IMG_3264, IMG_3265, IMG_3266)
     ========================================================================= */
  if (showDashboard) {
    return (
      <div className="cal-screen tr-shell">
        <header className="tr-topbar">
          <button
            type="button"
            className="tr-icon-btn"
            aria-label="Back to Mushaf"
            onClick={() => setShowDashboard(false)}
          >
            <ArrowLeft size={19} aria-hidden="true" />
          </button>
          <h2 className="cal-topbar-title" style={{ flex: 1, textAlign: 'center' }}>
            Quran Progress
          </h2>
          <span style={{ width: 36 }} aria-hidden="true" />
        </header>

        <div className="cal-underline-tabs" role="tablist" aria-label="Quran progress tabs" style={{ background: '#111' }}>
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

        <div className="cal-scroll-body" style={{ background: '#0a0a0a' }}>
          {dashTab === 'dashboard' && (
            <>
              <div style={{ padding: '2px 2px 0' }}>
                <strong style={{ fontSize: 18, color: '#4ade80' }}>Salam!</strong>
              </div>

              <div className="cal-card masjid-streak-card" style={{ background: '#141414' }}>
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

              <button
                type="button"
                className="cal-card"
                style={{ background: '#141414', textAlign: 'left', cursor: 'pointer' }}
                onClick={() => setShowDashboard(false)}
              >
                <div className="cal-row-between">
                  <div>
                    <span className="cal-tiny-date">Continue Reciting</span>
                    <strong style={{ display: 'block', fontSize: 16, color: '#fff', marginTop: 2 }}>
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
                <span className="cal-card-sub">
                  Tap any Surah to mark memorized ({totalMemorizedAyahs}/{TOTAL_QURAN_AYAHS} verses)
                </span>
                <span className="masjid-emerald-badge">{completionPct}%</span>
              </div>
              <div className="cal-card" style={{ background: '#141414', padding: '4px 14px' }}>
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
                              <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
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
            <div className="cal-card" style={{ background: '#141414', gap: 12 }}>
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
          )}
        </div>
      </div>
    );
  }

  /* =========================================================================
     VIEW 1: AUTHENTIC TARTEEL PITCH-BLACK MEDINA MUSHAF (IMG_3260, 3268, 3271)
     ========================================================================= */
  const currentSurahName = pageData?.primarySurahNameEn ?? getSurahMeta(progress.lastSurah).nameEn;
  const currentJuz = pageData?.juz ?? getSurahMeta(progress.lastSurah).juz;
  const currentHizb = pageData?.hizb ?? Math.max(1, currentJuz * 2 - 1);
  const activeAyahForTools =
    pageData?.ayahs[Math.min(Math.max(0, recCursor.ayahIdx), Math.max(0, (pageData?.ayahs.length ?? 1) - 1))] ??
    pageData?.ayahs[0] ??
    null;

  return (
    <div className="cal-screen tr-shell">
      {/* Exact Tarteel Top Bar: Back + Menu | Wide Surah/Page Pill w/ Bookmark | Search | Settings */}
      <header className="tr-topbar">
        <button
          type="button"
          className="tr-icon-btn"
          aria-label="Back to Masjid"
          onClick={() => {
            if (recording) stopRecitationSession();
            stopAudioPlayback();
            onBack();
          }}
        >
          <ArrowLeft size={18} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tr-icon-btn"
          aria-label="Open Surahs and Juz index"
          onClick={() => {
            triggerHaptic('light');
            setShowDrawer(true);
          }}
        >
          <Menu size={20} aria-hidden="true" />
        </button>

        <div className="tr-header-pill">
          <button
            type="button"
            className="tr-header-pill-main"
            onClick={() => {
              triggerHaptic('light');
              setShowDrawer(true);
            }}
          >
            <strong className="tr-header-surah">{currentSurahName}</strong>
            <span className="tr-header-meta">
              Page {activePage} | Juz {currentJuz} | Hizb {currentHizb}
            </span>
          </button>
          <button
            type="button"
            className="tr-pill-bookmark"
            aria-label={isPageBookmarked ? 'Remove page bookmark' : 'Bookmark this page'}
            onClick={togglePageBookmark}
          >
            <Bookmark
              size={17}
              fill={isPageBookmarked ? '#4ade80' : 'none'}
              color={isPageBookmarked ? '#4ade80' : '#737373'}
              aria-hidden="true"
            />
          </button>
        </div>

        <button
          type="button"
          className="tr-icon-btn"
          aria-label="Search Quran"
          onClick={() => {
            triggerHaptic('light');
            setShowSearch(true);
          }}
        >
          <Search size={19} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tr-icon-btn"
          aria-label="Mushaf settings and Tafsir"
          onClick={() => {
            triggerHaptic('light');
            void getOfflineQuranStatus().then((st) => setOfflineStatus(st));
            setShowSettings(true);
          }}
        >
          <Settings size={19} aria-hidden="true" />
        </button>
      </header>

      {/* Sleek OLED Jump Toast */}
      {jumpToast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'absolute',
            top: 64,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 25,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 14px',
            borderRadius: 999,
            background: 'rgba(11, 14, 22, 0.94)',
            border: '1px solid rgba(74, 222, 128, 0.45)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.65)',
            color: '#dcfce7',
            fontSize: 12.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            maxWidth: 'calc(100% - 28px)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            pointerEvents: 'none',
          }}
        >
          <span className="tr-live-dot" aria-hidden="true" />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{jumpToast}</span>
        </div>
      )}

      {/* Authentic King Fahd Complex Medina Mushaf — Continuous Vertical Scroll Stream */}
      <div className="tr-mushaf-scroll" ref={mushafScrollRef} onScroll={handleStreamScroll}>
        <div className="tr-mushaf-stream">
          {pageStart > 1 && (
            <div className="tr-prev-loader-wrap" dir="rtl">
              <button
                type="button"
                className="tr-prev-loader-btn"
                onClick={() => loadPreviousPage(true)}
              >
                تحميل الصفحة السابقة · صفحة {toArabicDigits(pageStart - 1)}
              </button>
            </div>
          )}

          {renderedPages.map((p) => {
            const pageHideState: 'none' | 'active' | 'revealed' | 'hidden' = !hideMode
              ? 'none'
              : p === activePage
                ? 'active'
                : p < activePage
                  ? 'revealed'
                  : 'hidden';
            return (
              <MushafPageBlock
                key={p}
                pageNum={p}
                pageData={pagesData[p]}
                pageError={pageErrors[p]}
                fontInfo={pageFonts[p]}
                fontFailed={pageFontFailed[p]}
                fontScale={fontScale}
                hideMode={hideMode}
                pageHideState={pageHideState}
                recording={recording}
                isRecitePage={p === activePage}
                recCursor={recCursor}
                playingVerseKey={playingVerseKey}
                highlightedVerseKey={highlightedVerseKey}
                onRetryPage={retryPage}
                onRevealAyah={handleRevealAyah}
                onSelectAyah={openTafsirForAyah}
                registerPageNode={registerPageNode}
              />
            );
          })}

          {pageEnd < 604 && (
            <div ref={bottomSentinelRef} className="tr-stream-sentinel" dir="rtl" aria-hidden="true">
              <span>جاري تحميل الصفحة التالية…</span>
            </div>
          )}
        </div>
      </div>

      {/* Exact Tarteel Floating Bottom Overlay Bar (IMG_3260 & IMG_3271) */}
      <div className="tr-floating-dock">
        {/* Sleek Full-Surah Mini Audio Player (e.g., Sheikh Muhammad Al-Luhaidan) */}
        {playingSurahNumber !== null && (() => {
          const playingMeta = getSurahMeta(playingSurahNumber);
          const recMeta = getReciterMeta(reciterId);
          return (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 16,
                background: 'rgba(18, 22, 20, 0.94)',
                border: '1px solid rgba(74, 222, 128, 0.35)',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.6)',
                backdropFilter: 'blur(12px)',
                WebkitBackdropFilter: 'blur(12px)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="tr-circle-btn"
                  style={{ minWidth: 36, minHeight: 36, background: 'rgba(74, 222, 128, 0.16)', color: '#4ade80' }}
                  aria-label={audioPaused ? 'Resume recitation' : 'Pause recitation'}
                  onClick={toggleAudioPause}
                >
                  {audioPaused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
                </button>
                <div style={{ flex: 1, minWidth: 0, textAlign: 'right' }} dir="rtl">
                  <strong style={{ display: 'block', fontSize: 13.5, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    سورة {playingMeta.nameAr} · {recMeta.nameAr}
                  </strong>
                  <span className="cal-tiny-date mono" dir="ltr">
                    {formatTimerClock(Math.floor(audioTimeSec))}
                    {audioDurationSec > 0 ? ` / ${formatTimerClock(Math.floor(audioDurationSec))}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  className="tr-icon-btn"
                  style={{ minWidth: 36, minHeight: 36 }}
                  aria-label="Stop recitation audio"
                  onClick={() => {
                    triggerHaptic('light');
                    stopAudioPlayback();
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
              {audioDurationSec > 0 && (
                <input
                  type="range"
                  min={0}
                  max={Math.ceil(audioDurationSec)}
                  value={Math.min(Math.ceil(audioDurationSec), Math.floor(audioTimeSec))}
                  aria-label="Seek Surah recitation"
                  onChange={(e) => seekAudio(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#4ade80', height: 4, margin: 0 }}
                />
              )}
            </div>
          );
        })()}

        {/* Live Speech Feedback / Status Chip when Recording */}
        {recording && (heardText || micStatus) && (
          <div className="tr-live-hearing-bar" dir={heardText ? 'rtl' : 'ltr'}>
            <span className="tr-live-dot" aria-hidden="true" />
            <span>{heardText || micStatus}</span>
          </div>
        )}

        <div className="tr-dock-row">
          <div className="tr-dock-left">
            {recording && (
              <div className="masjid-rec-timer">
                <span className="masjid-rec-dot" aria-hidden="true" />
                <span className="mono">{formatTimerClock(recSeconds)}</span>
              </div>
            )}

            <div className="tr-dock-pills">
              <button
                type="button"
                className="tr-pill-btn"
                onClick={() => {
                  triggerHaptic('light');
                  setShowMistakes(true);
                }}
              >
                <span>Mistakes</span>
                {progress.mistakes.length > 0 && (
                  <span className="masjid-mistake-count">{progress.mistakes.length}</span>
                )}
              </button>

              <button
                type="button"
                className="tr-circle-btn"
                aria-label={
                  playingSurahNumber !== null || playingVerseKey !== null
                    ? 'Pause Qari audio'
                    : `Play ${getReciterMeta(reciterId).nameAr}`
                }
                onClick={() => {
                  const activeRec = getReciterMeta(reciterId);
                  if (activeRec.mode === 'surah') {
                    const targetSurah = pageData?.primarySurahNumber ?? progress.lastSurah ?? 1;
                    playSurahAudio(targetSurah, reciterId, true);
                  } else if (activeAyahForTools) {
                    playAyahAudio(activeAyahForTools, true);
                  }
                }}
              >
                {(playingSurahNumber !== null && !audioPaused) || playingVerseKey !== null ? (
                  <Pause size={16} style={{ color: '#4ade80' }} aria-hidden="true" />
                ) : (
                  <Volume2 size={16} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                className="tr-circle-btn"
                aria-label="Open Tafsir and Qari audio"
                onClick={() => {
                  if (activeAyahForTools) openTafsirForAyah(activeAyahForTools);
                }}
              >
                <FileText size={16} aria-hidden="true" />
              </button>

              <div className={`tr-hide-cluster ${hideMode ? 'active' : ''}`}>
                <button
                  type="button"
                  className="tr-circle-btn"
                  aria-label={hideMode ? 'Show all verses' : 'Hide verses for memorization'}
                  onClick={() => {
                    triggerHaptic('light');
                    setHideMode((v) => !v);
                    setRecCursor({ ayahIdx: 0, wordIdx: 0 });
                  }}
                >
                  {hideMode ? (
                    <EyeOff size={16} style={{ color: '#4ade80' }} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
                {hideMode && (
                  <>
                    <button
                      type="button"
                      className="tr-circle-btn"
                      aria-label="Reveal next verse"
                      onClick={revealNextAyah}
                    >
                      <ChevronLeft size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tr-circle-btn"
                      aria-label="Hide all verses on page"
                      onClick={() => setRecCursor({ ayahIdx: 0, wordIdx: 0 })}
                    >
                      <ChevronsLeft size={16} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Glowing Mint-Emerald Tarteel Mic / Stop FAB driven by STT speech activity (zero getUserMedia contention) */}
          <button
            type="button"
            className={`tr-mic-fab ${recording ? 'recording' : ''}`}
            style={
              recording
                ? {
                    boxShadow: speechActive
                      ? '0 0 38px rgba(74, 222, 128, 0.92), 0 0 0 8px rgba(74, 222, 128, 0.2)'
                      : '0 0 24px rgba(74, 222, 128, 0.56), 0 0 0 3px rgba(74, 222, 128, 0.12)',
                    transform: speechActive ? 'scale(1.06)' : 'scale(1)',
                    transition: 'box-shadow 180ms ease, transform 180ms ease',
                  }
                : undefined
            }
            aria-label={recording ? 'Stop recitation session' : 'Start Arabic recitation mic'}
            onClick={() => (recording ? stopRecitationSession() : startRecitationSession())}
          >
            {recording ? (
              <Square size={20} fill="#ffffff" color="#ffffff" aria-hidden="true" />
            ) : (
              <Mic size={23} color="#ffffff" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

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
          <div className="cal-modal-sheet masjid-drawer-sheet tr-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />

            <div className="cal-row-between">
              <strong style={{ fontSize: 15, color: '#e5e5e5' }}>Recently Read</strong>
              <button type="button" className="tr-icon-btn" aria-label="Close index" onClick={() => setShowDrawer(false)}>
                <X size={17} aria-hidden="true" />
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
                <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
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
                  { id: 'parts', label: 'Parts' },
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

            {drawerTab === 'chapters' && (
              <>
                <input
                  className="cal-input"
                  dir="auto"
                  placeholder="Surah name or verse (e.g. Kahf, 67:18, 45 12)…"
                  value={drawerFilter}
                  onChange={(e) => setDrawerFilter(e.target.value)}
                />
                {drawerParsedRef?.kind === 'verse' && drawerParsedRef.surah && drawerParsedRef.ayah && (
                  <button
                    type="button"
                    className="masjid-recent-pill"
                    onClick={() =>
                      void handleJumpVerseRef(drawerParsedRef.surah!.number, drawerParsedRef.ayah!)
                    }
                  >
                    <span className="masjid-recent-ref">{drawerParsedRef.verseKey}</span>
                    <div style={{ flex: 1, textAlign: 'left' }}>
                      <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                        {drawerParsedRef.surah.nameEn} · Verse {drawerParsedRef.ayah}
                      </strong>
                      <span className="cal-tiny-date">سورة {drawerParsedRef.surah.nameAr}</span>
                    </div>
                    <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
                  </button>
                )}
                {drawerParsedRef?.kind === 'page' && drawerParsedRef.page && (
                  <button
                    type="button"
                    className="masjid-recent-pill"
                    onClick={() => goToPage(drawerParsedRef.page!)}
                  >
                    <span className="masjid-recent-ref">PG {drawerParsedRef.page}</span>
                    <div style={{ flex: 1, textAlign: 'left' }}>
                      <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                        Jump to Page {drawerParsedRef.page}
                      </strong>
                    </div>
                    <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
                  </button>
                )}
              </>
            )}

            <div className="masjid-drawer-list">
              {drawerTab === 'chapters' &&
                filteredSurahs.map((s) => {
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
                            <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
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
                      <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                        Juz {j.juz}
                      </strong>
                      <span className="cal-tiny-date">
                        {getSurahMeta(j.surah).nameEn} {j.surah}:{j.ayah} · Pg {j.startPage}
                      </span>
                    </div>
                    <span className="masjid-surah-ar-label" style={{ fontSize: 15 }}>
                      {j.openingAr.slice(0, 26)}…
                    </span>
                  </button>
                ))}

              {drawerTab === 'bookmarks' &&
                (progress.bookmarks.length === 0 ? (
                  <p className="cal-muted-text" style={{ textAlign: 'center', padding: 20 }}>
                    Tap the bookmark ribbon in the top header pill to save any page.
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
                        <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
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
          FULL-QURAN LIVE SEARCH SHEET (🔍)
         ============================================================ */}
      {showSearch && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Search the Holy Quran"
          onClick={() => setShowSearch(false)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet tr-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Search Quran · البحث</h3>
              <button type="button" className="tr-icon-btn" aria-label="Close search" onClick={() => setShowSearch(false)}>
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => void handleRunSearch(e)}>
              <input
                className="cal-input"
                dir="auto"
                placeholder="Surah, 67:18, 45 12, or Arabic text…"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                autoFocus
              />
              <button
                type="submit"
                className="masjid-primary-btn"
                style={{ padding: '0 16px', minHeight: 44, flexShrink: 0 }}
                disabled={searching}
              >
                {searching ? '…' : parsedSearchRef?.kind === 'verse' || parsedSearchRef?.kind === 'page' ? 'Go' : 'Search'}
              </button>
            </form>

            <div className="masjid-drawer-list" style={{ gap: 6 }}>
              {/* Instant Direct Verse Jump (e.g. 67:18, 45 12, Mulk 18, الملك ١٨) */}
              {parsedSearchRef?.kind === 'verse' && parsedSearchRef.surah && parsedSearchRef.ayah && (
                <button
                  type="button"
                  className="masjid-recent-pill"
                  onClick={() =>
                    void handleJumpVerseRef(parsedSearchRef.surah!.number, parsedSearchRef.ayah!)
                  }
                >
                  <span className="masjid-recent-ref">{parsedSearchRef.verseKey}</span>
                  <div style={{ flex: 1, textAlign: 'left' }}>
                    <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                      {parsedSearchRef.surah.nameEn} · Verse {parsedSearchRef.ayah}
                    </strong>
                    <span className="cal-tiny-date">
                      سورة {parsedSearchRef.surah.nameAr} · آية {toArabicDigits(parsedSearchRef.ayah)}
                    </span>
                  </div>
                  <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
                </button>
              )}

              {/* Helpful out-of-range ayah hint (e.g. 67:99 -> Al-Mulk has 30 verses) */}
              {parsedSearchRef?.kind === 'surah' && parsedSearchRef.surah && parsedSearchRef.invalidAyahHint && (
                <button
                  type="button"
                  className="masjid-recent-pill"
                  onClick={() => goToPage(parsedSearchRef.surah!.startPage)}
                >
                  <span className="masjid-recent-ref">{parsedSearchRef.surah.number}</span>
                  <div style={{ flex: 1, textAlign: 'left' }}>
                    <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                      {parsedSearchRef.surah.nameEn} ({parsedSearchRef.surah.nameAr})
                    </strong>
                    <span className="cal-tiny-date" style={{ color: '#fbbf24' }}>
                      {parsedSearchRef.invalidAyahHint} — tap to open Surah
                    </span>
                  </div>
                  <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
                </button>
              )}

              {/* Instant Page Jump (e.g. "p 562", "page 562", or pure number 1..604) */}
              {(parsedSearchRef?.kind === 'page' && parsedSearchRef.page) || directSearchPageNum !== null ? (
                (() => {
                  const targetPg = parsedSearchRef?.page ?? directSearchPageNum!;
                  return (
                    <button
                      type="button"
                      className="masjid-recent-pill"
                      onClick={() => goToPage(targetPg)}
                    >
                      <span className="masjid-recent-ref">PG {targetPg}</span>
                      <div style={{ flex: 1, textAlign: 'left' }}>
                        <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                          Go to Mushaf Page {targetPg}
                        </strong>
                        <span className="cal-tiny-date">صفحة {toArabicDigits(targetPg)}</span>
                      </div>
                      <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
                    </button>
                  );
                })()
              ) : null}

              {/* Instant Surah Name / Number Matches (English, Arabic, or Surah #) */}
              {matchedSearchSurahs.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="cal-tiny-date" style={{ padding: '4px 4px 2px', color: '#a3a3a3' }}>
                    Surahs ({matchedSearchSurahs.length})
                  </span>
                  {matchedSearchSurahs.map((s) => (
                    <button
                      key={s.number}
                      type="button"
                      className="cal-hairline-btn"
                      style={{ padding: '10px 4px' }}
                      onClick={() => goToPage(s.startPage)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left' }}>
                        <span className="masjid-sec-num">{s.number}</span>
                        <div>
                          <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                            {s.nameEn}
                          </strong>
                          <span className="cal-tiny-date">
                            {s.ayahs} Verses · {s.revelation} · Pg {s.startPage}
                          </span>
                        </div>
                      </div>
                      <span className="masjid-surah-ar-label">{s.nameAr}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Arabic Verse Text Matches */}
              {searchResults.length > 0 && (
                <div dir="rtl" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span className="cal-tiny-date" style={{ padding: '6px 4px 2px', color: '#a3a3a3' }}>
                    الآيات المطابقة ({toArabicDigits(searchResults.length)})
                  </span>
                  {searchResults.map((hit) => (
                    <button
                      key={hit.verseKey}
                      type="button"
                      className="cal-hairline-btn"
                      style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4, padding: '10px 4px', textAlign: 'right' }}
                      onClick={() => void handleJumpSearchHit(hit)}
                    >
                      <span className="masjid-emerald-badge">
                        سورة {hit.surahNameAr} · آية {toArabicDigits(hit.ayahNumber)} ({hit.verseKey})
                      </span>
                      <span className="tr-search-ayah">{hit.textAr}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Empty / Guidance State */}
              {!parsedSearchRef &&
                directSearchPageNum === null &&
                matchedSearchSurahs.length === 0 &&
                searchResults.length === 0 && (
                  <p className="cal-muted-text" style={{ textAlign: 'center', padding: 18, lineHeight: 1.55 }}>
                    {searching
                      ? 'Searching Quran…'
                      : 'Try a surah name (Al-Mulk, الكهف), verse numbers (67:18 or 45 12), page number (p 562), or any Arabic word.'}
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          SETTINGS, TAFSIR LIBRARY (IMG_3267), QARI & PROGRESS SHEET (⚙️)
         ============================================================ */}
      {showSettings && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Mushaf settings"
          onClick={() => setShowSettings(false)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet tr-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Mushaf Settings</h3>
              <button type="button" className="tr-icon-btn" aria-label="Close settings" onClick={() => setShowSettings(false)}>
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="masjid-drawer-list" style={{ gap: 12 }}>
              {/* Open Streak / Memorization / Stats Dashboard */}
              <button
                type="button"
                className="masjid-recent-pill"
                onClick={() => {
                  setShowSettings(false);
                  setShowDashboard(true);
                }}
              >
                <BarChart3 size={18} style={{ color: '#4ade80' }} aria-hidden="true" />
                <div style={{ flex: 1, textAlign: 'left' }}>
                  <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                    Streak, Memorization &amp; Statistics
                  </strong>
                  <span className="cal-tiny-date">
                    {streakInfo.current}d streak · {completionPct}% memorized
                  </span>
                </div>
                <ChevronRight size={17} style={{ color: '#4ade80' }} aria-hidden="true" />
              </button>

              {/* Full Offline Quran Storage Card (All 604 Pages + Mushaf Fonts) */}
              {(() => {
                const pagesCount = offlineDownloading && offlineProgress ? offlineProgress.pagesDone : offlineStatus.cachedPages;
                const activeFontsCount = tajweedEnabled
                  ? offlineDownloading && offlineProgress
                    ? offlineProgress.fontsDone
                    : offlineStatus.cachedTajweedFonts
                  : offlineDownloading && offlineProgress
                    ? offlineProgress.fontsDone
                    : offlineStatus.cachedPlainFonts;
                const pagesReady = pagesCount >= offlineStatus.totalPages;
                const fullyReady = pagesReady && activeFontsCount >= offlineStatus.totalPages;
                const pctPages = Math.min(100, Math.round((pagesCount / offlineStatus.totalPages) * 100));
                const pctFonts = Math.min(100, Math.round((activeFontsCount / offlineStatus.totalPages) * 100));
                const overallPct = Math.round((pctPages + pctFonts) / 2);

                return (
                  <div
                    className="cal-card"
                    style={{
                      background: '#161616',
                      border: fullyReady
                        ? '1px solid rgba(74, 222, 128, 0.35)'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      padding: 12,
                      gap: 10,
                    }}
                  >
                    <div className="cal-row-between" style={{ alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                        {fullyReady ? (
                          <Check size={17} style={{ color: '#4ade80', flexShrink: 0 }} aria-hidden="true" />
                        ) : (
                          <CloudOff size={17} style={{ color: '#a3a3a3', flexShrink: 0 }} aria-hidden="true" />
                        )}
                        <div>
                          <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                            Offline Quran (All 604 Pages)
                          </strong>
                          <span className="cal-tiny-date">
                            {offlineDownloading
                              ? offlineProgress?.phase === 'fonts'
                                ? `Saving Mushaf fonts… ${activeFontsCount}/604`
                                : `Downloading pages… ${pagesCount}/604`
                              : fullyReady
                                ? 'All 604 pages & Mushaf fonts saved offline'
                                : `${pagesCount}/604 pages · ${activeFontsCount}/604 fonts saved`}
                          </span>
                        </div>
                      </div>
                      {fullyReady && <span className="masjid-emerald-badge">Ready</span>}
                    </div>

                    {(offlineDownloading || pagesCount > 0) && !fullyReady && (
                      <div className="masjid-mem-bar" style={{ height: 5 }}>
                        <div className="masjid-mem-bar-fill" style={{ width: `${overallPct}%` }} />
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 8 }}>
                      {offlineDownloading ? (
                        <button
                          type="button"
                          className="cal-seg-btn"
                          style={{ flex: 1, minHeight: 44, justifyContent: 'center', gap: 6 }}
                          onClick={handlePauseOfflineDownload}
                        >
                          <Pause size={15} aria-hidden="true" />
                          <span>Pause Download</span>
                        </button>
                      ) : !fullyReady ? (
                        <button
                          type="button"
                          className="masjid-primary-btn"
                          style={{ flex: 1, minHeight: 44, justifyContent: 'center', gap: 6 }}
                          onClick={() => void handleStartOfflineDownload()}
                        >
                          <Download size={15} aria-hidden="true" />
                          <span>{pagesCount > 0 ? 'Resume Offline Download' : 'Download Full Quran Offline'}</span>
                        </button>
                      ) : null}

                      {(pagesCount > 0 || activeFontsCount > 0) && !offlineDownloading && (
                        <button
                          type="button"
                          className="cal-seg-btn"
                          style={{ minHeight: 44, padding: '0 12px' }}
                          aria-label="Clear offline Quran cache"
                          onClick={() => void handleClearOfflineCache()}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Tajweed Colors Toggle */}
              <div className="cal-row-between" style={{ padding: '4px 2px' }}>
                <div>
                  <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>Tajweed Colors</strong>
                  <span className="cal-tiny-date">Official Quran.com KFGQPC Tajweed markup</span>
                </div>
                <GlassSwitch
                  checked={tajweedEnabled}
                  onCheckedChange={(next) => setTajweedEnabled(next)}
                  aria-label="Tajweed Colors"
                />
              </div>

              {/* Font Size */}
              <div className="cal-stack" style={{ gap: 6 }}>
                <span className="cal-field-label">Mushaf Font Size</span>
                <div className="cal-seg-row">
                  {(
                    [
                      { id: 'sm', label: 'Compact' },
                      { id: 'md', label: 'Standard' },
                      { id: 'lg', label: 'Large' },
                    ] as const
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      className={`cal-seg-btn ${fontScale === sz.id ? 'active' : ''}`}
                      onClick={() => setFontScale(sz.id)}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Qari Reciter Selector */}
              <div className="cal-stack" style={{ gap: 6 }}>
                <span className="cal-field-label">Qari Reciter (Audio)</span>
                <div className="cal-stack" style={{ gap: 6 }} dir="rtl">
                  {QARI_RECITERS.map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      className={`cal-seg-btn ${reciterId === q.id ? 'active' : ''}`}
                      style={{ justifyContent: 'space-between', padding: '9px 12px', minHeight: 44 }}
                      onClick={() => selectReciter(q.id)}
                    >
                      <div style={{ textAlign: 'right' }}>
                        <span style={{ display: 'block' }}>{q.nameAr}</span>
                        {q.subtitleAr && (
                          <span className="cal-tiny-date" style={{ display: 'block', opacity: 0.78 }}>
                            {q.subtitleAr}
                          </span>
                        )}
                      </div>
                      {reciterId === q.id && <Check size={15} aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick-Play Recitations for Sheikh Muhammad Al-Luhaidan or Sheikh Muhammad Dibirov */}
              <div className="cal-stack" style={{ gap: 6 }}>
                <span className="cal-field-label">
                  {reciterId === 'Dibirov'
                    ? `محمد ديبيروف · Available Surahs (${DIBIROV_AVAILABLE_SURAHS.length})`
                    : 'محمد اللحيدان · Famous Recitations'}
                </span>
                <div className="masjid-chip-row" dir="rtl">
                  {(reciterId === 'Dibirov' ? DIBIROV_AVAILABLE_SURAHS : LUHAIDAN_FEATURED_SURAHS).map(
                    (surahNum) => {
                      const activeFeaturedReciter: 'AlLuhaidan' | 'Dibirov' =
                        reciterId === 'Dibirov' ? 'Dibirov' : 'AlLuhaidan';
                      const meta = getSurahMeta(surahNum);
                      const isPlayingThis =
                        reciterId === activeFeaturedReciter &&
                        playingSurahNumber === surahNum &&
                        !audioPaused;
                      const isHighlight = activeFeaturedReciter === 'AlLuhaidan' && surahNum === 76;
                      return (
                        <button
                          key={surahNum}
                          type="button"
                          className={`masjid-pill-tab ${isPlayingThis || isHighlight ? 'active' : ''}`}
                          style={{ minHeight: 38, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                          onClick={() => handlePlayFeaturedSurah(surahNum, activeFeaturedReciter)}
                        >
                          {isPlayingThis ? (
                            <Pause size={13} aria-hidden="true" />
                          ) : (
                            <Play size={13} aria-hidden="true" />
                          )}
                          <span>سورة {meta.nameAr}</span>
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Arabic Tafsir Books (IMG_3267) */}
              <div className="cal-stack" style={{ gap: 6 }}>
                <span className="cal-field-label">Arabic Tafsir Edition (التفسير)</span>
                <div className="cal-hairline-list" dir="rtl">
                  {ARABIC_TAFSIR_BOOKS.map((book) => {
                    const active = activeTafsirSlug === book.slug;
                    return (
                      <button
                        key={book.slug}
                        type="button"
                        className="cal-hairline-btn"
                        style={{ padding: '9px 2px' }}
                        onClick={() => setActiveTafsirSlug(book.slug)}
                      >
                        <div style={{ textAlign: 'right' }}>
                          <strong style={{ display: 'block', fontSize: 14.5, color: active ? '#4ade80' : '#fff' }}>
                            {book.titleAr}
                          </strong>
                          <span className="cal-tiny-date">{book.authorAr}</span>
                        </div>
                        {active && <Check size={16} style={{ color: '#4ade80' }} aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          ARABIC TAFSIR & QARI AUDIO SHEET (IMG_3267)
         ============================================================ */}
      {selectedAyah && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Ayah Tafsir and Audio"
          onClick={() => setSelectedAyah(null)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet tr-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <div>
                <strong style={{ fontSize: 16, color: '#fff' }}>
                  سُورَةُ {selectedAyah.surahNameAr} · آية {toArabicDigits(selectedAyah.numberInSurah)}
                </strong>
                <div className="cal-tiny-date">
                  {selectedAyah.surahNameEn} {selectedAyah.verseKey} · Page {selectedAyah.page}
                </div>
              </div>
              <button type="button" className="tr-icon-btn" aria-label="Close tafsir" onClick={() => setSelectedAyah(null)}>
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            {(() => {
              const ayahFont = pageFonts[selectedAyah.page];
              const useQpc = Boolean(ayahFont?.family) && selectedAyah.words.length > 0;
              return (
                <div
                  className="masjid-tafsir-ayah-box tr-uthmani tr-qpc-tafsir-ayah"
                  dir="rtl"
                  style={
                    useQpc && ayahFont
                      ? ({
                          fontFamily: `'${ayahFont.family}', 'KFGQPC Uthmanic HAFS', serif`,
                          fontPalette:
                            ayahFont.mode === 'tajweed' ? getQpcDarkPalette(selectedAyah.page) : 'normal',
                        } as React.CSSProperties)
                      : undefined
                  }
                >
                  {useQpc
                    ? selectedAyah.words.map((w) => w.codeV2).join(' ')
                    : selectedAyah.plainArabic}
                </div>
              );
            })()}

            {/* Play Qari Audio Bar */}
            <div className="cal-seg-row">
              {(() => {
                const activeRec = getReciterMeta(reciterId);
                const isActivePlaying =
                  activeRec.mode === 'surah'
                    ? playingSurahNumber === selectedAyah.surahNumber && !audioPaused
                    : playingVerseKey === selectedAyah.verseKey;
                return (
                  <button
                    type="button"
                    className="masjid-primary-btn"
                    style={{ flex: 1 }}
                    onClick={() => playAyahAudio(selectedAyah, true)}
                  >
                    {isActivePlaying ? (
                      <>
                        <Pause size={16} aria-hidden="true" />
                        <span>Pause · {activeRec.nameAr}</span>
                      </>
                    ) : (
                      <>
                        <Play size={16} aria-hidden="true" />
                        <span>
                          {activeRec.mode === 'surah'
                            ? `Play Surah · ${activeRec.nameAr}`
                            : `Play · ${activeRec.nameAr}`}
                        </span>
                      </>
                    )}
                  </button>
                );
              })()}
              <button
                type="button"
                className="cal-soft-btn"
                onClick={() => {
                  logAyahMistake(selectedAyah);
                  setSelectedAyah(null);
                }}
              >
                <AlertCircle size={15} aria-hidden="true" />
                <span>Mistake</span>
              </button>
            </div>

            {/* Quick Tafsir Switcher (تفسير الميسر / تفسير ابن كثير / تفسير السعدي / الطبري) */}
            <div className="masjid-chip-row" dir="rtl">
              {ARABIC_TAFSIR_BOOKS.slice(0, 5).map((book) => (
                <button
                  key={book.slug}
                  type="button"
                  className={`masjid-pill-tab ${activeTafsirSlug === book.slug ? 'active' : ''}`}
                  onClick={() => openTafsirForAyah(selectedAyah, book.slug)}
                >
                  {book.titleAr}
                </button>
              ))}
            </div>

            <div className="masjid-tafsir-body" dir="rtl">
              {tafsirLoading ? 'جاري تحميل التفسير…' : tafsirText}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          MISTAKES SHEET (IMG_3271)
         ============================================================ */}
      {showMistakes && (
        <div
          className="cal-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Recitation mistakes"
          onClick={() => setShowMistakes(false)}
        >
          <div className="cal-modal-sheet masjid-drawer-sheet tr-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="cal-sheet-grabber" aria-hidden="true" />
            <div className="cal-row-between">
              <h3 className="cal-card-title">Mistakes ({progress.mistakes.length})</h3>
              <button type="button" className="tr-icon-btn" aria-label="Close mistakes" onClick={() => setShowMistakes(false)}>
                <X size={17} aria-hidden="true" />
              </button>
            </div>

            {activeAyahForTools && (
              <button
                type="button"
                className="cal-soft-btn"
                onClick={() => logAyahMistake(activeAyahForTools)}
              >
                <AlertCircle size={15} style={{ color: '#ff6b70' }} aria-hidden="true" />
                <span>
                  + Log Mistake on {activeAyahForTools.surahNameEn} {activeAyahForTools.verseKey}
                </span>
              </button>
            )}

            <div className="masjid-drawer-list">
              {progress.mistakes.length === 0 ? (
                <p className="cal-muted-text" style={{ textAlign: 'center', padding: 18 }}>
                  No mistakes logged yet. Tap the button above or tap any verse on the Mushaf to mark a mistake.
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
                      <strong style={{ display: 'block', fontSize: 14.5, color: '#fff' }}>
                        {m.note}
                      </strong>
                      <span className="cal-tiny-date">
                        Page {m.page} · {m.createdAt}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="cal-icon-quiet"
                      aria-label="Play ayah audio"
                      onClick={() => {
                        const url = getAyahAudioUrl(m.surah, m.ayah, reciterId);
                        stopAudioPlayback();
                        const a = new Audio(url);
                        audioRef.current = a;
                        void a.play().catch(() => {});
                      }}
                    >
                      <Volume2 size={14} aria-hidden="true" />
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
