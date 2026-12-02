import React, { useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, Check, ChevronDown, ChevronLeft, ChevronUp, Copy, Search } from 'lucide-react';
import {
  HADITH_COLLECTIONS,
  fetchHadithSectionArabic,
  fetchHadithSections,
  normalizeArabicForMatch,
  splitHadithIsnadAndMatn,
  toArabicDigits,
  type ArabicHadithItem,
  type HadithCollectionMeta,
  type HadithSectionMeta,
} from '../../services/masjidApi';
import type { HadithFavorite } from '../../types/phoenix';

interface HadithLibraryViewProps {
  favorites: HadithFavorite[];
  onToggleFavorite: (fav: HadithFavorite) => void;
  onBack: () => void;
}

interface HadithCardProps {
  hadithNumber: number;
  arabicNumber: number;
  bookTitleAr: string;
  textAr: string;
  gradeAr?: string;
  gradeTone?: 'sahih' | 'hasan' | 'daif';
  isFav: boolean;
  globalShowIsnad: boolean;
  onToggleFav: () => void;
}

const HadithCard: React.FC<HadithCardProps> = ({
  arabicNumber,
  bookTitleAr,
  textAr,
  gradeAr,
  gradeTone,
  isFav,
  globalShowIsnad,
  onToggleFav,
}) => {
  const [localOverride, setLocalOverride] = useState<boolean | null>(null);
  const [copied, setCopied] = useState(false);

  const { isnad, matn } = useMemo(() => splitHadithIsnadAndMatn(textAr), [textAr]);
  const showIsnad = localOverride !== null ? localOverride : globalShowIsnad;

  const handleCopy = () => {
    const payload = `${textAr}\n— ${bookTitleAr} (${toArabicDigits(arabicNumber)})`;
    void navigator.clipboard?.writeText(payload).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  return (
    <article className="hd-card">
      <div className="hd-card-top">
        <div className="hd-card-badges">
          <span className="hd-num-badge">حديث {toArabicDigits(arabicNumber)}</span>
          {gradeAr && (
            <span className={`hd-grade-badge tone-${gradeTone ?? 'sahih'}`}>{gradeAr}</span>
          )}
        </div>

        <div className="hd-card-actions">
          <button
            type="button"
            className="hd-action-btn"
            aria-label="نسخ الحديث"
            onClick={handleCopy}
          >
            {copied ? (
              <Check size={15} style={{ color: '#4ade80' }} aria-hidden="true" />
            ) : (
              <Copy size={15} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="hd-action-btn"
            aria-label={isFav ? 'إزالة من المفضلة' : 'حفظ في المفضلة'}
            style={{ color: isFav ? '#4ade80' : undefined }}
            onClick={onToggleFav}
          >
            <Bookmark size={15} fill={isFav ? '#4ade80' : 'none'} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Expanded verbatim Isnad appears naturally before the Matn when toggled open */}
      {isnad && showIsnad && (
        <div className="hd-isnad-box">
          <span className="hd-isnad-label">السند</span>
          <p className="hd-isnad-text">{isnad}</p>
        </div>
      )}

      {/* Main Hadith Text (المتن) — front and center with zero fluff */}
      <p className="hd-matn-text">{matn}</p>

      {/* Collapsible Chain of Narrators (السند) toggle pill */}
      {isnad && (
        <button
          type="button"
          className={`hd-isnad-toggle ${showIsnad ? 'open' : ''}`}
          aria-expanded={showIsnad}
          onClick={() => setLocalOverride((prev) => (prev !== null ? !prev : !globalShowIsnad))}
        >
          <span>{showIsnad ? 'إخفاء السند' : 'عرض السند (سلسلة الرواة)'}</span>
          {showIsnad ? (
            <ChevronUp size={14} aria-hidden="true" />
          ) : (
            <ChevronDown size={14} aria-hidden="true" />
          )}
        </button>
      )}
    </article>
  );
};

export const HadithLibraryView: React.FC<HadithLibraryViewProps> = ({
  favorites,
  onToggleFavorite,
  onBack,
}) => {
  const [selectedBook, setSelectedBook] = useState<HadithCollectionMeta | null>(null);
  const [bookTab, setBookTab] = useState<'list' | 'favorites'>('list');
  const [sections, setSections] = useState<HadithSectionMeta[]>([]);
  const [sectionsLoading, setSectionsLoading] = useState(false);
  const [sectionsError, setSectionsError] = useState<string | null>(null);

  const [selectedSection, setSelectedSection] = useState<HadithSectionMeta | null>(null);
  const [hadiths, setHadiths] = useState<ArabicHadithItem[]>([]);
  const [hadithsLoading, setHadithsLoading] = useState(false);
  const [hadithsError, setHadithsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(80);
  const [showAllIsnads, setShowAllIsnads] = useState(false);

  const openBook = (col: HadithCollectionMeta) => {
    setSelectedBook(col);
    setSelectedSection(null);
    setBookTab('list');
    setVisibleCount(80);
    setSections([]);
    setSectionsLoading(true);
    setSectionsError(null);
    void fetchHadithSections(col.slug)
      .then((list) => setSections(list))
      .catch((err) =>
        setSectionsError(err instanceof Error ? err.message : 'تعذّر تحميل فهرس الكتب.')
      )
      .finally(() => setSectionsLoading(false));
  };

  const openSection = (book: HadithCollectionMeta, sec: HadithSectionMeta) => {
    setSelectedSection(sec);
    setSearchQuery('');
    setVisibleCount(80);
    setShowAllIsnads(false);
    setHadiths([]);
    setHadithsLoading(true);
    setHadithsError(null);
    void fetchHadithSectionArabic(book.editionAr, sec.number)
      .then((items) => setHadiths(items))
      .catch((err) =>
        setHadithsError(err instanceof Error ? err.message : 'تعذّر تحميل الأحاديث.')
      )
      .finally(() => setHadithsLoading(false));
  };

  const filteredHadiths = useMemo(() => {
    const rawQ = searchQuery.trim();
    if (!rawQ) return hadiths;
    const normQ = normalizeArabicForMatch(rawQ);
    return hadiths.filter((h) => {
      if (String(h.arabicNumber).includes(rawQ) || toArabicDigits(h.arabicNumber).includes(rawQ)) {
        return true;
      }
      if (normQ.length > 0 && normalizeArabicForMatch(h.text).includes(normQ)) {
        return true;
      }
      return h.text.includes(rawQ);
    });
  }, [hadiths, searchQuery]);

  const bookFavorites = useMemo(
    () => (selectedBook ? favorites.filter((f) => f.bookSlug === selectedBook.slug) : favorites),
    [favorites, selectedBook]
  );

  const isFav = (bookSlug: string, hadithNumber: number) =>
    favorites.some((f) => f.bookSlug === bookSlug && f.hadithNumber === hadithNumber);

  // Level 3: Clean OLED Arabic Hadith Reader with Collapsible Isnad
  if (selectedBook && selectedSection) {
    return (
      <div className="cal-screen tr-shell">
        <header className="tr-topbar">
          <button
            type="button"
            className="tr-icon-btn"
            aria-label="العودة للأبواب"
            onClick={() => {
              setSelectedSection(null);
              setSearchQuery('');
              setVisibleCount(80);
            }}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>

          <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
            <h2 className="cal-topbar-title" style={{ fontSize: 15.5, color: '#f5f5f5' }}>
              {selectedSection.titleAr}
            </h2>
            <span className="tr-header-meta">{selectedBook.titleAr}</span>
          </div>

          <button
            type="button"
            className={`hd-isnad-master-btn ${showAllIsnads ? 'active' : ''}`}
            aria-pressed={showAllIsnads}
            onClick={() => setShowAllIsnads((v) => !v)}
          >
            {showAllIsnads ? 'إخفاء السند' : 'السند'}
          </button>
        </header>

        <div className="cal-scroll-body hd-scroll" dir="rtl">
          <div className="cal-search-wrap">
            <Search
              size={16}
              aria-hidden="true"
              className="cal-search-icon"
              style={{ left: 'auto', right: 13 }}
            />
            <input
              className="cal-input hd-search-input"
              placeholder="ابحث داخل الباب (بدون تشكيل)…"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setVisibleCount(80);
              }}
            />
          </div>

          {hadithsLoading ? (
            <div className="tr-loading-box">
              <span>جاري تحميل الأحاديث الموثّقة…</span>
            </div>
          ) : hadithsError ? (
            <div className="tr-loading-box">
              <span style={{ color: '#ff6b70' }}>{hadithsError}</span>
              <button
                type="button"
                className="masjid-primary-btn"
                onClick={() => openSection(selectedBook, selectedSection)}
              >
                إعادة المحاولة
              </button>
            </div>
          ) : filteredHadiths.length === 0 ? (
            <div className="tr-loading-box">
              <span>لا توجد أحاديث مطابقة للبحث في هذا الباب.</span>
            </div>
          ) : (
            <div className="cal-stack" style={{ gap: 10 }}>
              {filteredHadiths.slice(0, visibleCount).map((h) => (
                <HadithCard
                  key={`${h.hadithNumber}-${h.arabicNumber}-${showAllIsnads ? 'open' : 'closed'}`}
                  hadithNumber={h.hadithNumber}
                  arabicNumber={h.arabicNumber}
                  bookTitleAr={selectedBook.titleAr}
                  textAr={h.text}
                  gradeAr={h.gradeAr}
                  gradeTone={h.gradeTone}
                  isFav={isFav(selectedBook.slug, h.hadithNumber)}
                  globalShowIsnad={showAllIsnads}
                  onToggleFav={() =>
                    onToggleFavorite({
                      id: `${selectedBook.slug}-${h.hadithNumber}`,
                      bookSlug: selectedBook.slug,
                      bookTitleAr: selectedBook.titleAr,
                      hadithNumber: h.hadithNumber,
                      textAr: h.text,
                    })
                  }
                />
              ))}
              {filteredHadiths.length > visibleCount && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((prev) => prev + 80)}
                  style={{
                    minHeight: 44,
                    width: '100%',
                    padding: '10px 16px',
                    borderRadius: 12,
                    background: '#151a27',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#f5f5f5',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  عرض المزيد ({toArabicDigits(filteredHadiths.length - visibleCount)} حديث متبقٍ)
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Level 2: Chapters / Books List + Favorites (Clean OLED RTL)
  if (selectedBook) {
    return (
      <div className="cal-screen tr-shell">
        <header className="tr-topbar">
          <button
            type="button"
            className="tr-icon-btn"
            aria-label="العودة لكتب الحديث"
            onClick={() => {
              setSelectedBook(null);
              setSections([]);
              setBookTab('list');
            }}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <h2 className="cal-topbar-title" style={{ flex: 1, textAlign: 'center', color: '#f5f5f5' }}>
            {selectedBook.titleAr}
          </h2>
          <span style={{ width: 34 }} aria-hidden="true" />
        </header>

        <div className="cal-underline-tabs" role="tablist" aria-label="أقسام الكتاب" style={{ background: '#111' }}>
          <button
            type="button"
            role="tab"
            aria-selected={bookTab === 'list'}
            className={`cal-underline-tab masjid-tab ${bookTab === 'list' ? 'active' : ''}`}
            onClick={() => setBookTab('list')}
          >
            الأبواب
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={bookTab === 'favorites'}
            className={`cal-underline-tab masjid-tab ${bookTab === 'favorites' ? 'active' : ''}`}
            onClick={() => setBookTab('favorites')}
          >
            المفضلة ({toArabicDigits(bookFavorites.length)})
          </button>
        </div>

        <div className="cal-scroll-body hd-scroll" dir="rtl">
          {bookTab === 'list' ? (
            sectionsLoading ? (
              <div className="tr-loading-box">
                <span>جاري تحميل الأبواب…</span>
              </div>
            ) : sectionsError ? (
              <div className="tr-loading-box">
                <span style={{ color: '#ff6b70' }}>{sectionsError}</span>
              </div>
            ) : (
              <div className="hd-list-card">
                <div className="cal-hairline-list">
                  {sections.map((sec) => (
                    <button
                      key={sec.number}
                      type="button"
                      className="cal-hairline-btn"
                      onClick={() => openSection(selectedBook, sec)}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, textAlign: 'right' }}>
                        <span className="masjid-sec-num">{toArabicDigits(sec.number)}</span>
                        <strong style={{ fontSize: 15, color: '#f4f4f4', fontWeight: 600 }}>
                          {sec.titleAr}
                        </strong>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="cal-tiny-date">
                          {toArabicDigits(sec.firstHadith)}–{toArabicDigits(sec.lastHadith)}
                        </span>
                        <ChevronLeft size={16} style={{ color: '#737373' }} aria-hidden="true" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : bookFavorites.length === 0 ? (
            <div className="tr-loading-box">
              <span>لا توجد أحاديث محفوظة في المفضلة لهذا الكتاب بعد.</span>
            </div>
          ) : (
            <div className="cal-stack" style={{ gap: 10 }}>
              {bookFavorites.map((fav) => (
                <HadithCard
                  key={fav.id}
                  hadithNumber={fav.hadithNumber}
                  arabicNumber={fav.hadithNumber}
                  bookTitleAr={fav.bookTitleAr}
                  textAr={fav.textAr}
                  isFav
                  globalShowIsnad={false}
                  onToggleFav={() => onToggleFavorite(fav)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Level 1: Kutub al-Sittah Collection Shelf (Clean OLED Arabic RTL)
  return (
    <div className="cal-screen tr-shell">
      <header className="tr-topbar">
        <button type="button" className="tr-icon-btn" aria-label="Back to Masjid" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="cal-topbar-title" style={{ flex: 1, textAlign: 'center', color: '#f5f5f5' }}>
          كتب الحديث الشريف
        </h2>
        <span style={{ width: 34 }} aria-hidden="true" />
      </header>

      <div className="cal-scroll-body hd-scroll" dir="rtl">
        <div className="cal-stack" style={{ gap: 10 }}>
          {HADITH_COLLECTIONS.map((col) => (
            <button
              key={col.slug}
              type="button"
              className="masjid-book-card hd-book-card"
              onClick={() => openBook(col)}
            >
              <div
                className="masjid-book-cover"
                style={{
                  borderColor: `${col.accent}55`,
                  background: `linear-gradient(150deg, ${col.accent}2e 0%, #0d0d0d 100%)`,
                }}
              >
                <span className="masjid-book-cover-title">{col.titleAr}</span>
              </div>
              <div className="masjid-book-meta">
                <strong style={{ fontSize: 16.5, color: '#f5f5f5', display: 'block', marginBottom: 4 }}>
                  {col.titleAr}
                </strong>
                <p className="cal-card-sub" style={{ fontSize: 12.8, lineHeight: 1.55, color: '#a3a3a3' }}>
                  {col.subtitleAr}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
