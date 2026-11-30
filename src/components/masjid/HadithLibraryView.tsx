import React, { useMemo, useState } from 'react';
import { ArrowLeft, Bookmark, ChevronLeft, Search } from 'lucide-react';
import {
  HADITH_COLLECTIONS,
  fetchHadithSectionArabic,
  fetchHadithSections,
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

  const openBook = (col: HadithCollectionMeta) => {
    setSelectedBook(col);
    setSelectedSection(null);
    setBookTab('list');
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
    const q = searchQuery.trim();
    if (!q) return hadiths;
    return hadiths.filter(
      (h) => h.text.includes(q) || String(h.arabicNumber).includes(q) || toArabicDigits(h.arabicNumber).includes(q)
    );
  }, [hadiths, searchQuery]);

  const bookFavorites = useMemo(
    () => (selectedBook ? favorites.filter((f) => f.bookSlug === selectedBook.slug) : favorites),
    [favorites, selectedBook]
  );

  const isFav = (bookSlug: string, hadithNumber: number) =>
    favorites.some((f) => f.bookSlug === bookSlug && f.hadithNumber === hadithNumber);

  // Level 3: Arabic Hadith Reader inside a specific Book/Section
  if (selectedBook && selectedSection) {
    return (
      <div className="cal-screen masjid-screen">
        <header className="cal-topbar">
          <button
            type="button"
            className="cal-circle-btn"
            aria-label="العودة للأبواب"
            onClick={() => {
              setSelectedSection(null);
              setSearchQuery('');
            }}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <div style={{ textAlign: 'center', minWidth: 0 }}>
            <h2 className="cal-topbar-title" style={{ fontSize: 16 }}>
              {selectedSection.titleAr}
            </h2>
            <span className="cal-tiny-date">{selectedBook.titleAr}</span>
          </div>
          <span style={{ width: 38 }} aria-hidden="true" />
        </header>

        <div className="cal-scroll-body" dir="rtl">
          <div className="cal-search-wrap">
            <Search size={16} aria-hidden="true" className="cal-search-icon" style={{ left: 'auto', right: 13 }} />
            <input
              className="cal-input"
              style={{ paddingRight: 38, textAlign: 'right' }}
              placeholder="ابحث داخل الباب…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {hadithsLoading ? (
            <div className="cal-card" style={{ textAlign: 'center', padding: 24 }}>
              <span className="cal-muted-text">جاري تحميل الأحاديث…</span>
            </div>
          ) : hadithsError ? (
            <div className="cal-card" style={{ textAlign: 'center', padding: 20 }}>
              <span className="cal-card-sub" style={{ color: '#ff6b70' }}>{hadithsError}</span>
            </div>
          ) : (
            <div className="cal-stack" style={{ gap: 10 }}>
              {filteredHadiths.slice(0, 80).map((h) => {
                const fav = isFav(selectedBook.slug, h.hadithNumber);
                return (
                  <article key={`${h.hadithNumber}-${h.arabicNumber}`} className="masjid-hadith-card">
                    <div className="cal-row-between">
                      <span className="masjid-emerald-badge">
                        حديث {toArabicDigits(h.arabicNumber)}
                      </span>
                      <button
                        type="button"
                        className="cal-icon-quiet"
                        aria-label={fav ? 'إزالة من المفضلة' : 'حفظ في المفضلة'}
                        style={{ color: fav ? '#38bdf8' : 'var(--cal-muted)' }}
                        onClick={() =>
                          onToggleFavorite({
                            id: `${selectedBook.slug}-${h.hadithNumber}`,
                            bookSlug: selectedBook.slug,
                            bookTitleAr: selectedBook.titleAr,
                            hadithNumber: h.hadithNumber,
                            textAr: h.text,
                          })
                        }
                      >
                        <Bookmark size={16} fill={fav ? '#38bdf8' : 'none'} aria-hidden="true" />
                      </button>
                    </div>
                    <p className="masjid-hadith-arabic">{h.text}</p>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Level 2: Chapters / Books List + Favorites (IMG_3273 in Arabic RTL)
  if (selectedBook) {
    return (
      <div className="cal-screen masjid-screen">
        <header className="cal-topbar">
          <button
            type="button"
            className="cal-circle-btn"
            aria-label="العودة لكتب الحديث"
            onClick={() => {
              setSelectedBook(null);
              setSections([]);
              setBookTab('list');
            }}
          >
            <ArrowLeft size={18} aria-hidden="true" />
          </button>
          <h2 className="cal-topbar-title">{selectedBook.titleAr}</h2>
          <span style={{ width: 38 }} aria-hidden="true" />
        </header>

        <div className="cal-underline-tabs" role="tablist" aria-label="أقسام الكتاب">
          <button
            type="button"
            role="tab"
            aria-selected={bookTab === 'list'}
            className={`cal-underline-tab masjid-tab ${bookTab === 'list' ? 'active' : ''}`}
            onClick={() => setBookTab('list')}
          >
            القائمة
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

        <div className="cal-scroll-body" dir="rtl">
          {bookTab === 'list' ? (
            sectionsLoading ? (
              <div className="cal-card" style={{ textAlign: 'center', padding: 24 }}>
                <span className="cal-muted-text">جاري تحميل الأبواب…</span>
              </div>
            ) : sectionsError ? (
              <div className="cal-card" style={{ textAlign: 'center', padding: 20 }}>
                <span className="cal-card-sub" style={{ color: '#ff6b70' }}>{sectionsError}</span>
              </div>
            ) : (
              <div className="cal-card" style={{ padding: '4px 14px' }}>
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
                        <strong style={{ fontSize: 15, color: 'var(--cal-ink)', fontWeight: 600 }}>
                          {sec.titleAr}
                        </strong>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className="cal-tiny-date">
                          {toArabicDigits(sec.firstHadith)}–{toArabicDigits(sec.lastHadith)}
                        </span>
                        <ChevronLeft size={16} style={{ color: 'var(--cal-muted)' }} aria-hidden="true" />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )
          ) : bookFavorites.length === 0 ? (
            <div className="cal-card" style={{ textAlign: 'center', padding: 24 }}>
              <span className="cal-muted-text">لا توجد أحاديث محفوظة في المفضلة لهذا الكتاب بعد.</span>
            </div>
          ) : (
            <div className="cal-stack" style={{ gap: 10 }}>
              {bookFavorites.map((fav) => (
                <article key={fav.id} className="masjid-hadith-card">
                  <div className="cal-row-between">
                    <span className="masjid-emerald-badge">حديث {toArabicDigits(fav.hadithNumber)}</span>
                    <button
                      type="button"
                      className="cal-icon-quiet"
                      aria-label="إزالة من المفضلة"
                      style={{ color: '#38bdf8' }}
                      onClick={() => onToggleFavorite(fav)}
                    >
                      <Bookmark size={16} fill="#38bdf8" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="masjid-hadith-arabic">{fav.textAr}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Level 1: Hadith Collections (IMG_3272 — Arabic Only Kutub al-Sittah)
  return (
    <div className="cal-screen masjid-screen">
      <header className="cal-topbar">
        <button type="button" className="cal-circle-btn" aria-label="Back to Masjid" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="cal-topbar-title">كتب الحديث الشريف</h2>
        <span style={{ width: 38 }} aria-hidden="true" />
      </header>

      <div className="cal-scroll-body" dir="rtl">
        <div className="cal-stack" style={{ gap: 10 }}>
          {HADITH_COLLECTIONS.map((col) => (
            <button
              key={col.slug}
              type="button"
              className="masjid-book-card"
              onClick={() => openBook(col)}
            >
              <div
                className="masjid-book-cover"
                style={{
                  borderColor: `${col.accent}55`,
                  background: `linear-gradient(150deg, ${col.accent}33 0%, #0b1318 100%)`,
                }}
              >
                <span className="masjid-book-cover-title">{col.titleAr}</span>
              </div>
              <div className="masjid-book-meta">
                <strong style={{ fontSize: 16.5, color: 'var(--cal-ink)', display: 'block', marginBottom: 4 }}>
                  {col.titleAr}
                </strong>
                <p className="cal-card-sub" style={{ fontSize: 12.8, lineHeight: 1.55 }}>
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
