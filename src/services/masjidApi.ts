import {
  QURAN_FONT_CACHE_NAME,
  QURAN_TOTAL_PAGES,
  UTHMANI_FALLBACK_FONT_URL,
  clearOfflineQuranStorage,
  getOfflineCachedFontPages,
  getOfflineCachedPageNumbers,
  getOfflineMushafPage,
  getOfflineQuranStatus,
  getOfflineVersePage,
  saveOfflineMushafPage,
  searchOfflineQuranPages,
  type OfflineQuranStatus,
} from './quranOfflineDb.ts';

export { clearOfflineQuranStorage, getOfflineQuranStatus, type OfflineQuranStatus };

export interface SurahMeta {
  number: number;
  nameAr: string;
  nameEn: string;
  ayahs: number;
  revelation: 'Meccan' | 'Medinan';
  startPage: number;
  juz: number;
}

export interface JuzMeta {
  juz: number;
  startPage: number;
  surah: number;
  ayah: number;
  openingAr: string;
}

export type TajweedRule =
  | 'ghunnah'
  | 'qalqalah'
  | 'madd-normal'
  | 'madd-permissible'
  | 'madd-obligatory'
  | 'madd-necessary'
  | 'ikhfa'
  | 'silent';

export interface TajweedSegment {
  text: string;
  rule?: TajweedRule;
}

export interface MushafWord {
  position: number;
  textUthmani: string;
  codeV2: string;
  lineNumber: number;
  isEnd: boolean;
}

export interface MushafAyah {
  number: number; // global 1..6236
  verseKey: string; // e.g. "2:255"
  numberInSurah: number;
  surahNumber: number;
  surahNameAr: string;
  surahNameEn: string;
  juz: number;
  hizb: number;
  page: number;
  plainArabic: string;
  segments: TajweedSegment[];
  words: MushafWord[];
}

export interface MushafPageData {
  page: number;
  juz: number;
  hizb: number;
  primarySurahNumber: number;
  primarySurahNameEn: string;
  primarySurahNameAr: string;
  ayahs: MushafAyah[];
}

export interface QuranSearchHit {
  verseKey: string;
  surahNumber: number;
  ayahNumber: number;
  surahNameAr: string;
  surahNameEn: string;
  page: number;
  textAr: string;
}

export interface TafsirBookMeta {
  slug: string;
  titleAr: string;
  authorAr: string;
}

export interface QariReciterMeta {
  id: 'AlLuhaidan' | 'Dibirov' | 'Alafasy' | 'Minshawi' | 'AbdulBaset';
  nameAr: string;
  mode: 'surah' | 'ayah';
  pathPrefix: string;
  subtitleAr?: string;
  availableSurahs?: number[];
  surahUrlOverrides?: Record<number, string>;
}

export interface HadithCollectionMeta {
  slug: 'bukhari' | 'muslim' | 'abudawud' | 'tirmidhi' | 'nasai' | 'ibnmajah';
  editionAr: string;
  titleAr: string;
  subtitleAr: string;
  accent: string;
}

export interface HadithSectionMeta {
  number: number;
  titleAr: string;
  firstHadith: number;
  lastHadith: number;
}

export interface ArabicHadithItem {
  hadithNumber: number;
  arabicNumber: number;
  text: string;
  gradeAr?: string;
  gradeTone?: 'sahih' | 'hasan' | 'daif';
}

export interface AzkarItem {
  id: string;
  textAr: string;
  targetCount: number;
  noteAr?: string;
}

export interface AzkarCategory {
  id: string;
  titleAr: string;
  subtitleAr: string;
  items: AzkarItem[];
}

/** Complete 114-Surah catalog with exact standard Madani Mushaf start pages (1..604). */
const RAW_SURAHS: Array<[number, string, string, number, 'Meccan' | 'Medinan', number, number]> = [
  [1, 'الفاتحة', 'Al-Fatihah', 7, 'Meccan', 1, 1],
  [2, 'البقرة', 'Al-Baqarah', 286, 'Medinan', 2, 1],
  [3, 'آل عمران', "Ali 'Imran", 200, 'Medinan', 50, 3],
  [4, 'النساء', 'An-Nisa', 176, 'Medinan', 77, 4],
  [5, 'المائدة', "Al-Ma'idah", 120, 'Medinan', 106, 6],
  [6, 'الأنعام', "Al-An'am", 165, 'Meccan', 128, 7],
  [7, 'الأعراف', "Al-A'raf", 206, 'Meccan', 151, 8],
  [8, 'الأنفال', 'Al-Anfal', 75, 'Medinan', 177, 9],
  [9, 'التوبة', 'At-Tawbah', 129, 'Medinan', 187, 10],
  [10, 'يونس', 'Yunus', 109, 'Meccan', 208, 11],
  [11, 'هود', 'Hud', 123, 'Meccan', 221, 11],
  [12, 'يوسف', 'Yusuf', 111, 'Meccan', 235, 12],
  [13, 'الرعد', "Ar-Ra'd", 43, 'Medinan', 249, 13],
  [14, 'إبراهيم', 'Ibrahim', 52, 'Meccan', 255, 13],
  [15, 'الحجر', 'Al-Hijr', 99, 'Meccan', 262, 14],
  [16, 'النحل', 'An-Nahl', 128, 'Meccan', 267, 14],
  [17, 'الإسراء', 'Al-Isra', 111, 'Meccan', 282, 15],
  [18, 'الكهف', 'Al-Kahf', 110, 'Meccan', 293, 15],
  [19, 'مريم', 'Maryam', 98, 'Meccan', 305, 16],
  [20, 'طه', 'Taha', 135, 'Meccan', 312, 16],
  [21, 'الأنبياء', 'Al-Anbiya', 112, 'Meccan', 322, 17],
  [22, 'الحج', 'Al-Hajj', 78, 'Medinan', 332, 17],
  [23, 'المؤمنون', "Al-Mu'minun", 118, 'Meccan', 342, 18],
  [24, 'النور', 'An-Nur', 64, 'Medinan', 350, 18],
  [25, 'الفرقان', 'Al-Furqan', 77, 'Meccan', 359, 18],
  [26, 'الشعراء', "Ash-Shu'ara", 227, 'Meccan', 367, 19],
  [27, 'النمل', 'An-Naml', 93, 'Meccan', 377, 19],
  [28, 'القصص', 'Al-Qasas', 88, 'Meccan', 385, 20],
  [29, 'العنكبوت', 'Al-Ankabut', 69, 'Meccan', 396, 20],
  [30, 'الروم', 'Ar-Rum', 60, 'Meccan', 404, 21],
  [31, 'لقمان', 'Luqman', 34, 'Meccan', 411, 21],
  [32, 'السجدة', 'As-Sajdah', 30, 'Meccan', 415, 21],
  [33, 'الأحزاب', 'Al-Ahzab', 73, 'Medinan', 418, 21],
  [34, 'سبأ', 'Saba', 54, 'Meccan', 428, 22],
  [35, 'فاطر', 'Fatir', 45, 'Meccan', 434, 22],
  [36, 'يس', 'Ya-Sin', 83, 'Meccan', 440, 22],
  [37, 'الصافات', 'As-Saffat', 182, 'Meccan', 446, 23],
  [38, 'ص', 'Sad', 88, 'Meccan', 453, 23],
  [39, 'الزمر', 'Az-Zumar', 75, 'Meccan', 458, 23],
  [40, 'غافر', 'Ghafir', 85, 'Meccan', 467, 24],
  [41, 'فصلت', 'Fussilat', 54, 'Meccan', 477, 24],
  [42, 'الشورى', 'Ash-Shura', 53, 'Meccan', 483, 25],
  [43, 'الزخرف', 'Az-Zukhruf', 89, 'Meccan', 489, 25],
  [44, 'الدخان', 'Ad-Dukhan', 59, 'Meccan', 496, 25],
  [45, 'الجاثية', 'Al-Jathiyah', 37, 'Meccan', 499, 25],
  [46, 'الأحقاف', 'Al-Ahqaf', 35, 'Meccan', 502, 26],
  [47, 'محمد', 'Muhammad', 38, 'Medinan', 507, 26],
  [48, 'الفتح', 'Al-Fath', 29, 'Medinan', 511, 26],
  [49, 'الحجرات', 'Al-Hujurat', 18, 'Medinan', 515, 26],
  [50, 'ق', 'Qaf', 45, 'Meccan', 518, 26],
  [51, 'الذاريات', 'Adh-Dhariyat', 60, 'Meccan', 520, 26],
  [52, 'الطور', 'At-Tur', 49, 'Meccan', 523, 27],
  [53, 'النجم', 'An-Najm', 62, 'Meccan', 526, 27],
  [54, 'القمر', 'Al-Qamar', 55, 'Meccan', 528, 27],
  [55, 'الرحمن', 'Ar-Rahman', 78, 'Medinan', 531, 27],
  [56, 'الواقعة', "Al-Waqi'ah", 96, 'Meccan', 534, 27],
  [57, 'الحديد', 'Al-Hadid', 29, 'Medinan', 537, 27],
  [58, 'المجادلة', 'Al-Mujadila', 22, 'Medinan', 542, 28],
  [59, 'الحشر', 'Al-Hashr', 24, 'Medinan', 545, 28],
  [60, 'الممتحنة', 'Al-Mumtahanah', 13, 'Medinan', 549, 28],
  [61, 'الصف', 'As-Saf', 14, 'Medinan', 551, 28],
  [62, 'الجمعة', "Al-Jumu'ah", 11, 'Medinan', 553, 28],
  [63, 'المنافقون', 'Al-Munafiqun', 11, 'Medinan', 554, 28],
  [64, 'التغابن', 'At-Taghabun', 18, 'Medinan', 556, 28],
  [65, 'الطلاق', 'At-Talaq', 12, 'Medinan', 558, 28],
  [66, 'التحريم', 'At-Tahrim', 12, 'Medinan', 560, 28],
  [67, 'الملك', 'Al-Mulk', 30, 'Meccan', 562, 29],
  [68, 'القلم', 'Al-Qalam', 52, 'Meccan', 564, 29],
  [69, 'الحاقة', 'Al-Haqqah', 52, 'Meccan', 566, 29],
  [70, 'المعارج', "Al-Ma'arij", 44, 'Meccan', 568, 29],
  [71, 'نوح', 'Nuh', 28, 'Meccan', 570, 29],
  [72, 'الجن', 'Al-Jinn', 28, 'Meccan', 572, 29],
  [73, 'المزمل', 'Al-Muzzammil', 20, 'Meccan', 574, 29],
  [74, 'المدثر', 'Al-Muddaththir', 56, 'Meccan', 575, 29],
  [75, 'القيامة', 'Al-Qiyamah', 40, 'Meccan', 577, 29],
  [76, 'الإنسان', 'Al-Insan', 31, 'Medinan', 578, 29],
  [77, 'المرسلات', 'Al-Mursalat', 50, 'Meccan', 580, 29],
  [78, 'النبأ', 'An-Naba', 40, 'Meccan', 582, 30],
  [79, 'النازعات', "An-Nazi'at", 46, 'Meccan', 583, 30],
  [80, 'عبس', 'Abasa', 42, 'Meccan', 585, 30],
  [81, 'التكوير', 'At-Takwir', 29, 'Meccan', 586, 30],
  [82, 'الانفطار', 'Al-Infitar', 19, 'Meccan', 587, 30],
  [83, 'المطففين', 'Al-Mutaffifin', 36, 'Meccan', 587, 30],
  [84, 'الانشقاق', 'Al-Inshiqaq', 25, 'Meccan', 589, 30],
  [85, 'البروج', 'Al-Buruj', 22, 'Meccan', 590, 30],
  [86, 'الطارق', 'At-Tariq', 17, 'Meccan', 591, 30],
  [87, 'الأعلى', "Al-A'la", 19, 'Meccan', 591, 30],
  [88, 'الغاشية', 'Al-Ghashiyah', 26, 'Meccan', 592, 30],
  [89, 'الفجر', 'Al-Fajr', 30, 'Meccan', 593, 30],
  [90, 'البلد', 'Al-Balad', 20, 'Meccan', 594, 30],
  [91, 'الشمس', 'Ash-Shams', 15, 'Meccan', 595, 30],
  [92, 'الليل', 'Al-Layl', 21, 'Meccan', 595, 30],
  [93, 'الضحى', 'Ad-Duhaa', 11, 'Meccan', 596, 30],
  [94, 'الشرح', 'Ash-Sharh', 8, 'Meccan', 596, 30],
  [95, 'التين', 'At-Tin', 8, 'Meccan', 597, 30],
  [96, 'العلق', 'Al-Alaq', 19, 'Meccan', 597, 30],
  [97, 'القدر', 'Al-Qadr', 5, 'Meccan', 598, 30],
  [98, 'البينة', 'Al-Bayyinah', 8, 'Medinan', 598, 30],
  [99, 'الزلزلة', 'Az-Zalzalah', 8, 'Medinan', 599, 30],
  [100, 'العاديات', 'Al-Adiyat', 11, 'Meccan', 599, 30],
  [101, 'القارعة', "Al-Qari'ah", 11, 'Meccan', 600, 30],
  [102, 'التكاثر', 'At-Takathur', 8, 'Meccan', 600, 30],
  [103, 'العصر', 'Al-Asr', 3, 'Meccan', 601, 30],
  [104, 'الهمزة', 'Al-Humazah', 9, 'Meccan', 601, 30],
  [105, 'الفيل', 'Al-Fil', 5, 'Meccan', 601, 30],
  [106, 'قريش', 'Quraysh', 4, 'Meccan', 602, 30],
  [107, 'الماعون', "Al-Ma'un", 7, 'Meccan', 602, 30],
  [108, 'الكوثر', 'Al-Kawthar', 3, 'Meccan', 602, 30],
  [109, 'الكافرون', 'Al-Kafirun', 6, 'Meccan', 603, 30],
  [110, 'النصر', 'An-Nasr', 3, 'Medinan', 603, 30],
  [111, 'المسد', 'Al-Masad', 5, 'Meccan', 603, 30],
  [112, 'الإخلاص', 'Al-Ikhlas', 4, 'Meccan', 604, 30],
  [113, 'الفلق', 'Al-Falaq', 5, 'Meccan', 604, 30],
  [114, 'الناس', 'An-Nas', 6, 'Meccan', 604, 30],
];

export const SURAH_LIST: SurahMeta[] = RAW_SURAHS.map(
  ([number, nameAr, nameEn, ayahs, revelation, startPage, juz]) => ({
    number,
    nameAr,
    nameEn,
    ayahs,
    revelation,
    startPage,
    juz,
  })
);

export const TOTAL_QURAN_AYAHS = 6236;

export const JUZ_LIST: JuzMeta[] = [
  { juz: 1, startPage: 1, surah: 1, ayah: 1, openingAr: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ' },
  { juz: 2, startPage: 22, surah: 2, ayah: 142, openingAr: 'سَيَقُولُ السُّفَهَاءُ مِنَ النَّاسِ' },
  { juz: 3, startPage: 42, surah: 2, ayah: 253, openingAr: 'تِلْكَ الرُّسُلُ فَضَّلْنَا بَعْضَهُمْ' },
  { juz: 4, startPage: 62, surah: 3, ayah: 93, openingAr: 'لَنْ تَنَالُوا الْبِرَّ حَتَّىٰ تُنْفِقُوا' },
  { juz: 5, startPage: 82, surah: 4, ayah: 24, openingAr: 'وَالْمُحْصَنَاتُ مِنَ النِّسَاءِ' },
  { juz: 6, startPage: 102, surah: 4, ayah: 148, openingAr: 'لَا يُحِبُّ اللَّهُ الْجَهْرَ بِالسُّوءِ' },
  { juz: 7, startPage: 121, surah: 5, ayah: 82, openingAr: 'وَإِذَا سَمِعُوا مَا أُنْزِلَ إِلَى الرَّسُولِ' },
  { juz: 8, startPage: 142, surah: 6, ayah: 111, openingAr: 'وَلَوْ أَنَّنَا نَزَّلْنَا إِلَيْهِمُ الْمَلَائِكَةَ' },
  { juz: 9, startPage: 162, surah: 7, ayah: 88, openingAr: 'قَالَ الْمَلَأُ الَّذِينَ اسْتَكْبَرُوا' },
  { juz: 10, startPage: 182, surah: 8, ayah: 41, openingAr: 'وَاعْلَمُوا أَنَّمَا غَنِمْتُمْ مِنْ شَيْءٍ' },
  { juz: 11, startPage: 201, surah: 9, ayah: 93, openingAr: 'يَعْتَذِرُونَ إِلَيْكُمْ إِذَا رَجَعْتُمْ' },
  { juz: 12, startPage: 222, surah: 11, ayah: 6, openingAr: 'وَمَا مِنْ دَابَّةٍ فِي الْأَرْضِ' },
  { juz: 13, startPage: 242, surah: 12, ayah: 53, openingAr: 'وَمَا أُبَرِّئُ نَفْسِي' },
  { juz: 14, startPage: 262, surah: 15, ayah: 1, openingAr: 'رُبَمَا يَوَدُّ الَّذِينَ كَفَرُوا' },
  { juz: 15, startPage: 282, surah: 17, ayah: 1, openingAr: 'سُبْحَانَ الَّذِي أَسْرَىٰ بِعَبْدِهِ' },
  { juz: 16, startPage: 302, surah: 18, ayah: 75, openingAr: 'قَالَ أَلَمْ أَقُلْ لَكَ إِنَّكَ لَنْ تَسْتَطِيعَ' },
  { juz: 17, startPage: 322, surah: 21, ayah: 1, openingAr: 'اقْتَرَبَ لِلنَّاسِ حِسَابُهُمْ' },
  { juz: 18, startPage: 342, surah: 23, ayah: 1, openingAr: 'قَدْ أَفْلَحَ الْمُؤْمِنُونَ' },
  { juz: 19, startPage: 362, surah: 25, ayah: 21, openingAr: 'وَقَالَ الَّذِينَ لَا يَرْجُونَ لِقَاءَنَا' },
  { juz: 20, startPage: 382, surah: 27, ayah: 56, openingAr: 'أَمَّنْ خَلَقَ السَّمَاوَاتِ وَالْأَرْضَ' },
  { juz: 21, startPage: 402, surah: 29, ayah: 46, openingAr: 'اتْلُ مَا أُوحِيَ إِلَيْكَ مِنَ الْكِتَابِ' },
  { juz: 22, startPage: 422, surah: 33, ayah: 31, openingAr: 'وَمَنْ يَقْنُتْ مِنْكُنَّ لِلَّهِ وَرَسُولِهِ' },
  { juz: 23, startPage: 442, surah: 36, ayah: 28, openingAr: 'وَمَا أَنْزَلْنَا عَلَىٰ قَوْمِهِ' },
  { juz: 24, startPage: 462, surah: 39, ayah: 32, openingAr: 'فَمَنْ أَظْلَمُ مِمَّنْ كَذَبَ عَلَى اللَّهِ' },
  { juz: 25, startPage: 482, surah: 41, ayah: 47, openingAr: 'إِلَيْهِ يُرَدُّ عِلْمُ السَّاعَةِ' },
  { juz: 26, startPage: 502, surah: 46, ayah: 1, openingAr: 'حم ۝ تَنْزِيلُ الْكِتَابِ مِنَ اللَّهِ' },
  { juz: 27, startPage: 522, surah: 51, ayah: 31, openingAr: 'قَالَ فَمَا خَطْبُكُمْ أَيُّهَا الْمُرْسَلُونَ' },
  { juz: 28, startPage: 542, surah: 58, ayah: 1, openingAr: 'قَدْ سَمِعَ اللَّهُ قَوْلَ الَّتِي تُجَادِلُكَ' },
  { juz: 29, startPage: 562, surah: 67, ayah: 1, openingAr: 'تَبَارَكَ الَّذِي بِيَدِهِ الْمُلْكُ' },
  { juz: 30, startPage: 582, surah: 78, ayah: 1, openingAr: 'عَمَّ يَتَسَاءَلُونَ' },
];

export function getSurahMeta(surahNumber: number): SurahMeta {
  return SURAH_LIST[Math.max(0, Math.min(113, surahNumber - 1))] ?? SURAH_LIST[0];
}

export function toArabicDigits(num: number | string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

export function formatHijriDate(date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).formatToParts(date);
    const month = parts.find((p) => p.type === 'month')?.value ?? '';
    const day = parts.find((p) => p.type === 'day')?.value ?? '';
    const year = parts.find((p) => p.type === 'year')?.value ?? '';
    if (month && day && year) return `${month} ${day}, ${year} AH`;
  } catch {
    // fallback below
  }
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

/**
 * Official Quran.com / King Fahd Complex Tajweed CSS class -> rule mapping.
 * Every letter and Tajweed tag comes verbatim from api.quran.com/api/v4 — NEVER generated.
 */
const QURAN_COM_TAJWEED_MAP: Record<string, TajweedRule> = {
  ghunnah: 'ghunnah',
  idgham_ghunnah: 'ghunnah',
  iqlab: 'ghunnah',
  ikhafa: 'ikhfa',
  ikhafa_shafawi: 'ikhfa',
  qalaqah: 'qalqalah',
  qalqalah: 'qalqalah',
  madda_normal: 'madd-normal',
  madda_permissible: 'madd-permissible',
  madda_obligatory: 'madd-obligatory',
  madda_necessary: 'madd-necessary',
  ham_wasl: 'silent',
  laam_shamsiyah: 'silent',
  idgham_wo_ghunnah: 'silent',
  slnt: 'silent',
};

/**
 * Safely parses official Quran.com `text_uthmani_tajweed` HTML (e.g.
 * `<tajweed class=ghunnah>...</tajweed>`) into typed React segments without innerHTML,
 * preserving every single verified Uthmani Arabic letter & harakah verbatim.
 */
export function parseQuranComTajweedHtml(rawHtml: string): TajweedSegment[] {
  // Remove trailing verse-number <span class=end>١</span> (rendered separately as authentic rosette)
  const cleaned = rawHtml.replace(/<span\s+class=["']?end["']?[^>]*>.*?<\/span>/gi, '').trim();
  const segments: TajweedSegment[] = [];
  const tagRe = /<tajweed\s+class=["']?([a-z_]+)["']?[^>]*>([\s\S]*?)<\/tajweed>/gi;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRe.exec(cleaned)) !== null) {
    if (match.index > lastIdx) {
      const plain = cleaned.slice(lastIdx, match.index).replace(/<[^>]+>/g, '');
      if (plain) segments.push({ text: plain });
    }
    const cls = match[1].toLowerCase();
    const inner = match[2].replace(/<[^>]+>/g, '');
    const rule = QURAN_COM_TAJWEED_MAP[cls];
    if (inner) {
      segments.push(rule ? { text: inner, rule } : { text: inner });
    }
    lastIdx = tagRe.lastIndex;
  }

  if (lastIdx < cleaned.length) {
    const rest = cleaned.slice(lastIdx).replace(/<[^>]+>/g, '');
    if (rest) segments.push({ text: rest });
  }
  return segments;
}

/** Normalizes Arabic text (removes diacritics/tatweel/dagger-alif/waqf, unifies alef/ya/ta-marbuta/hamza) for speech matching. */
export function normalizeArabicForMatch(text: string): string {
  return text
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countArabicLetters(text: string): number {
  const matches = normalizeArabicForMatch(text).match(/[\u0621-\u064A]/g);
  return matches ? matches.length : 0;
}

function phoneticSkeleton(word: string): string {
  return word
    .replace(/^ال/, '')
    .replace(/[ضظذز]/g, 'ز')
    .replace(/[صسث]/g, 'س')
    .replace(/[طت]/g, 'ت')
    .replace(/[قك]/g, 'ك')
    .replace(/[حه]/g, 'ه')
    .replace(/ا/g, '');
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array<number>(n + 1);
  let curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j += 1) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

export function arabicWordMatches(spoken: string, target: string): boolean {
  if (!spoken || !target) return false;
  if (spoken === target) return true;

  const minLen = Math.min(spoken.length, target.length);
  const maxLen = Math.max(spoken.length, target.length);

  // Guard against short 1-2 char words or large length mismatches matching via substring
  if (minLen >= 3 && maxLen - minLen <= 2 && (spoken.includes(target) || target.includes(spoken))) {
    return true;
  }

  // Phonetic + Uthmani-to-Imlaei skeleton match
  const ps = phoneticSkeleton(spoken);
  const pt = phoneticSkeleton(target);
  if (ps.length >= 2 && pt.length >= 2 && ps === pt) {
    return true;
  }

  // Fuzzy Levenshtein match (never fuzzy-match 1-2 char words loosely)
  if (minLen >= 3) {
    const allowedDist = maxLen >= 7 ? 2 : maxLen >= 4 ? 1 : 0;
    if (allowedDist > 0 && levenshtein(spoken, target) <= allowedDist) {
      return true;
    }
    const pMin = Math.min(ps.length, pt.length);
    const pMax = Math.max(ps.length, pt.length);
    const pAllowed = pMax >= 7 ? 2 : pMax >= 4 ? 1 : 0;
    if (pMin >= 3 && pAllowed > 0 && levenshtein(ps, pt) <= pAllowed) {
      return true;
    }
  }

  return false;
}

export interface PageWordItem {
  verseKey: string;
  wordIndex: number;
  text: string;
}

export interface PageRecitationMatch {
  cursor: number;
  advanced: boolean;
  jumped: boolean;
  completedVerseKeys: string[];
  consumedSpokenCount: number;
}

/**
 * Matches live spoken Arabic transcript against the current page's flattened word list:
 * 1) Advances smoothly from `currentCursor` (up to 5-word lookahead across ayah boundaries + merged/split words).
 * 2) If no match near `currentCursor`, scans the entire page for a 2+ consecutive word match and jumps directly.
 */
export function matchPageRecitation(
  flatWords: PageWordItem[],
  currentCursor: number,
  spokenTranscript: string
): PageRecitationMatch {
  const spokenWords = normalizeArabicForMatch(spokenTranscript)
    .split(' ')
    .filter((w) => w.length >= 1);
  if (spokenWords.length === 0 || flatWords.length === 0) {
    return {
      cursor: currentCursor,
      advanced: false,
      jumped: false,
      completedVerseKeys: [],
      consumedSpokenCount: 0,
    };
  }

  const targetNorms = flatWords.map((w) => normalizeArabicForMatch(w.text));
  const recentStart = Math.max(0, spokenWords.length - 14);
  const recentSpoken = spokenWords.slice(recentStart);
  const startCursor = Math.max(0, Math.min(flatWords.length, currentCursor));
  let cursor = startCursor;
  let lastMatchedRecentIdx = -1;
  let phase1MatchedWords = 0;

  for (let s = 0; s < recentSpoken.length; s += 1) {
    if (cursor >= flatWords.length) break;
    const sw = recentSpoken[s];
    const swNext = s + 1 < recentSpoken.length ? recentSpoken[s + 1] : '';

    let matchedSpokenConsume = 0;
    let matchedTargetAdvance = 0;

    for (let look = 0; look <= 5 && cursor + look < flatWords.length; look += 1) {
      const tIdx = cursor + look;
      const tw = targetNorms[tIdx];
      const twNext = tIdx + 1 < flatWords.length ? targetNorms[tIdx + 1] : '';

      const hasFollowupConfirm =
        look < 2 ||
        sw.length >= 4 ||
        (swNext.length > 0 && twNext.length > 0 && arabicWordMatches(swNext, twNext));

      if (hasFollowupConfirm && arabicWordMatches(sw, tw)) {
        matchedSpokenConsume = 1;
        matchedTargetAdvance = look + 1;
        break;
      }

      // Merged spoken word: spoken[s] matches target[t] + target[t+1]
      if (
        twNext &&
        sw.length >= Math.max(tw.length, twNext.length) + 1 &&
        arabicWordMatches(sw, `${tw}${twNext}`)
      ) {
        matchedSpokenConsume = 1;
        matchedTargetAdvance = look + 2;
        break;
      }

      // Split spoken words: spoken[s] + spoken[s+1] matches target[t]
      if (
        swNext &&
        tw.length >= Math.max(sw.length, swNext.length) + 1 &&
        arabicWordMatches(`${sw}${swNext}`, tw)
      ) {
        matchedSpokenConsume = 2;
        matchedTargetAdvance = look + 1;
        break;
      }
    }

    if (matchedTargetAdvance > 0) {
      cursor += matchedTargetAdvance;
      phase1MatchedWords += matchedSpokenConsume;
      lastMatchedRecentIdx = s + matchedSpokenConsume - 1;
      if (matchedSpokenConsume === 2) {
        s += 1;
      }
    }
  }

  const weakOneWordCollision =
    phase1MatchedWords <= 1 &&
    recentSpoken.length >= 3 &&
    lastMatchedRecentIdx <= recentSpoken.length - 3;

  if (cursor > startCursor && !weakOneWordCollision) {
    const completedVerseKeys: string[] = [];
    for (let i = startCursor; i < cursor; i += 1) {
      const vk = flatWords[i].verseKey;
      const isLastWordOfVerse = i + 1 >= flatWords.length || flatWords[i + 1].verseKey !== vk;
      if (isLastWordOfVerse) {
        completedVerseKeys.push(vk);
      }
    }
    return {
      cursor,
      advanced: true,
      jumped: false,
      completedVerseKeys,
      consumedSpokenCount: recentStart + lastMatchedRecentIdx + 1,
    };
  }

  // Phase 2: Scan entire current page for a 2-consecutive-word (or 3-word) match against last 4 spoken words
  const tail = spokenWords.slice(-4);
  if (tail.length >= 2 && flatWords.length >= 2) {
    let bestScore = 0;
    let bestEndCursor = -1;

    for (let idx = 0; idx < flatWords.length - 1; idx += 1) {
      for (let tStart = 0; tStart <= tail.length - 2; tStart += 1) {
        let consec = 0;
        let targetChars = 0;
        while (
          tStart + consec < tail.length &&
          idx + consec < flatWords.length &&
          arabicWordMatches(tail[tStart + consec], targetNorms[idx + consec])
        ) {
          targetChars += targetNorms[idx + consec].length;
          consec += 1;
        }

        if (consec >= 3 || (consec === 2 && targetChars >= 5)) {
          const endsAtTailEnd = tStart + consec === tail.length ? 1 : 0;
          const score = consec * 1000 + endsAtTailEnd * 100 + targetChars;
          if (score > bestScore) {
            bestScore = score;
            bestEndCursor = Math.min(flatWords.length, idx + consec);
          }
        }
      }
    }

    if (bestEndCursor >= 0 && bestEndCursor !== startCursor) {
      return {
        cursor: bestEndCursor,
        advanced: true,
        jumped: true,
        completedVerseKeys: [],
        consumedSpokenCount: spokenWords.length,
      };
    }
  }

  if (cursor > startCursor) {
    const completedVerseKeys: string[] = [];
    for (let i = startCursor; i < cursor; i += 1) {
      const vk = flatWords[i].verseKey;
      const isLastWordOfVerse = i + 1 >= flatWords.length || flatWords[i + 1].verseKey !== vk;
      if (isLastWordOfVerse) {
        completedVerseKeys.push(vk);
      }
    }
    return {
      cursor,
      advanced: true,
      jumped: false,
      completedVerseKeys,
      consumedSpokenCount: recentStart + lastMatchedRecentIdx + 1,
    };
  }

  return {
    cursor: startCursor,
    advanced: false,
    jumped: false,
    completedVerseKeys: [],
    consumedSpokenCount: 0,
  };
}

/**
 * Advances a recitation cursor word-by-word through the current page's ayahs
 * whenever live Arabic speech matches the upcoming word(s) on the page.
 */
export function matchSpokenWordsProgress(
  spokenArabic: string,
  ayahs: MushafAyah[],
  currentAyahIdx: number,
  currentWordIdx: number
): { ayahIdx: number; wordIdx: number; advancedWords: number; completedAyahs: MushafAyah[] } {
  const spokenWords = normalizeArabicForMatch(spokenArabic)
    .split(' ')
    .filter((w) => w.length >= 1);
  if (spokenWords.length === 0 || ayahs.length === 0) {
    return { ayahIdx: currentAyahIdx, wordIdx: currentWordIdx, advancedWords: 0, completedAyahs: [] };
  }

  // Only inspect the most recent spoken window so continuous ASR transcripts stay fast & accurate
  const recentSpoken = spokenWords.slice(-14);
  let aIdx = Math.max(0, Math.min(ayahs.length, currentAyahIdx));
  let wIdx = Math.max(0, currentWordIdx);
  let advancedWords = 0;
  const completedAyahs: MushafAyah[] = [];

  for (let s = 0; s < recentSpoken.length; s += 1) {
    if (aIdx >= ayahs.length) break;
    const ayah = ayahs[aIdx];
    const textWords = ayah.words.filter((w) => !w.isEnd);
    if (textWords.length === 0) {
      completedAyahs.push(ayah);
      aIdx += 1;
      wIdx = 0;
      continue;
    }

    const sw = recentSpoken[s];
    const swNext = s + 1 < recentSpoken.length ? recentSpoken[s + 1] : '';

    // Look ahead up to 2 words in current ayah so a single missed syllable doesn't stall recitation
    let matchedOffset = -1;
    let targetStep = 0;
    let consumeTwoSpoken = false;

    for (let look = 0; look <= 2 && wIdx + look < textWords.length; look += 1) {
      const targetNorm = normalizeArabicForMatch(textWords[wIdx + look].textUthmani);
      const nextTargetNorm =
        wIdx + look + 1 < textWords.length
          ? normalizeArabicForMatch(textWords[wIdx + look + 1].textUthmani)
          : '';

      if (arabicWordMatches(sw, targetNorm)) {
        matchedOffset = look;
        targetStep = look + 1;
        break;
      }
      if (
        nextTargetNorm &&
        sw.length >= Math.max(targetNorm.length, nextTargetNorm.length) + 1 &&
        arabicWordMatches(sw, `${targetNorm}${nextTargetNorm}`)
      ) {
        matchedOffset = look;
        targetStep = look + 2;
        break;
      }
      if (
        swNext &&
        targetNorm.length >= Math.max(sw.length, swNext.length) + 1 &&
        arabicWordMatches(`${sw}${swNext}`, targetNorm)
      ) {
        matchedOffset = look;
        targetStep = look + 1;
        consumeTwoSpoken = true;
        break;
      }
    }

    if (matchedOffset >= 0) {
      wIdx += targetStep;
      advancedWords += targetStep;
      if (consumeTwoSpoken) {
        s += 1;
      }
      if (wIdx >= textWords.length) {
        completedAyahs.push(ayah);
        aIdx += 1;
        wIdx = 0;
      }
    }
  }

  return { ayahIdx: aIdx, wordIdx: wIdx, advancedWords, completedAyahs };
}

const pageMemCache = new Map<number, MushafPageData>();
const PAGE_STORAGE_PREFIX = 'phoenix_qpc_v4_p_';
const loadedQpcFonts = new Map<string, Promise<string>>();
const injectedDarkPalettes = new Set<number>();
let fallbackFontLoaded = false;

export interface ParsedQuranRef {
  kind: 'verse' | 'surah' | 'page';
  surah?: SurahMeta;
  ayah?: number;
  verseKey?: string;
  page?: number;
  invalidAyahHint?: string;
}

export interface OfflineDownloadProgress {
  phase: 'pages' | 'fonts' | 'done';
  pagesDone: number;
  fontsDone: number;
  totalPages: number;
  failedPages: number;
}

/** Converts Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) numerals to ASCII digits 0-9. */
export function normalizeSearchDigits(input: string): string {
  return input
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function normalizeSurahEn(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^(?:surah|surat|sura|chapter)\s+/i, '')
    .replace(/['’`\-_.\s]/g, '')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/aa/g, 'a')
    .replace(/h$/g, '');
}

function stripArabicPrefixEn(norm: string): string {
  return norm.replace(/^(?:al|an|as|at|ar|ash|ad|az|adh)/, '');
}

function normalizeSurahAr(raw: string): string {
  const norm = normalizeArabicForMatch(raw).replace(/^سوره\s+/, '').trim();
  return norm;
}

/** Searches all 114 Surahs by English name, Arabic name, or Surah number (diacritic & spelling tolerant). */
export function searchSurahs(query: string): SurahMeta[] {
  const cleaned = normalizeSearchDigits(query).trim();
  if (!cleaned) return [];

  const qNum = /^\d{1,3}$/.test(cleaned) ? Number(cleaned) : null;
  const qEn = normalizeSurahEn(cleaned);
  const qEnBare = stripArabicPrefixEn(qEn);
  const qAr = normalizeSurahAr(cleaned);
  const qArBare = qAr.replace(/^ال/, '');

  const scored: Array<{ surah: SurahMeta; score: number }> = [];

  for (const s of SURAH_LIST) {
    let score = 0;

    if (qNum !== null && s.number === qNum) {
      score = Math.max(score, 1000);
    }

    if (qEn.length > 0 && /[a-z]/i.test(cleaned)) {
      const sEn = normalizeSurahEn(s.nameEn);
      const sEnBare = stripArabicPrefixEn(sEn);
      if (sEn === qEn || sEnBare === qEn || (qEnBare.length >= 2 && sEnBare === qEnBare)) {
        score = Math.max(score, 900);
      } else if (
        sEn.startsWith(qEn) ||
        sEnBare.startsWith(qEn) ||
        (qEnBare.length >= 2 && sEnBare.startsWith(qEnBare))
      ) {
        score = Math.max(score, 700);
      } else if (
        (qEn.length >= 2 && (sEn.includes(qEn) || sEnBare.includes(qEn))) ||
        (qEnBare.length >= 2 && sEnBare.includes(qEnBare))
      ) {
        score = Math.max(score, 500);
      }
    }

    if (qAr.length > 0) {
      const sAr = normalizeSurahAr(s.nameAr);
      const sArBare = sAr.replace(/^ال/, '');
      if (sAr === qAr || sArBare === qAr || (qArBare.length >= 1 && sArBare === qArBare)) {
        score = Math.max(score, 900);
      } else if (
        sAr.startsWith(qAr) ||
        sArBare.startsWith(qAr) ||
        (qArBare.length >= 2 && sArBare.startsWith(qArBare))
      ) {
        score = Math.max(score, 700);
      } else if (
        (qAr.length >= 2 && (sAr.includes(qAr) || sArBare.includes(qAr))) ||
        (qArBare.length >= 2 && sArBare.includes(qArBare))
      ) {
        score = Math.max(score, 500);
      }
    }

    if (score > 0) {
      scored.push({ surah: s, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.surah.number - b.surah.number);
  return scored.map((item) => item.surah);
}

/** Estimates Medina Mushaf page number for a verse when exact page isn't cached offline yet. */
export function estimateVersePage(surahNumber: number, ayahNumber: number): number {
  const meta = getSurahMeta(surahNumber);
  const nextSurahStart = surahNumber < 114 ? getSurahMeta(surahNumber + 1).startPage : QURAN_TOTAL_PAGES;
  const span = Math.max(0, nextSurahStart - meta.startPage);
  return Math.max(
    1,
    Math.min(
      QURAN_TOTAL_PAGES,
      meta.startPage + Math.floor(((Math.max(1, ayahNumber) - 1) / Math.max(1, meta.ayahs)) * span)
    )
  );
}

/**
 * Parses direct Quran references such as:
 * - "67:18", "45 12", "67/18", "67-18", "٦٧:١٨", "٤٥ ١٢"
 * - "Mulk 18", "Al-Mulk 18", "baqarah 255", "الملك 18", "سورة الملك ١٨"
 * - "page 562", "p.562", "pg 562", "صفحة 562"
 */
export function parseQuranReference(query: string): ParsedQuranRef | null {
  const cleaned = normalizeSearchDigits(query).trim();
  if (!cleaned) return null;

  // Explicit page reference: "p 562", "p.562", "pg 562", "page 562", "صفحة 562"
  const pageMatch = cleaned.match(/^(?:p\.?|pg\.?|page|صفحة|صفحه|ص)\s*(\d{1,3})$/i);
  if (pageMatch) {
    const page = Number(pageMatch[1]);
    if (page >= 1 && page <= QURAN_TOTAL_PAGES) {
      return { kind: 'page', page };
    }
    return null;
  }

  // Two-number reference: "67:18", "45 12", "67/18", "67-18", "67.18", "67,18"
  const numPair = cleaned.match(/^(\d{1,3})\s*[:/\-.,\s]\s*(\d{1,3})$/);
  if (numPair) {
    const surahNum = Number(numPair[1]);
    const ayahNum = Number(numPair[2]);
    if (surahNum >= 1 && surahNum <= 114 && ayahNum >= 1) {
      const surah = getSurahMeta(surahNum);
      if (ayahNum <= surah.ayahs) {
        return {
          kind: 'verse',
          surah,
          ayah: ayahNum,
          verseKey: `${surah.number}:${ayahNum}`,
          page: estimateVersePage(surah.number, ayahNum),
        };
      }
      return {
        kind: 'surah',
        surah,
        page: surah.startPage,
        invalidAyahHint: `${surah.nameEn} has ${surah.ayahs} verses (1–${surah.ayahs})`,
      };
    }
    return null;
  }

  // Surah name + trailing ayah number: "Mulk 18", "Al-Mulk:18", "الملك ١٨", "سورة الكهف 10"
  const nameAndNum = cleaned.match(/^(.+?)[\s:/\-.,]+(\d{1,3})$/);
  if (nameAndNum) {
    const namePart = nameAndNum[1].trim();
    const ayahNum = Number(nameAndNum[2]);
    if (namePart.length >= 1 && !/^\d+$/.test(namePart) && ayahNum >= 1) {
      const matches = searchSurahs(namePart);
      if (matches.length > 0) {
        const surah = matches[0];
        if (ayahNum <= surah.ayahs) {
          return {
            kind: 'verse',
            surah,
            ayah: ayahNum,
            verseKey: `${surah.number}:${ayahNum}`,
            page: estimateVersePage(surah.number, ayahNum),
          };
        }
        return {
          kind: 'surah',
          surah,
          page: surah.startPage,
          invalidAyahHint: `${surah.nameEn} has ${surah.ayahs} verses (1–${surah.ayahs})`,
        };
      }
    }
  }

  return null;
}

/** Returns the CSS @font-palette-values identifier for a QPC v4 COLRv1 dark-mode page font. */
export function getQpcDarkPalette(pageNum: number): string {
  const page = Math.max(1, Math.min(604, Math.round(pageNum)));
  return `--qpc-dark-p${page}`;
}

function ensureQpcDarkPaletteCss(page: number, family: string): void {
  if (typeof document === 'undefined' || injectedDarkPalettes.has(page)) return;
  injectedDarkPalettes.add(page);
  let styleEl = document.getElementById('phoenix-qpc-palettes') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'phoenix-qpc-palettes';
    document.head.appendChild(styleEl);
  }
  styleEl.appendChild(
    document.createTextNode(
      `@font-palette-values --qpc-dark-p${page} { font-family: '${family}'; base-palette: 1; }\n`
    )
  );
}

function getQpcFontUrl(page: number, mode: 'tajweed' | 'plain'): string {
  return mode === 'tajweed'
    ? `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/woff2/p${page}.woff2`
    : `https://verses.quran.foundation/fonts/quran/hafs/v2/woff2/p${page}.woff2`;
}

async function fetchFontBufferCached(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(QURAN_FONT_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        return await cached.arrayBuffer();
      }
      const res = await fetch(url, { mode: 'cors', signal });
      if (!res.ok) {
        throw new Error(`Font fetch failed (${res.status})`);
      }
      const copy = res.clone();
      await cache.put(url, copy).catch(() => {});
      return await res.arrayBuffer();
    } catch (err) {
      if (signal?.aborted) throw err;
      // Fall through to direct fetch if Cache Storage threw
    }
  }

  const res = await fetch(url, { mode: 'cors', signal });
  if (!res.ok) {
    throw new Error(`Font fetch failed (${res.status})`);
  }
  return await res.arrayBuffer();
}

/** Caches and loads the fallback KFGQPC Uthmanic HAFS font (~150 KB) for offline rendering. */
export async function ensureFallbackUthmaniFontCached(signal?: AbortSignal): Promise<void> {
  if (fallbackFontLoaded) return;
  try {
    const buffer = await fetchFontBufferCached(UTHMANI_FALLBACK_FONT_URL, signal);
    if (typeof document !== 'undefined' && typeof FontFace !== 'undefined') {
      const face = new FontFace('KFGQPC Uthmanic HAFS', buffer);
      const loaded = await face.load();
      document.fonts.add(loaded);
    }
    fallbackFontLoaded = true;
  } catch {
    // Non-fatal: system Arabic font remains available
  }
}

/**
 * Dynamically loads the official King Fahd Complex (QPC) Medina Mushaf WOFF2 font for a given page (1..604),
 * backed by persistent Cache Storage (`phoenix-quran-fonts-v1`) so cached pages render 100% offline.
 * - 'tajweed': QPC v4 COLRv1 Color-Tajweed font (every letter & Tajweed rule printed verbatim by KFGQPC) with official dark-mode palette 1.
 * - 'plain': QPC v2 Monochrome Medina Mushaf font.
 */
export function loadQpcPageFont(pageNum: number, mode: 'tajweed' | 'plain'): Promise<string> {
  const page = Math.max(1, Math.min(604, Math.round(pageNum)));
  const family = mode === 'tajweed' ? `QPCv4_p${page}` : `QPCv2_p${page}`;
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') {
    return Promise.resolve(family);
  }
  if (mode === 'tajweed') {
    ensureQpcDarkPaletteCss(page, family);
  }
  const existing = loadedQpcFonts.get(family);
  if (existing) return existing;

  const url = getQpcFontUrl(page, mode);

  const promise = fetchFontBufferCached(url)
    .then((buffer) => new FontFace(family, buffer).load())
    .then((loaded) => {
      document.fonts.add(loaded);
      return family;
    })
    .catch((err) => {
      loadedQpcFonts.delete(family);
      throw err;
    });

  loadedQpcFonts.set(family, promise);
  return promise;
}

/**
 * Fetches an authentic Medina Mushaf page (1..604) verbatim from Quran Foundation (api.quran.com/api/v4)
 * with official QPC `code_v2` glyphs, scholarly Tajweed tags, and exact 15-line word coordinates.
 * Persists all pages in IndexedDB (`phoenix-quran-offline-v1`) so all 604 pages work fully offline.
 */
export async function fetchMushafPage(pageNum: number, signal?: AbortSignal): Promise<MushafPageData> {
  const page = Math.max(1, Math.min(604, Math.round(pageNum)));
  const cached = pageMemCache.get(page);
  if (cached) return cached;

  // 1. Check IndexedDB offline store (holds all 604 pages reliably without 5MB localStorage limit)
  const idbPage = await getOfflineMushafPage(page);
  if (idbPage) {
    pageMemCache.set(page, idbPage);
    for (const a of idbPage.ayahs) {
      if (a.verseKey) versePageCache.set(a.verseKey, idbPage.page);
    }
    return idbPage;
  }

  // 2. Migrate any legacy localStorage page into IndexedDB
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(`${PAGE_STORAGE_PREFIX}${page}`);
      if (stored) {
        const parsed = JSON.parse(stored) as MushafPageData;
        if (
          parsed &&
          Array.isArray(parsed.ayahs) &&
          parsed.ayahs.length > 0 &&
          Array.isArray(parsed.ayahs[0].words) &&
          typeof parsed.ayahs[0].words[0]?.codeV2 === 'string' &&
          parsed.ayahs[0].words[0].codeV2.length > 0
        ) {
          pageMemCache.set(page, parsed);
          for (const a of parsed.ayahs) {
            if (a.verseKey) versePageCache.set(a.verseKey, parsed.page);
          }
          void saveOfflineMushafPage(parsed);
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }

  const url =
    `https://api.quran.com/api/v4/verses/by_page/${page}` +
    `?words=true&per_page=50&fields=text_uthmani_tajweed,text_uthmani,juz_number,hizb_number,page_number` +
    `&word_fields=text_uthmani,code_v2,line_number,char_type_name`;

  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Could not load Quran.com Mushaf page ${page} (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as {
    verses?: Array<{
      id: number;
      verse_key: string;
      verse_number: number;
      juz_number: number;
      hizb_number: number;
      page_number: number;
      text_uthmani: string;
      text_uthmani_tajweed: string;
      words?: Array<{
        position: number;
        text_uthmani?: string;
        code_v2?: string;
        text?: string;
        line_number: number;
        char_type_name: string;
      }>;
    }>;
  };

  const rawVerses = json.verses ?? [];
  if (rawVerses.length === 0) {
    throw new Error(`Quran.com returned no verses for page ${page}.`);
  }

  const ayahs: MushafAyah[] = rawVerses.map((v) => {
    const [surahStr] = v.verse_key.split(':');
    const surahNumber = Number(surahStr) || 1;
    const meta = getSurahMeta(surahNumber);
    const words: MushafWord[] = (v.words ?? []).map((w) => ({
      position: w.position,
      textUthmani: (w.text_uthmani ?? '').trim(),
      codeV2: (w.code_v2 ?? w.text ?? '').trim(),
      lineNumber: w.line_number || 1,
      isEnd: w.char_type_name === 'end',
    }));

    return {
      number: v.id,
      verseKey: v.verse_key,
      numberInSurah: v.verse_number,
      surahNumber,
      surahNameAr: meta.nameAr,
      surahNameEn: meta.nameEn,
      juz: v.juz_number,
      hizb: v.hizb_number,
      page: v.page_number,
      plainArabic: (v.text_uthmani ?? '').trim(),
      segments: parseQuranComTajweedHtml(v.text_uthmani_tajweed ?? v.text_uthmani ?? ''),
      words,
    };
  });

  const first = ayahs[0];
  const data: MushafPageData = {
    page,
    juz: first.juz,
    hizb: first.hizb,
    primarySurahNumber: first.surahNumber,
    primarySurahNameEn: first.surahNameEn,
    primarySurahNameAr: first.surahNameAr,
    ayahs,
  };

  pageMemCache.set(page, data);
  for (const a of data.ayahs) {
    if (a.verseKey) versePageCache.set(a.verseKey, data.page);
  }
  await saveOfflineMushafPage(data);
  return data;
}

/**
 * Downloads all 604 Medina Mushaf pages into IndexedDB and caches all 604 QPC v4 Tajweed WOFF2 fonts
 * (+ fallback Uthmani HAFS font) into Cache Storage for 100% offline reading & search.
 * Skips already-cached items so interrupted downloads resume cleanly.
 */
export async function downloadFullQuranOffline(options?: {
  includeFonts?: boolean;
  fontMode?: 'tajweed' | 'plain';
  signal?: AbortSignal;
  onProgress?: (progress: OfflineDownloadProgress) => void;
}): Promise<OfflineDownloadProgress> {
  const includeFonts = options?.includeFonts ?? true;
  const fontMode = options?.fontMode ?? 'tajweed';
  const signal = options?.signal;
  const onProgress = options?.onProgress;

  // Request persistent storage so iOS/browsers don't evict the offline Quran
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Optional API
  }

  // Always cache the ~150 KB fallback Uthmani font first
  await ensureFallbackUthmaniFontCached(signal);

  const cachedPages = await getOfflineCachedPageNumbers();
  const cachedFonts = includeFonts ? await getOfflineCachedFontPages(fontMode) : new Set<number>();

  let pagesDone = cachedPages.size;
  let fontsDone = cachedFonts.size;
  let failedPages = 0;

  const emit = (phase: OfflineDownloadProgress['phase']) => {
    onProgress?.({
      phase,
      pagesDone,
      fontsDone,
      totalPages: QURAN_TOTAL_PAGES,
      failedPages,
    });
  };

  emit('pages');

  // Stage 1: Fetch all missing pages (1..604) with concurrency 6 + retry backoff
  const missingPages: number[] = [];
  for (let p = 1; p <= QURAN_TOTAL_PAGES; p += 1) {
    if (!cachedPages.has(p)) missingPages.push(p);
  }

  const runPool = async (items: number[], concurrency: number, worker: (item: number) => Promise<void>) => {
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        if (signal?.aborted) return;
        const current = items[idx];
        idx += 1;
        await worker(current);
      }
    });
    await Promise.all(workers);
  };

  await runPool(missingPages, 6, async (p) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (signal?.aborted) return;
      try {
        await fetchMushafPage(p, signal);
        pagesDone += 1;
        emit('pages');
        return;
      } catch {
        if (signal?.aborted) return;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }
    failedPages += 1;
    emit('pages');
  });

  if (signal?.aborted) {
    return { phase: 'pages', pagesDone, fontsDone, totalPages: QURAN_TOTAL_PAGES, failedPages };
  }

  // Stage 2: Cache all 604 QPC page fonts so authentic Medina Mushaf calligraphy + Tajweed render offline
  if (includeFonts) {
    emit('fonts');
    const missingFonts: number[] = [];
    for (let p = 1; p <= QURAN_TOTAL_PAGES; p += 1) {
      if (!cachedFonts.has(p)) missingFonts.push(p);
    }

    await runPool(missingFonts, 8, async (p) => {
      const url = getQpcFontUrl(p, fontMode);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (signal?.aborted) return;
        try {
          await fetchFontBufferCached(url, signal);
          fontsDone += 1;
          emit('fonts');
          return;
        } catch {
          if (signal?.aborted) return;
          if (attempt < 1) {
            await new Promise((r) => setTimeout(r, 300));
          }
        }
      }
    });
  }

  const finalProgress: OfflineDownloadProgress = {
    phase: 'done',
    pagesDone,
    fontsDone,
    totalPages: QURAN_TOTAL_PAGES,
    failedPages,
  };
  onProgress?.(finalProgress);
  return finalProgress;
}

/**
 * Searches Quran verses (diacritic-insensitive Arabic).
 * Offline-first: searches all downloaded pages in IndexedDB immediately (works in airplane mode).
 * If the full 604-page offline archive is not downloaded yet and online, also queries AlQuran.cloud.
 */
export async function searchQuranArabic(query: string): Promise<QuranSearchHit[]> {
  const q = normalizeArabicForMatch(query);
  if (q.length < 2) return [];

  const [cachedSet, offlineHits] = await Promise.all([
    getOfflineCachedPageNumbers(),
    searchOfflineQuranPages(q, normalizeArabicForMatch, 25),
  ]);

  // If all 604 pages are offline (or browser is offline), offline search is complete & instant
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (cachedSet.size >= QURAN_TOTAL_PAGES || isOffline) {
    return offlineHits;
  }

  try {
    const res = await fetch(
      `https://api.alquran.cloud/v1/search/${encodeURIComponent(q)}/all/quran-simple-clean`
    );
    if (!res.ok) return offlineHits;
    const json = (await res.json()) as {
      data?: {
        matches?: Array<{
          numberInSurah: number;
          text: string;
          surah: { number: number };
        }>;
      };
    };

    const matches = (json.data?.matches ?? []).slice(0, 25);
    const hits: QuranSearchHit[] = [...offlineHits];
    const seen = new Set(offlineHits.map((h) => h.verseKey));

    for (const m of matches) {
      if (hits.length >= 25) break;
      const surahNumber = m.surah?.number;
      const ayahNumber = m.numberInSurah;
      if (!surahNumber || !ayahNumber) continue;
      const verseKey = `${surahNumber}:${ayahNumber}`;
      if (seen.has(verseKey)) continue;
      seen.add(verseKey);
      const meta = getSurahMeta(surahNumber);
      hits.push({
        verseKey,
        surahNumber,
        ayahNumber,
        surahNameAr: meta.nameAr,
        surahNameEn: meta.nameEn,
        page: estimateVersePage(surahNumber, ayahNumber),
        textAr: (m.text ?? '').replace(/^\uFEFF/, '').trim(),
      });
    }
    return hits;
  } catch {
    return offlineHits;
  }
}

const versePageCache = new Map<string, number>();

/**
 * Resolves exact Medina Mushaf page number for any verseKey (e.g. "67:18" -> 563).
 * Checks memory → IndexedDB offline verse index → Quran.com API → estimated page fallback.
 */
export async function fetchVersePageNumber(verseKey: string): Promise<number | null> {
  const cached = versePageCache.get(verseKey);
  if (cached !== undefined) return cached;

  const offlinePage = await getOfflineVersePage(verseKey);
  if (offlinePage !== null) {
    versePageCache.set(verseKey, offlinePage);
    return offlinePage;
  }

  try {
    const res = await fetch(`https://api.quran.com/api/v4/verses/by_key/${encodeURIComponent(verseKey)}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { verse?: { page_number?: number } };
    const pageNumber = json.verse?.page_number ?? null;
    if (typeof pageNumber === 'number' && pageNumber >= 1 && pageNumber <= 604) {
      versePageCache.set(verseKey, pageNumber);
    }
    return pageNumber;
  } catch {
    return null;
  }
}

/** Backwards-compatible alias for fetchVersePageNumber. */
export async function fetchVerseExactPage(verseKey: string): Promise<number | null> {
  return fetchVersePageNumber(verseKey);
}

/**
 * Searches across the entire Quran for a spoken Arabic phrase (last 3–5 words, >=3 words & >=10 chars)
 * and resolves the exact Medina Mushaf page & ayah to jump to.
 */
export async function findAyahAcrossQuran(
  spokenText: string
): Promise<{ verseKey: string; surah: number; ayah: number; pageNumber: number } | null> {
  const words = normalizeArabicForMatch(spokenText)
    .split(' ')
    .filter((w) => w.length >= 1);
  if (words.length < 3) return null;

  const tailWindow = words.slice(-5);
  if (tailWindow.join(' ').length < 10) return null;

  const q4 = words.slice(-4).join(' ');
  const q3 = words.slice(-3).join(' ');

  let hits: QuranSearchHit[] = [];
  try {
    hits = await searchQuranArabic(q4);
    if (hits.length === 0 && q3 !== q4) {
      hits = await searchQuranArabic(q3);
    }
  } catch {
    return null;
  }

  if (hits.length === 0) return null;

  let bestHit: QuranSearchHit | null = null;
  let bestMatchedCount = 0;
  let bestScore = -1;

  for (const hit of hits) {
    const hitWords = normalizeArabicForMatch(hit.textAr)
      .split(' ')
      .filter((w) => w.length >= 1);
    if (hitWords.length === 0) continue;

    let hitPtr = 0;
    let matchedInOrder = 0;
    for (const sw of tailWindow) {
      for (let j = hitPtr; j < hitWords.length; j += 1) {
        if (arabicWordMatches(sw, hitWords[j])) {
          matchedInOrder += 1;
          hitPtr = j + 1;
          break;
        }
      }
    }

    let bestRun = 0;
    for (let hStart = 0; hStart < hitWords.length; hStart += 1) {
      for (let sStart = 0; sStart < tailWindow.length; sStart += 1) {
        let run = 0;
        while (
          hStart + run < hitWords.length &&
          sStart + run < tailWindow.length &&
          arabicWordMatches(tailWindow[sStart + run], hitWords[hStart + run])
        ) {
          run += 1;
        }
        if (run > bestRun) bestRun = run;
      }
    }

    const score = matchedInOrder * 100 + bestRun * 20 - Math.abs(hitWords.length - tailWindow.length);
    if (matchedInOrder > bestMatchedCount || (matchedInOrder === bestMatchedCount && score > bestScore)) {
      bestMatchedCount = matchedInOrder;
      bestScore = score;
      bestHit = hit;
    }
  }

  if (!bestHit || bestMatchedCount < 2) return null;

  const exactPage = await fetchVersePageNumber(bestHit.verseKey);
  const pageNumber = exactPage ?? bestHit.page;
  if (!pageNumber || pageNumber < 1 || pageNumber > 604) return null;

  return {
    verseKey: bestHit.verseKey,
    surah: bestHit.surahNumber,
    ayah: bestHit.ayahNumber,
    pageNumber,
  };
}

/** All 34 verified surahs by Sheikh Muhammad Dibirov (24 MP3Quran + 4 Way2Quran + 6 Archive.org). */
export const DIBIROV_AVAILABLE_SURAHS: number[] = [
  1, 2, 12, 13, 14, 17, 18, 19, 20, 21, 24, 25, 26, 27, 31, 32, 35, 36, 37, 41, 44, 50, 53, 54, 55,
  56, 67, 68, 70, 72, 75, 76, 79, 89,
];

const DIBIROV_EXTRA_SURAH_URLS: Record<number, string> = {
  1: 'https://archive.org/download/01.-suratul-fatiha/01.%20Suratul%20Fatiha.mp3',
  14: 'https://archive.org/download/012.-surat-yusuf/014.%20Surat%20Ibrahim.mp3',
  21: 'https://archive.org/download/012.-surat-yusuf/021.%20Suuratul%20Anbiyaa.mp3',
  25: 'https://archive.org/download/01.-suratul-fatiha/25.Surat%20Al-Furqan.mp3',
  35: 'https://archive.org/download/a251119aaaaaaaa/035.mp3',
  50: 'https://media.way2quran.com/muhammad-dybyrwf/hafs-an-asim/050.mp3',
  54: 'https://archive.org/download/012.-surat-yusuf/054.%20Sura%20Al-Qamar.mp3',
  68: 'https://media.way2quran.com/muhammad-dybyrwf/hafs-an-asim/068.mp3',
  75: 'https://media.way2quran.com/muhammad-dybyrwf/hafs-an-asim/075.mp3',
  89: 'https://media.way2quran.com/muhammad-dybyrwf/hafs-an-asim/089.mp3',
};

export const QARI_RECITERS: QariReciterMeta[] = [
  {
    id: 'AlLuhaidan',
    nameAr: 'محمد اللحيدان',
    subtitleAr: 'تلاوة السورة كاملة · ١١٤ سورة',
    mode: 'surah',
    pathPrefix: 'https://cdn.mp3quran.net/audio/muhammad-luhaidan/r1',
  },
  {
    id: 'Dibirov',
    nameAr: 'محمد ديبيروف',
    subtitleAr: 'تلاوة السورة كاملة · ٣٤ سورة',
    mode: 'surah',
    pathPrefix: 'https://cdn.mp3quran.net/audio/muhammad-dibirov/r1',
    availableSurahs: DIBIROV_AVAILABLE_SURAHS,
    surahUrlOverrides: DIBIROV_EXTRA_SURAH_URLS,
  },
  { id: 'Alafasy', nameAr: 'مشاري راشد العفاسي', mode: 'ayah', pathPrefix: 'Alafasy/mp3' },
  { id: 'Minshawi', nameAr: 'محمد صديق المنشاوي', mode: 'ayah', pathPrefix: 'Minshawi/Murattal/mp3' },
  { id: 'AbdulBaset', nameAr: 'عبد الباسط عبد الصمد', mode: 'ayah', pathPrefix: 'AbdulBaset/Murattal/mp3' },
];

/** Iconic recitations of Sheikh Muhammad Al-Luhaidan (starting with his famous Surah Al-Insan). */
export const LUHAIDAN_FEATURED_SURAHS: number[] = [76, 67, 18, 19, 25, 50, 69, 75];

export function getReciterMeta(reciterId: QariReciterMeta['id'] = 'AlLuhaidan'): QariReciterMeta {
  return QARI_RECITERS.find((r) => r.id === reciterId) ?? QARI_RECITERS[0];
}

export function getSurahAudioUrl(
  surah: number,
  reciterId: QariReciterMeta['id'] = 'AlLuhaidan'
): string {
  const rec = getReciterMeta(reciterId);
  const clamped = Math.max(1, Math.min(114, Math.round(surah)));
  if (rec.surahUrlOverrides?.[clamped]) {
    return rec.surahUrlOverrides[clamped];
  }
  const s = String(clamped).padStart(3, '0');
  if (rec.mode === 'surah') {
    return `${rec.pathPrefix}/${s}.mp3`;
  }
  return `https://verses.quran.foundation/${rec.pathPrefix}/${s}001.mp3`;
}

export function getAyahAudioUrl(
  surah: number,
  ayah: number,
  reciterId: QariReciterMeta['id'] = 'Alafasy'
): string {
  const rec = getReciterMeta(reciterId);
  const clamped = Math.max(1, Math.min(114, Math.round(surah)));
  if (rec.mode === 'surah') {
    return getSurahAudioUrl(clamped, reciterId);
  }
  const s = String(clamped).padStart(3, '0');
  const a = String(Math.max(1, Math.round(ayah))).padStart(3, '0');
  return `https://verses.quran.foundation/${rec.pathPrefix}/${s}${a}.mp3`;
}

/** Exact Arabic Tafsir library from IMG_3267 (verified scholarly editions). */
export const ARABIC_TAFSIR_BOOKS: TafsirBookMeta[] = [
  { slug: 'ar-tafsir-muyassar', titleAr: 'تفسير المُيَسَّر', authorAr: 'مجمع الملك فهد' },
  { slug: 'ar-tafsir-ibn-kathir', titleAr: 'تفسير ابن كثير', authorAr: 'الإمام ابن كثير' },
  { slug: 'ar-tafsir-as-saadi', titleAr: 'تفسير السعدي', authorAr: 'الشيخ عبد الرحمن السعدي' },
  { slug: 'ar-tafsir-al-tabari', titleAr: 'تفسير الطبري', authorAr: 'الإمام ابن جرير الطبري' },
  { slug: 'ar-tafseer-al-qurtubi', titleAr: 'تفسير القرطبي', authorAr: 'الإمام القرطبي' },
  { slug: 'ar-tafseer-tahrir-al-tanwir', titleAr: 'تفسير التحرير والتنوير', authorAr: 'ابن عاشور' },
  { slug: 'ar-tafsir-al-wasit', titleAr: 'تفسير الوسيط', authorAr: 'محمد سيد طنطاوي' },
  { slug: 'ar-tafsir-al-baghawi', titleAr: 'تفسير البغوي', authorAr: 'الإمام البغوي' },
  { slug: 'ar-tafsir-al-mukhtasar', titleAr: 'المختصر في تفسير القرآن الكريم', authorAr: 'مركز تفسير' },
];

const tafsirCache = new Map<string, string>();

export async function fetchAyahTafsir(
  surah: number,
  ayah: number,
  slug: string = 'ar-tafsir-muyassar'
): Promise<string> {
  const key = `${slug}:${surah}:${ayah}`;
  const cached = tafsirCache.get(key);
  if (cached) return cached;

  const res = await fetch(
    `https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@main/tafsir/${slug}/${surah}/${ayah}.json`
  );
  if (!res.ok) {
    throw new Error('تعذّر تحميل التفسير حالياً.');
  }
  const json = (await res.json()) as { text?: string };
  const text = (json.text ?? '').trim() || 'لا يتوفر نص تفسير لهذه الآية.';
  tafsirCache.set(key, text);
  return text;
}

export function computeQuranStreak(
  readingDays: string[],
  todayKey: string
): { current: number; longest: number } {
  const unique = Array.from(new Set(readingDays)).sort();
  if (unique.length === 0) return { current: 0, longest: 0 };

  const set = new Set(unique);
  let current = 0;
  const cursor = new Date(`${todayKey}T12:00:00`);
  if (!set.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const k = `${y}-${m}-${d}`;
    if (set.has(k)) {
      current += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }

  let longest = 1;
  let run = 1;
  for (let i = 1; i < unique.length; i += 1) {
    const prev = new Date(`${unique[i - 1]}T12:00:00`).getTime();
    const cur = new Date(`${unique[i]}T12:00:00`).getTime();
    const diffDays = Math.round((cur - prev) / 86_400_000);
    if (diffDays === 1) {
      run += 1;
      if (run > longest) longest = run;
    } else if (diffDays > 1) {
      run = 1;
    }
  }

  return { current, longest: Math.max(longest, current) };
}

/* =====================================================================
   ARABIC HADITH COLLECTIONS (الكتب الستة — Arabic Only per user choice)
   ===================================================================== */

export const HADITH_COLLECTIONS: HadithCollectionMeta[] = [
  {
    slug: 'bukhari',
    editionAr: 'ara-bukhari',
    titleAr: 'صحيح البخاري',
    subtitleAr: 'الجامع المسند الصحيح المختصر — للإمام أبي عبد الله محمد بن إسماعيل البخاري رحمه الله، أصح كتب السنة النبوية.',
    accent: '#22c55e',
  },
  {
    slug: 'muslim',
    editionAr: 'ara-muslim',
    titleAr: 'صحيح مسلم',
    subtitleAr: 'المسند الصحيح المختصر — للإمام مسلم بن الحجاج النيسابوري رحمه الله، ثاني أصح كتب الحديث الشريف.',
    accent: '#10b981',
  },
  {
    slug: 'abudawud',
    editionAr: 'ara-abudawud',
    titleAr: 'سنن أبي داود',
    subtitleAr: 'للإمام أبي داود سليمان بن الأشعث السجستاني رحمه الله، من أهم كتب السنن وأحاديث الأحكام.',
    accent: '#d97706',
  },
  {
    slug: 'tirmidhi',
    editionAr: 'ara-tirmidhi',
    titleAr: 'جامع الترمذي',
    subtitleAr: 'الجامع الكبير — للإمام أبي عيسى محمد بن عيسى الترمذي رحمه الله، يضم نحو ٤٤٠٠ حديث مع بيان درجتها.',
    accent: '#84cc16',
  },
  {
    slug: 'nasai',
    editionAr: 'ara-nasai',
    titleAr: 'سنن النسائي',
    subtitleAr: 'المجتبى من السنن — للإمام أحمد بن شعيب النسائي رحمه الله، معروف بدقة شروطه في الرواة.',
    accent: '#38bdf8',
  },
  {
    slug: 'ibnmajah',
    editionAr: 'ara-ibnmajah',
    titleAr: 'سنن ابن ماجه',
    subtitleAr: 'للإمام محمد بن يزيد بن ماجه القزويني رحمه الله، سادس الكتب الستة في السنة النبوية.',
    accent: '#a78bfa',
  },
];

/** Exact normalized English -> authentic Arabic chapter titles across all 6 Kutub al-Sittah books. */
const SECTION_AR_MAP: Record<string, string> = {
  // Sahih al-Bukhari (1..97)
  revelation: 'بدء الوحي',
  belief: 'الإيمان',
  knowledge: 'العلم',
  "ablutions (wudu')": 'الوضوء',
  'bathing (ghusl)': 'الغسل',
  'menstrual periods': 'الحيض',
  'rubbing hands and feet with dust (tayammum)': 'التيمم',
  'prayers (salat)': 'الصلاة',
  'times of the prayers': 'مواقيت الصلاة',
  'call to prayers (adhaan)': 'الأذان',
  'friday prayer': 'الجمعة',
  'fear prayer': 'صلاة الخوف',
  'the two festivals (eids)': 'العيدين',
  'witr prayer': 'الوتر',
  'invoking allah for rain (istisqaa)': 'الاستسقاء',
  eclipses: 'الكسوف',
  "prostration during recital of qur'an": 'سجود القرآن',
  'shortening the prayers (at-taqseer)': 'التقصير',
  'prayer at night (tahajjud)': 'التهجد',
  'virtues of prayer at masjid makkah and madinah': 'فضل الصلاة في مسجد مكة والمدينة',
  'actions while praying': 'العمل في الصلاة',
  'forgetfulness in prayer': 'السهو',
  "funerals (al-janaa'iz)": 'الجنائز',
  'obligatory charity tax (zakat)': 'الزكاة',
  'hajj (pilgrimage)': 'الحج',
  '`umrah (minor pilgrimage)': 'العمرة',
  'pilgrims prevented from completing the pilgrimage': 'المحصر',
  'penalty of hunting while on pilgrimage': 'جزاء الصيد',
  'virtues of madinah': 'فضائل المدينة',
  fasting: 'الصوم',
  'praying at night in ramadaan (taraweeh)': 'صلاة التراويح',
  'virtues of the night of qadr': 'فضل ليلة القدر',
  "retiring to a mosque for remembrance of allah (i'tikaf)": 'الاعتكاف',
  'sales and trade': 'البيوع',
  'sales in which a price is paid for goods to be delivered later (as-salam)': 'السَّلَم',
  "shuf'a": 'الشُّفْعة',
  hiring: 'الإجارة',
  'transferance of a debt from one person to another (al-hawaala)': 'الحوالات',
  kafalah: 'الكفالة',
  'representation, authorization, business by proxy': 'الوكالة',
  agriculture: 'الحرث والمزارعة',
  'distribution of water': 'المساقاة والشرب',
  'loans, payment of loans, freezing of property, bankruptcy': 'الاستقراض وأداء الديون والحجر والتفليس',
  khusoomaat: 'الخصومات',
  'lost things picked up by someone (luqatah)': 'اللُّقطة',
  oppressions: 'المظالم والغصب',
  partnership: 'الشركة',
  mortgaging: 'الرهن',
  'manumission of slaves': 'العتق',
  makaatib: 'المكاتب',
  gifts: 'الهبة وفضلها',
  witnesses: 'الشهادات',
  peacemaking: 'الصلح',
  conditions: 'الشروط',
  'wills and testaments (wasaayaa)': 'الوصايا',
  'fighting for the cause of allah (jihaad)': 'الجهاد والسير',
  'one-fifth of booty to the cause of allah (khumus)': 'فرض الخمس',
  "jizyah and mawaada'ah": 'الجزية والموادعة',
  'beginning of creation': 'بدء الخلق',
  prophets: 'أحاديث الأنبياء',
  'virtues and merits of the prophet (pbuh) and his companions': 'المناقب',
  'companions of the prophet': 'فضائل أصحاب النبي ﷺ',
  'merits of the helpers in madinah (ansaar)': 'مناقب الأنصار',
  'military expeditions led by the prophet (pbuh) (al-maghaazi)': 'المغازي',
  "prophetic commentary on the qur'an (tafseer of the prophet (pbuh))": 'التفسير',
  "virtues of the qur'an": 'فضائل القرآن',
  'wedlock, marriage (nikaah)': 'النكاح',
  divorce: 'الطلاق',
  'supporting the family': 'النفقات',
  'food, meals': 'الأطعمة',
  'sacrifice on occasion of birth (`aqiqa)': 'العقيقة',
  'hunting, slaughtering': 'الذبائح والصيد',
  'al-adha festival sacrifice (adaahi)': 'الأضاحي',
  drinks: 'الأشربة',
  patients: 'المرضى',
  medicine: 'الطب',
  dress: 'اللباس',
  'good manners and form (al-adab)': 'الأدب',
  'asking permission': 'الاستئذان',
  invocations: 'الدعوات',
  'to make the heart tender (ar-riqaq)': 'الرقاق',
  'divine will (al-qadar)': 'القدر',
  'oaths and vows': 'الأيمان والنذور',
  'expiation for unfulfilled oaths': 'كفارات الأيمان',
  "laws of inheritance (al-faraa'id)": 'الفرائض',
  'limits and punishments set by allah (hudood)': 'الحدود',
  'blood money (ad-diyat)': 'الديات',
  apostates: 'استتابة المرتدين والمعاندين وقتالهم',
  '(statements made under) coercion': 'الإكراه',
  tricks: 'الحيل',
  'interpretation of dreams': 'التعبير',
  'afflictions and the end of the world': 'الفتن',
  'judgments (ahkaam)': 'الأحكام',
  wishes: 'التمني',
  'accepting information given by a truthful person': 'أخبار الآحاد',
  "holding fast to the qur'an and sunnah": 'الاعتصام بالكتاب والسنة',
  'oneness, uniqueness of allah (tawheed)': 'التوحيد',

  // Sahih Muslim (0..56)
  introduction: 'المقدمة',
  'the book of faith': 'الإيمان',
  'the book of purification': 'الطهارة',
  'the book of menstruation': 'الحيض',
  'the book of prayers': 'الصلاة',
  'the book of mosques and places of prayer': 'المساجد ومواضع الصلاة',
  'the book of prayer - travellers': 'صلاة المسافرين وقصرها',
  'the book of prayer - friday': 'الجمعة',
  'the book of prayer - two eids': 'صلاة العيدين',
  'the book of prayer - rain': 'صلاة الاستسقاء',
  'the book of prayer - eclipses': 'الكسوف',
  'the book of prayer - funerals': 'الجنائز',
  'the book of zakat': 'الزكاة',
  'the book of fasting': 'الصيام',
  "the book of i'tikaf": 'الاعتكاف',
  'the book of pilgrimage': 'الحج',
  'the book of marriage': 'النكاح',
  'the book of suckling': 'الرضاع',
  'the book of divorce': 'الطلاق',
  'the book of invoking curses': 'اللعان',
  'the book of emancipating slaves': 'العتق',
  'the book of transactions': 'البيوع',
  'the book of musaqah': 'المساقاة',
  'the book of the rules of inheritance': 'الفرائض',
  'the book of gifts': 'الهبات',
  'the book of wills': 'الوصية',
  'the book of vows': 'النذر',
  'the book of oaths': 'الأيمان',
  'the book of oaths, muharibin, qasas (retaliation), and diyat (blood money)': 'القسامة والمحاربين والقصاص والديات',
  'the book of legal punishments': 'الحدود',
  'the book of judicial decisions': 'الأقضية',
  'the book of lost property': 'اللُّقطة',
  'the book of jihad and expeditions': 'الجهاد والسير',
  'the book on government': 'الإمارة',
  'the book of hunting, slaughter, and what may be eaten': 'الصيد والذبائح وما يؤكل من الحيوان',
  'the book of sacrifices': 'الأضاحي',
  'the book of drinks': 'الأشربة',
  'the book of clothes and adornment': 'اللباس والزينة',
  'the book of manners and etiquette': 'الآداب',
  'the book of greetings': 'السلام',
  'the book concerning the use of correct words': 'الألفاظ من الأدب وغيرها',
  'the book of poetry': 'الشعر',
  'the book of dreams': 'الرؤيا',
  'the book of virtues': 'الفضائل',
  'the book of the merits of the companions': 'فضائل الصحابة رضي الله عنهم',
  'the book of virtue, enjoining good manners, and joining of the ties of kinship': 'البر والصلة والآداب',
  'the book of destiny': 'القدر',
  'the book of knowledge': 'العلم',
  'the book pertaining to the remembrance of allah, supplication, repentance and seeking forgiveness': 'الذكر والدعاء والتوبة والاستغفار',
  'the book of heart-melting traditions': 'الرقاق',
  'the book of repentance': 'التوبة',
  'characteristics of the hypocrites and rulings concerning them': 'صفات المنافقين وأحكامهم',
  'characteristics of the day of judgment, paradise, and hell': 'صفة القيامة والجنة والنار',
  'the book of paradise, its description, its bounties and its inhabitants': 'الجنة وصفة نعيمها وأهلها',
  'the book of tribulations and portents of the last hour': 'الفتن وأشراط الساعة',
  'the book of zuhd and softening of hearts': 'الزهد والرقائق',
  "the book of commentary on the qur'an": 'التفسير',

  // Sunan Abi Dawud (1..43)
  'purification (kitab al-taharah)': 'الطهارة',
  'prayer (kitab al-salat)': 'الصلاة',
  "the book of the prayer for rain (kitab al-istisqa')": 'الاستسقاء',
  'prayer (kitab al-salat): detailed rules of law about the prayer during journey': 'صلاة السفر',
  'prayer (kitab al-salat): voluntary prayers': 'التطوع',
  'prayer (kitab al-salat): detailed injunctions about ramadan': 'شهر رمضان',
  "prayer (kitab al-salat): prostration while reciting the qur'an": 'سجود القرآن',
  'prayer (kitab al-salat): detailed injunctions about witr': 'الوتر',
  'zakat (kitab al-zakat)': 'الزكاة',
  'the book of lost and found items': 'اللُّقطة',
  "the rites of hajj (kitab al-manasik wa'l-hajj)": 'المناسك',
  'marriage (kitab al-nikah)': 'النكاح',
  'divorce (kitab al-talaq)': 'الطلاق',
  'fasting (kitab al-siyam)': 'الصوم',
  'jihad (kitab al-jihad)': 'الجهاد',
  'sacrifice (kitab al-dahaya)': 'الضحايا',
  'game (kitab al-said)': 'الصيد',
  'wills (kitab al-wasaya)': 'الوصايا',
  "shares of inheritance (kitab al-fara'id)": 'الفرائض',
  "tribute, spoils, and rulership (kitab al-kharaj, wal-fai' wal-imarah)": 'الخراج والإمارة والفيء',
  "funerals (kitab al-jana'iz)": 'الجنائز',
  'oaths and vows (kitab al-aiman wa al-nudhur)': 'الأيمان والنذور',
  'commercial transactions (kitab al-buyu)': 'البيوع',
  'wages (kitab al-ijarah)': 'الإجارة',
  'the office of the judge (kitab al-aqdiyah)': 'الأقضية',
  'knowledge (kitab al-ilm)': 'العلم',
  'drinks (kitab al-ashribah)': 'الأشربة',
  "foods (kitab al-at'imah)": 'الأطعمة',
  'medicine (kitab al-tibb)': 'الطب',
  'divination and omens (kitab al-kahanah wa al-tatayyur)': 'الكهانة والتطير',
  'the book of manumission of slaves': 'العتق',
  "dialects and readings of the qur'an (kitab al-huruf wa al-qira'at)": 'الحروف والقراءات',
  'hot baths (kitab al-hammam)': 'الحمّام',
  'clothing (kitab al-libas)': 'اللباس',
  'combing the hair (kitab al-tarajjul)': 'الترجّل',
  'signet-rings (kitab al-khatam)': 'الخاتم',
  'trials and fierce battles (kitab al-fitan wa al-malahim)': 'الفتن والملاحم',
  'the promised deliverer (kitab al-mahdi)': 'المهدي',
  'battles (kitab al-malahim)': 'الملاحم',
  'prescribed punishments (kitab al-hudud)': 'الحدود',
  'types of blood-wit (kitab al-diyat)': 'الديات',
  'model behavior of the prophet (kitab al-sunnah)': 'السنة',
  'general behavior (kitab al-adab)': 'الأدب',

  // Jami' at-Tirmidhi (1..49)
  'the book on purification': 'الطهارة',
  'the book on salat (prayer)': 'الصلاة',
  'the book on al-witr': 'الوتر',
  'the book on the day of friday': 'الجمعة',
  'the book on the two eids': 'العيدين',
  'the book on traveling': 'السفر',
  'the book on zakat': 'الزكاة',
  'the book on fasting': 'الصوم',
  'the book on hajj': 'الحج',
  "the book on jana''iz (funerals)": 'الجنائز',
  'the book on marriage': 'النكاح',
  'the book on suckling': 'الرضاع',
  "the book on divorce and li'an": 'الطلاق واللعان',
  'the book on business': 'البيوع',
  'the chapters on judgements from the messenger of allah': 'الأحكام',
  'the book on blood money': 'الديات',
  'the book on legal punishments (al-hudud)': 'الحدود',
  'the book on hunting': 'الصيد',
  'the book on sacrifices': 'الأضاحي',
  'the book on vows and oaths': 'النذور والأيمان',
  'the book on military expeditions': 'السير',
  'the book on virtues of jihad': 'فضائل الجهاد',
  'the book on jihad': 'الجهاد',
  'the book on clothing': 'اللباس',
  'the book on food': 'الأطعمة',
  'the book on drinks': 'الأشربة',
  'chapters on righteousness and maintaining good relations with relatives': 'البر والصلة',
  'chapters on medicine': 'الطب',
  'chapters on inheritance': 'الفرائض',
  'chapters on wasaya (wills and testament)': 'الوصايا',
  "chapters on wala' and gifts": 'الولاء والهبة',
  'chapters on al-qadar': 'القدر',
  'chapters on al-fitan': 'الفتن',
  'chapters on dreams': 'الرؤيا',
  'chapters on witnesses': 'الشهادات',
  'chapters on zuhd': 'الزهد',
  "chapters on the description of the day of judgement, ar-riqaq, and al-wara'": 'صفة القيامة والرقائق والورع',
  'chapters on the description of paradise': 'صفة الجنة',
  'the book on the description of hellfire': 'صفة جهنم',
  'the book on faith': 'الإيمان',
  'chapters on knowledge': 'العلم',
  'chapters on seeking permission': 'الاستئذان والآداب',
  'chapters on manners': 'الأدب',
  'chapters on parables': 'الأمثال',
  "chapters on the virtues of the qur'an": 'فضائل القرآن',
  'chapters on recitation': 'القراءات',
  'chapters on tafsir': 'التفسير',
  'chapters on supplication': 'الدعوات',
  'chapters on virtues': 'المناقب',

  // Sunan an-Nasa'i (1..51)
  'the book of water': 'المياه',
  'the book of menstruation and istihadah': 'الحيض والاستحاضة',
  'the book of ghusl and tayammum': 'الغسل والتيمم',
  'the book of salah': 'الصلاة',
  'the book of the times (of prayer)': 'المواقيت',
  'the book of the adhan (the call to prayer)': 'الأذان',
  'the book of the masjids': 'المساجد',
  'the book of the qiblah': 'القبلة',
  'the book of leading the prayer (al-imamah)': 'الإمامة',
  'the book of the commencement of the prayer': 'الافتتاح',
  "the book of the at-tatbiq (clasping one's hands together)": 'التطبيق',
  'the book of forgetfulness (in prayer)': 'السهو',
  "the book of jumu'ah (friday prayer)": 'الجمعة',
  'the book of shortening the prayer when traveling': 'تقصير الصلاة في السفر',
  'the book of eclipses': 'الكسوف',
  "the book of praying for rain (al-istisqa')": 'الاستسقاء',
  'the book of the fear prayer': 'صلاة الخوف',
  "the book of the prayer for the two 'eids": 'صلاة العيدين',
  'the book of qiyam al-lail (the night prayer) and voluntary prayers during the day': 'قيام الليل وتطوع النهار',
  'the book of funerals': 'الجنائز',
  'the book of zakah': 'الزكاة',
  'the book of hajj': 'مناسك الحج',
  'the book of jihad': 'الجهاد',
  'the book of horses, races and shooting': 'الخيل والسبق والرمي',
  'the book of endowments': 'الإحباس',
  'the book of presents': 'النحل',
  'the book of ar-ruqba': 'الرُّقبى',
  "the book of 'umra": 'العُمرى',
  'the book of agriculture': 'المزارعة',
  'the book of the kind treatment of women': 'عشرة النساء',
  'the book of fighting [the prohibition of bloodshed]': 'تحريم الدم',
  "the book of distribution of al-fay'": 'قسم الفيء',
  "the book of al-bay'ah": 'البيعة',
  "the book of al-'aqiqah": 'العقيقة',
  "the book of al-fara' and al-'atirah": 'الفرع والعتيرة',
  'the book of hunting and slaughtering': 'الصيد والذبائح',
  'the book of ad-dahaya (sacrifices)': 'الضحايا',
  'the book of financial transactions': 'البيوع',
  'the book of oaths (qasamah), retaliation and blood money': 'القسامة والقود والديات',
  'the book of cutting off the hand of the thief': 'قطع السارق',
  'the book of faith and its signs': 'الإيمان وشرائعه',
  'the book of adornment': 'الزينة',
  'the book of the etiquette of judges': 'آداب القضاة',
  'the book of seeking refuge with allah': 'الاستعاذة',

  // Sunan Ibn Majah (0..37)
  'the book of the sunnah': 'السنة',
  'the book of purification and its sunnah': 'الطهارة وسننها',
  'the book of the prayer': 'الصلاة',
  'the book of the adhan and the sunnah regarding it': 'الأذان والسنة فيها',
  'the book on the mosques and the congregations': 'المساجد والجماعات',
  'establishing the prayer and the sunnah regarding them': 'إقامة الصلاة والسنة فيها',
  'chapters regarding funerals': 'الجنائز',
  'the chapters regarding zakat': 'الزكاة',
  'the chapters on marriage': 'النكاح',
  'the chapters on divorce': 'الطلاق',
  'the chapters on expiation': 'الكفارات',
  'the chapters on business transactions': 'التجارات',
  'the chapters on rulings': 'الأحكام',
  'the chapters on gifts': 'الهبات',
  'the chapters on charity': 'الصدقات',
  'the chapters on pawning': 'الرهون',
  'the chapters on pre-emption': 'الشُّفعة',
  'the chapters on lost property': 'اللُّقطة',
  'the chapters on manumission (of slaves)': 'العتق',
  'the chapters on legal punishments': 'الحدود',
  'the chapters on blood money': 'الديات',
  'the chapters on wills': 'الوصايا',
  'chapters on shares of inheritance': 'الفرائض',
  'the chapters on jihad': 'الجهاد',
  'chapters on hajj rituals': 'المناسك',
  'chapters on sacrifices': 'الأضاحي',
  'chapters on slaughtering': 'الذبائح',
  'chapters on hunting': 'الصيد',
  'chapters on food': 'الأطعمة',
  'chapters on drinks': 'الأشربة',
  'chapters on dress': 'اللباس',
  'etiquette': 'الأدب',
  'supplication': 'الدعاء',
  'tribulations': 'الفتن',
  'zuhd': 'الزهد',
};

function translateHadithSectionToArabic(secNum: number, englishName: string): string {
  const key = englishName.trim().toLowerCase().replace(/\s+/g, ' ');
  const mapped = SECTION_AR_MAP[key];
  if (mapped) return `كتاب ${mapped}`;
  return `الكتاب ${toArabicDigits(secNum)}`;
}

let hadithInfoPromise: Promise<Record<string, unknown>> | null = null;

async function getHadithGlobalInfo(): Promise<Record<string, unknown>> {
  if (!hadithInfoPromise) {
    hadithInfoPromise = fetch('https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/info.json')
      .then((r) => {
        if (!r.ok) throw new Error('تعذّر تحميل فهرس الكتب.');
        return r.json() as Promise<Record<string, unknown>>;
      })
      .catch((err) => {
        hadithInfoPromise = null;
        throw err;
      });
  }
  return hadithInfoPromise;
}

export async function fetchHadithSections(
  slug: HadithCollectionMeta['slug']
): Promise<HadithSectionMeta[]> {
  const info = await getHadithGlobalInfo();
  const book = info[slug] as
    | {
        metadata?: {
          sections?: Record<string, string>;
          section_details?: Record<string, { arabicnumber_first?: number; arabicnumber_last?: number; hadithnumber_first?: number; hadithnumber_last?: number }>;
        };
      }
    | undefined;

  const sections = book?.metadata?.sections ?? {};
  const details = book?.metadata?.section_details ?? {};
  const list: HadithSectionMeta[] = [];

  for (const [k, name] of Object.entries(sections)) {
    const num = Number(k);
    if (!Number.isFinite(num) || num <= 0 || !name) continue;
    const det = details[k];
    list.push({
      number: num,
      titleAr: translateHadithSectionToArabic(num, name),
      firstHadith: det?.arabicnumber_first ?? det?.hadithnumber_first ?? num,
      lastHadith: det?.arabicnumber_last ?? det?.hadithnumber_last ?? num,
    });
  }
  return list.sort((a, b) => a.number - b.number);
}

const HADITH_DIAC_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200E\u200F]/;
const HADITH_DIAC_GLOBAL_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200E\u200F]/g;
const AR_BASE_LETTER_RE = /[\u0621-\u064A]/;
const AR_DIAC_CHECK_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/;
const isArabicWordChar = (ch: string): boolean =>
  AR_BASE_LETTER_RE.test(ch) || AR_DIAC_CHECK_RE.test(ch);

const ISNAD_VERB_RE =
  /(?:^|[\s،,:\-ـ])(?:و?(?:حدث(?:نا|ني|تنا|تني|ه|هم|ها)(?:ه|ها)?|اخبر(?:نا|ني|تنا|تني|ه|هم|ها|ته)(?:ه|ها)?|انبا(?:نا|ني|ه|هم)(?:ه|ها)?|عن|عني)|سمع(?:ت|ا|وا)?)(?=\s)/g;

const PROPHET_END_FOLLOW_RE = /^(?:النبي|رسول\s+الله|نبي\s+الله)(?=$|[\s،,:\-ـ.])/;

const PROPHET_MATN_RE =
  /(?:^|[\s،,:\-ـ])((?:ان|عن|قال|قالت|سمعت|سمع|سالت|سال|كان|كانت|رايت|راى|اتى|جاء|سئل|نهى|امر|خطب|صلى|دخل|خرج|بعث|فرض|توضا|ذكرت|شبك)\s+(?:رسول\s+الله|النبي|نبي\s+الله)[\s،,:\-ـ]+صلى\s+الله\s+عليه\s+وسلم)/;

const STORY_START_RE =
  /(?:^|[\s،,:\-ـ])(?:(?:و|ف)?(?:قال|قالت|قالا|قالوا|يقول|تقول)\s+(?:لما|بينا|بينما|كنت|كنا|لقينا|ان|انه|انها|انهم|سالت|سال|سمعت|سمع|رايت|راى|جاء|جاءت|اتى|اتت|اقبل|اقبلت|خرج|دخل|صليت|توضات|استحييت|شهدت|اتينا|كان|كانت)(?=[\s،,])|(?:سالت|سال|يسال|تسال|شهدت|اتينا|رايت|انه[،,]?\s+(?:سال|راى|توضا|صلى|سلم|كان|دخل|خرج|سمع)|انها[،,]?\s+(?:سالت|رات|كانت|اغتسلت|استعارت|اخبرته)|انهم[،,]?\s+(?:خرجوا|كانوا|صلوا|اتوا)|انه\s+سمع\s+(?:النبي|رسول)|انها\s+سمعت\s+(?:النبي|رسول)|انه\s+شهد|ان\s+رجلا[،,]?\s+(?:ساله?|اتى|جاء)|ان\s+امراة[،,]?\s+(?:سالت|اتت|جاءت)|جاء\s+رجل|اتى\s+رجل|كنا\s+مع|كنت\s+مع|خرج\s+النبي|دخل\s+النبي|امر\s+عمار)(?=[\s،,]))/;

const QALA_OPENED_MATN_RE =
  /(?:^|[\s،,:\-ـ])(?:و|ف)?(?:قالوا|قالا|قالت|قال|يقول|تقول)[،,:\s]*\s+(?!و?(?:حدث|اخبر|انبا|سمع|عن\s|عني\s|قال))\S+/;

const COMPANION_CONTEXT_RE =
  /(?:^|[\s،,:\-ـ])((?:سالت|سالته|سالتها|شهدت|اتينا|حين|انه[،,]?\s+(?:سال|راى|توضا|صلى|سلم|كان|دخل|خرج)|انها[،,]?\s+(?:سالت|رات|كانت|اغتسلت|استعارت|اخبرته)|انهم[،,]?\s+(?:خرجوا|كانوا|صلوا|اتوا)|جاء\s+رجل|اتى\s+رجل|كنا\s+مع|كنت\s+مع|خرج\s+النبي|دخل\s+النبي|سمع\s+النبي|سمع\s+رسول\s+الله)(?=[\s،,]))/;

const MATN_AFTER_NARR_RE =
  /(?:(?:^|[\s،,:\-ـ])(?:و|ف)?(?:قالوا|قالا|قالت|قال|يقول|تقول)[،,:]?\s+|(?:^|[\s،,:\-ـ])((?:ان|انه|انها|انهم|انهما)(?=[\s،,]+)))/g;

const FOLLOW_BY_TRANSMISSION_RE =
  /^\s*[,،:\-ـ]*\s*(?:و?\s*)?(?:حدث(?:نا|ني|تنا|تني|ه|هم)(?:ه|ها)?|اخبر(?:نا|ني|تنا|تني|ه|هم|ته)(?:ه|ها)?|انبا(?:نا|ني|ه)(?:ه|ها)?|سمع(?:ت|ا|وا)?|عن)\s+(?!النبي(?=$|[\s،,:\-ـ.])|رسول\s+الله(?=$|[\s،,:\-ـ.])|نبي\s+الله(?=$|[\s،,:\-ـ.]))/;

function stripHadithForAnalysis(s: string): string {
  return s
    .replace(HADITH_DIAC_GLOBAL_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits an authentic Arabic Hadith verbatim into its chain of narrators (الإسناد)
 * and the main Hadith text (المتن) WITHOUT altering or removing a single Arabic letter.
 */
export function splitHadithIsnadAndMatn(rawText: string): { isnad: string | null; matn: string } {
  const raw = rawText.trim();
  if (!raw) return { isnad: null, matn: '' };

  const cleanChars: string[] = [];
  const idxMap: number[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (HADITH_DIAC_RE.test(ch)) continue;
    cleanChars.push(ch === 'أ' || ch === 'إ' || ch === 'آ' || ch === 'ٱ' ? 'ا' : ch);
    idxMap.push(i);
  }
  const clean = cleanChars.join('');
  if (clean.length < 40) return { isnad: null, matn: raw };

  ISNAD_VERB_RE.lastIndex = 0;
  const firstMatch = ISNAD_VERB_RE.exec(clean.slice(0, 95));
  if (!firstMatch) return { isnad: null, matn: raw };

  let lastVerbEnd = firstMatch.index + firstMatch[0].length;
  ISNAD_VERB_RE.lastIndex = lastVerbEnd;
  let m: RegExpExecArray | null;
  while ((m = ISNAD_VERB_RE.exec(clean)) !== null) {
    const gap = m.index - lastVerbEnd;
    if (gap > 260) break;
    const between = clean.slice(lastVerbEnd, m.index);
    if (between.includes('"') || between.includes('.') || between.includes('{')) break;
    if (
      between.includes('صلى الله عليه وسلم') &&
      !/(?:صاحب|زوج|مولاة|مولى|بنت|ابن)\s+النبي\s+صلى الله عليه وسلم\s*$/.test(between.trim())
    ) {
      break;
    }
    if (PROPHET_MATN_RE.test(between)) break;
    if (STORY_START_RE.test(between)) break;
    if (QALA_OPENED_MATN_RE.test(between)) break;
    if (gap > 95 && !/(?:قال|قالا|قالوا|قالت|ح|جميعا|كلاهما|كلهم)\s*[،,\-ـ]*\s*$/.test(between)) {
      break;
    }
    const after = clean.slice(m.index + m[0].length, m.index + m[0].length + 28).trim();
    if (PROPHET_END_FOLLOW_RE.test(after)) {
      break;
    }
    lastVerbEnd = m.index + m[0].length;
  }

  const windowEnd = Math.min(clean.length, lastVerbEnd + 180);
  const windowStr = clean.slice(lastVerbEnd, windowEnd);
  const qRel = windowStr.indexOf('"');
  const qPos = qRel !== -1 ? lastVerbEnd + qRel : -1;

  let splitClean: number | null = null;

  // Priority 0: Companion question / narrative context starter right after the final narrator
  const cm = COMPANION_CONTEXT_RE.exec(windowStr);
  const compCand = cm ? lastVerbEnd + cm.index + cm[0].indexOf(cm[1]) : null;

  // Priority 1: Direct Prophetic attribution right after the final narrator
  const pm = PROPHET_MATN_RE.exec(windowStr);
  const prophetCand = pm ? lastVerbEnd + pm.index + pm[0].indexOf(pm[1]) : null;

  if (compCand !== null && (prophetCand === null || compCand <= prophetCand) && (qPos === -1 || compCand < qPos)) {
    splitClean = compCand;
  } else if (prophetCand !== null && (qPos === -1 || prophetCand < qPos)) {
    splitClean = prophetCand;
  }

  // Priority 2: Narrative opening right after the final narrator's 'قال / قالت / يقول' or before 'أن ...'
  if (splitClean === null) {
    MATN_AFTER_NARR_RE.lastIndex = 0;
    let nm: RegExpExecArray | null;
    while ((nm = MATN_AFTER_NARR_RE.exec(windowStr)) !== null) {
      const cand =
        nm[1] !== undefined
          ? lastVerbEnd + nm.index + nm[0].indexOf(nm[1])
          : lastVerbEnd + nm.index + nm[0].length;
      const afterCand = clean.slice(cand, cand + 55);
      // Never split at قال / أن when it is followed by another narrator transmission verb
      if (FOLLOW_BY_TRANSMISSION_RE.test(afterCand)) {
        continue;
      }
      splitClean = qPos !== -1 && qPos < cand ? qPos : cand;
      break;
    }
    if (splitClean === null && qPos !== -1) {
      splitClean = qPos;
    }
  }

  if (splitClean === null || splitClean >= idxMap.length) {
    return { isnad: null, matn: raw };
  }

  let rawIdx = idxMap[splitClean];
  // Step back past directional marks (\u200E / \u200F) so quotes like ‏"‏ stay intact in matn
  while (rawIdx > 0 && /[\u200E\u200F]/.test(raw[rawIdx - 1])) {
    rawIdx -= 1;
  }

  // Hard safety guard: never split inside an Arabic word and require whitespace boundary for lossless join
  if (rawIdx <= 0 || isArabicWordChar(raw[rawIdx - 1]) || !/\s/.test(raw[rawIdx - 1])) {
    return { isnad: null, matn: raw };
  }

  const isnad = raw.slice(0, rawIdx).trim();
  const matn = raw.slice(rawIdx).trim();
  if (isnad.length < 16 || matn.length < 12) {
    return { isnad: null, matn: raw };
  }
  return { isnad, matn };
}

const CROSS_REF_PHRASE_RE =
  /(?:^|\s)(?:بمثله|مثله|نحوه|بنحوه|بهذا الاسناد|في هذا الاسناد|باسناده|باسنادهما|باسنادهم|بهذا الحديث|بمثل هذا الحديث|مثل هذا الحديث|نحو هذا الحديث|بنحو هذا الحديث|مثل حديث|نحو حديث|بنحو حديث|بنحو حديثهم|مثل حديثهم|مثل ذلك|بمعناه|بذلك|بهذا|وساق الحديث|فذكر الحديث|وذكر الحديث)(?=\s|$)/;

const CHAIN_START_MATN_RE =
  /^(?:و\s*)?(?:قال\s+\S+\s+)?(?:و\s*)?(?:حدث(?:نا|ني|تنا|تني)(?:ه|ها)?|اخبر(?:نا|ني|تنا|تني)(?:ه|ها)?|انبا(?:نا|ني)(?:ه|ها)?)\s+(?!رسول\s+الله|النبي|نبي\s+الله)/;

/**
 * Returns true when an API entry is purely a chain-of-narrators cross-reference stub
 * (e.g. "وحدثني فلان... بهذا الإسناد مثله") with NO standalone prophetic Matn.
 */
export function isChainOnlyCrossRefHadith(rawText: string): boolean {
  const raw = rawText.trim();
  if (!raw) return true;

  const { isnad, matn } = splitHadithIsnadAndMatn(raw);
  const cleanMatn = stripHadithForAnalysis(matn);

  const strippedMatn = cleanMatn
    .replace(/صلى الله عليه وسلم|رضى? الله عن(?:ه|ها|هما|هم)|عليه السلام/g, ' ')
    .replace(/[.,،؛:ـ\-"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const quoteMatches = cleanMatn.match(/"([^"]+)"/g) ?? [];
  const hasSubstantialQuote = quoteMatches.some((q) => q.replace(/["\s.،]/g, '').length >= 12);

  // If the Matn still begins with a narrator transmission verb and ends as a cross-ref without quotes
  if (
    CHAIN_START_MATN_RE.test(cleanMatn) &&
    !hasSubstantialQuote &&
    /(?:بمثله|مثله|نحوه|بنحوه|بهذا الاسناد|باسناده|بذلك|بهذا|مثل ذلك|بمعناه|مثل حديث|نحو حديث|بنحو حديثهم|وساق الحديث|فذكر الحديث|سواء)[.،؛\s]*$/.test(
      cleanMatn
    )
  ) {
    return true;
  }

  const crossRefMatch = CROSS_REF_PHRASE_RE.exec(strippedMatn);
  if (!crossRefMatch) {
    return false;
  }

  // Case 1: Split succeeded, and Matn itself begins with "بهذا الإسناد ..." without full prophetic text
  if (
    isnad !== null &&
    /^(?:بهذا الاسناد|في هذا الاسناد|باسناده|باسنادهما)(?:\s|$)/.test(strippedMatn) &&
    (!hasSubstantialQuote ||
      /^(?:بهذا الاسناد|في هذا الاسناد|باسناده|باسنادهما)\s+(?:مثله|بمثله|نحوه|بنحوه)\b/.test(strippedMatn))
  ) {
    return true;
  }

  // Case 2: Split returned isnad === null (e.g. chain ends with "بهذا الإسناد مثله" + optional editorial note)
  if (isnad === null && CHAIN_START_MATN_RE.test(cleanMatn)) {
    const afterCrossRef = strippedMatn.slice(crossRefMatch.index + crossRefMatch[0].length).trim();
    if (
      !hasSubstantialQuote &&
      (afterCrossRef.length < 180 ||
        /^(?:غير ان|الا ان|ولم يذكر|وليس في|وفي حديث|وزاد|وهذا اصح)/.test(afterCrossRef))
    ) {
      return true;
    }
  }

  if (hasSubstantialQuote) {
    return false;
  }

  // Case 3: Split succeeded, check if meaningful prophetic text precedes the cross-reference marker
  if (isnad !== null) {
    const preCross = strippedMatn.slice(0, crossRefMatch.index).trim();
    const preClean = preCross
      .replace(
        /^(?:(?:و|ف)?(?:قال|قالت|سئل|سمعت|سمع|عن|ان|انه|انها)\s+)?(?:رسول الله|النبي|نبي الله)?\s*(?:يقول|تقول|قال|قالت)?\s*/g,
        ''
      )
      .trim();

    if (preClean.length < 22) {
      return true;
    }
  }

  return false;
}

function classifySingleGrade(rawInput: string): { gradeAr?: string; gradeTone?: 'sahih' | 'hasan' | 'daif' } {
  const raw = rawInput.toLowerCase().trim();
  if (!raw || raw === '-') return {};

  if (/\b(?:mawdu|fabricated)\b/.test(raw)) {
    return { gradeAr: 'موضوع', gradeTone: 'daif' };
  }
  if (/\bmunkar\b/.test(raw)) {
    return { gradeAr: 'منكر', gradeTone: 'daif' };
  }
  if (/\b(?:shadh|shaadh)\b/.test(raw)) {
    return { gradeAr: 'شاذ', gradeTone: 'daif' };
  }
  if (/\bmursal\b/.test(raw)) {
    return { gradeAr: 'مرسل', gradeTone: 'daif' };
  }
  if (/\b(?:very daif|daif jiddan)\b/.test(raw)) {
    return { gradeAr: 'ضعيف جداً', gradeTone: 'daif' };
  }
  if (/\bdaif\b/.test(raw) || /\bweak\b/.test(raw)) {
    return { gradeAr: 'ضعيف', gradeTone: 'daif' };
  }
  if (/\bhasan\s+sahih\b(?!\s+(?:bukhari|muslim))/.test(raw)) {
    return { gradeAr: 'حسن صحيح', gradeTone: 'sahih' };
  }
  if (/\b(?:isnaad\s+sahih|isnad\s+sahih|sanad\s+sahih|sahih\s+isnaad|sahih\s+isnad)\b/.test(raw)) {
    return { gradeAr: 'إسناده صحيح', gradeTone: 'sahih' };
  }
  if (/\b(?:isnaad\s+hasan|isnad\s+hasan|sanad\s+hasan|hasan\s+isnaad|hasan\s+isnad)\b/.test(raw)) {
    return { gradeAr: 'إسناده حسن', gradeTone: 'hasan' };
  }
  if (/\bsahih\s+lighairihi\b/.test(raw)) {
    return { gradeAr: 'صحيح لغيره', gradeTone: 'sahih' };
  }
  if (/\bhasan\s+lighairihi\b/.test(raw)) {
    return { gradeAr: 'حسن لغيره', gradeTone: 'hasan' };
  }
  if (/\bsahih\b/.test(raw)) {
    return { gradeAr: 'صحيح', gradeTone: 'sahih' };
  }
  if (/\bhasan\b/.test(raw)) {
    return { gradeAr: 'حسن', gradeTone: 'hasan' };
  }
  return {};
}

export function mapHadithGradeAr(
  editionAr: string,
  grades?: Array<{ name?: string; grade?: string }>
): { gradeAr?: string; gradeTone?: 'sahih' | 'hasan' | 'daif' } {
  if (editionAr === 'ara-bukhari' || editionAr === 'ara-muslim') {
    return { gradeAr: 'صحيح', gradeTone: 'sahih' };
  }
  const ordered = [
    ...(grades?.filter((g) => /albani/i.test(g.name ?? '')) ?? []),
    ...(grades?.filter((g) => /arnaut|shakir|zubair/i.test(g.name ?? '')) ?? []),
    ...(grades ?? []),
  ];
  for (const g of ordered) {
    const classified = classifySingleGrade(g.grade ?? '');
    if (classified.gradeTone) return classified;
  }
  const firstNonEmpty = ordered.find((g) => (g.grade ?? '').trim() && (g.grade ?? '').trim() !== '-')?.grade?.toLowerCase().trim() ?? '';
  if (/\bmaqtu\b/.test(firstNonEmpty)) {
    return { gradeAr: 'مقطوع' };
  }
  if (/\b(?:mauquf|mawquf|muquf)\b/.test(firstNonEmpty)) {
    return { gradeAr: 'موقوف' };
  }
  return {};
}

const hadithSectionCache = new Map<string, ArabicHadithItem[]>();

export async function fetchHadithSectionArabic(
  editionAr: string,
  sectionNum: number
): Promise<ArabicHadithItem[]> {
  const key = `${editionAr}:${sectionNum}`;
  const cached = hadithSectionCache.get(key);
  if (cached) return cached;

  const urls = [
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${editionAr}/sections/${sectionNum}.json`,
    `https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions/${editionAr}/sections/${sectionNum}.min.json`,
    `https://raw.githubusercontent.com/fawazahmed0/hadith-api/1/editions/${editionAr}/sections/${sectionNum}.json`,
  ];

  let res: Response | null = null;
  for (const url of urls) {
    try {
      const candidate = await fetch(url);
      if (candidate.ok) {
        res = candidate;
        break;
      }
    } catch {
      // try next mirror
    }
  }
  if (!res || !res.ok) {
    throw new Error('تعذّر تحميل أحاديث هذا الباب حالياً.');
  }

  const json = (await res.json()) as {
    hadiths?: Array<{
      hadithnumber?: number;
      arabicnumber?: number;
      text?: string;
      grades?: Array<{ name?: string; grade?: string }>;
    }>;
  };
  const items: ArabicHadithItem[] = (json.hadiths ?? [])
    .filter((h) => typeof h.text === 'string' && h.text.trim().length > 0)
    .filter((h) => !isChainOnlyCrossRefHadith(h.text ?? ''))
    .map((h, i) => {
      const { gradeAr, gradeTone } = mapHadithGradeAr(editionAr, h.grades);
      return {
        hadithNumber: h.hadithnumber ?? i + 1,
        arabicNumber: h.arabicnumber ?? h.hadithnumber ?? i + 1,
        text: (h.text ?? '').trim(),
        gradeAr,
        gradeTone,
      };
    });
  hadithSectionCache.set(key, items);
  return items;
}

/* =====================================================================
   AUTHENTIC ARABIC AZKAR (أذكار المسلم اليومية)
   ===================================================================== */

export const AZKAR_CATEGORIES: AzkarCategory[] = [
  {
    id: 'morning',
    titleAr: 'أذكار الصباح',
    subtitleAr: 'بعد صلاة الفجر حتى طلوع الشمس',
    items: [
      {
        id: 'm-kursi',
        textAr:
          'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
        targetCount: 1,
        noteAr: 'آية الكرسي — من قرأها حين يصبح أجير من الجن حتى يمسي',
      },
      {
        id: 'm-ikhlas',
        textAr:
          'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ ۝ لَمْ يَلِدْ وَلَمْ يُولَدْ ۝ وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ',
        targetCount: 3,
        noteAr: 'سورة الإخلاص (٣ مرات)',
      },
      {
        id: 'm-falaq',
        textAr:
          'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ۝ مِن شَرِّ مَا خَلَقَ ۝ وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ ۝ وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ۝ وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ',
        targetCount: 3,
        noteAr: 'سورة الفلق (٣ مرات)',
      },
      {
        id: 'm-nas',
        textAr:
          'قُلْ أَعُوذُ بِرَبِّ النَّاسِ ۝ مَلِكِ النَّاسِ ۝ إِلَٰهِ النَّاسِ ۝ مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ۝ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ۝ مِنَ الْجِنَّةِ وَالنَّاسِ',
        targetCount: 3,
        noteAr: 'سورة الناس (٣ مرات)',
      },
      {
        id: 'm-sayyid',
        textAr:
          'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
        targetCount: 1,
        noteAr: 'سيد الاستغفار',
      },
      {
        id: 'm-bismillah',
        textAr:
          'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
        targetCount: 3,
        noteAr: 'لم يضره شيء (٣ مرات)',
      },
      {
        id: 'm-radiytu',
        textAr: 'رَضِيتُ بِاللَّهِ رَبًّا، وَبِالْإِسْلَامِ دِينًا، وَبِمُحَمَّدٍ صَلَّى اللَّهُ عَلَيْهِ وَسَلَّمَ نَبِيًّا',
        targetCount: 3,
      },
      {
        id: 'm-subhan',
        textAr: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ',
        targetCount: 100,
        noteAr: 'حُطّت خطاياه وإن كانت مثل زبد البحر',
      },
    ],
  },
  {
    id: 'evening',
    titleAr: 'أذكار المساء',
    subtitleAr: 'من العصر حتى الليل',
    items: [
      {
        id: 'e-amsayna',
        textAr:
          'أَمْسَيْنَا وَأَمْسَى الْمُلْكُ لِلَّهِ، وَالْحَمْدُ لِلَّهِ، لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        targetCount: 1,
      },
      {
        id: 'e-kalimat',
        textAr: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّاتِ مِنْ شَرِّ مَا خَلَقَ',
        targetCount: 3,
        noteAr: '٣ مرات في المساء',
      },
      {
        id: 'e-bismillah',
        textAr:
          'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
        targetCount: 3,
      },
      {
        id: 'e-sayyid',
        textAr:
          'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَٰهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
        targetCount: 1,
        noteAr: 'سيد الاستغفار',
      },
      {
        id: 'e-hasbi',
        textAr: 'حَسْبِيَ اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ',
        targetCount: 7,
        noteAr: 'كفاه الله ما أهمه (٧ مرات)',
      },
    ],
  },
  {
    id: 'after-prayer',
    titleAr: 'أذكار بعد الصلاة',
    subtitleAr: 'عقب السلام من الصلوات المفروضة',
    items: [
      {
        id: 'p-istighfar',
        textAr: 'أَسْتَغْفِرُ اللَّهَ',
        targetCount: 3,
      },
      {
        id: 'p-salam',
        textAr: 'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ، تَبَارَكْتَ يَا ذَا الْجَلَالِ وَالْإِكْرَامِ',
        targetCount: 1,
      },
      {
        id: 'p-subhan',
        textAr: 'سُبْحَانَ اللَّهِ',
        targetCount: 33,
      },
      {
        id: 'p-hamd',
        textAr: 'الْحَمْدُ لِلَّهِ',
        targetCount: 33,
      },
      {
        id: 'p-akbar',
        textAr: 'اللَّهُ أَكْبَرُ',
        targetCount: 33,
      },
      {
        id: 'p-tahlil',
        textAr: 'لَا إِلَٰهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ',
        targetCount: 1,
        noteAr: 'تمام المائة',
      },
    ],
  },
  {
    id: 'sleep',
    titleAr: 'أذكار النوم',
    subtitleAr: 'قبل النوم على طهارة',
    items: [
      {
        id: 's-bismika',
        textAr: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
        targetCount: 1,
      },
      {
        id: 's-subhan',
        textAr: 'سُبْحَانَ اللَّهِ (٣٣) · الْحَمْدُ لِلَّهِ (٣٣) · اللَّهُ أَكْبَرُ (٣٤)',
        targetCount: 1,
        noteAr: 'وصية النبي ﷺ لفاطمة وعلي رضي الله عنهما',
      },
      {
        id: 's-baqarah-end',
        textAr: 'قراءة آخر آيتين من سورة البقرة (آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ...)',
        targetCount: 1,
        noteAr: 'من قرأهما في ليلة كفتاه',
      },
    ],
  },
];

const DEFAULT_HISN_SOURCE = 'كتاب حصن المسلم — الشيخ سعيد بن علي بن وهف القحطاني';

const HISN_CATEGORY_SUBTITLES: Record<string, string> = {
  morning: 'بعد صلاة الفجر حتى طلوع الشمس',
  evening: 'من العصر حتى الليل',
  'after-prayer': 'عقب السلام من الصلوات المفروضة',
  sleep: 'قبل النوم على طهارة',
  waking: 'عند الاستيقاظ من النوم',
  mosque: 'أدعية الذهاب والدخول والخروج وتفريج الكرب',
};

export interface HisnAzkarDataset {
  source: string;
  categories: AzkarCategory[];
}

let hisnAzkarCache: HisnAzkarDataset | null = null;
let hisnAzkarInFlight: Promise<HisnAzkarDataset> | null = null;

function getAssetBaseUrl(): string {
  const envBase = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL;
  return envBase || '/';
}

/**
 * Loads the verified Hisn al-Muslim Azkar dataset from `public/data/hisn_azkar.json`
 * once (module-level cache), falling back to built-in `AZKAR_CATEGORIES` if fetch fails.
 */
export async function fetchHisnAzkarCategories(): Promise<HisnAzkarDataset> {
  if (hisnAzkarCache) return hisnAzkarCache;
  if (hisnAzkarInFlight) return hisnAzkarInFlight;

  hisnAzkarInFlight = (async () => {
    try {
      const res = await fetch(`${getAssetBaseUrl()}data/hisn_azkar.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        source?: string;
        categories?: Array<{
          id?: string;
          labelAr?: string;
          subtitleAr?: string;
          items?: Array<{
            id?: string;
            arabic?: string;
            targetCount?: number;
            source?: string;
          }>;
        }>;
      };

      const categories: AzkarCategory[] = (json.categories ?? [])
        .filter((cat) => typeof cat.id === 'string' && Array.isArray(cat.items) && cat.items.length > 0)
        .map((cat) => {
          const id = (cat.id as string).trim();
          return {
            id,
            titleAr: cat.labelAr?.trim() || id,
            subtitleAr: cat.subtitleAr?.trim() || HISN_CATEGORY_SUBTITLES[id] || 'من أذكار حصن المسلم',
            items: (cat.items ?? [])
              .filter(
                (item) =>
                  typeof item.id === 'string' &&
                  typeof item.arabic === 'string' &&
                  item.arabic.trim().length > 0
              )
              .map((item) => ({
                id: (item.id as string).trim(),
                textAr: (item.arabic as string).trim(),
                targetCount: Math.max(1, Number(item.targetCount) || 1),
                noteAr: item.source?.trim() || undefined,
              })),
          };
        })
        .filter((cat) => cat.items.length > 0);

      if (categories.length > 0) {
        hisnAzkarCache = {
          source: json.source?.trim() || DEFAULT_HISN_SOURCE,
          categories,
        };
        return hisnAzkarCache;
      }
    } catch {
      // Fallback to built-in AZKAR_CATEGORIES
    } finally {
      hisnAzkarInFlight = null;
    }

    return {
      source: DEFAULT_HISN_SOURCE,
      categories: AZKAR_CATEGORIES,
    };
  })();

  return hisnAzkarInFlight;
}

/* =====================================================================
   VERIFIED SCHOLARLY HADITH WISDOM (موسوعة الأحاديث النبوية — HadeethEnc)
   ===================================================================== */

export interface HadeethEncIndexEntry {
  id: string;
  title: string;
  normTitle: string;
  tokens: string[];
}

export interface HadeethEncMatch {
  id: string;
  title: string;
  score: number;
}

export type HadithWisdomResult =
  | {
      matched: true;
      id: string;
      title: string;
      hints: string[];
      explanation: string;
      sourceLabel: string;
      sourceUrl: string;
    }
  | {
      matched: false;
      dorarSearchUrl: string;
    };

const ARABIC_HADITH_STOP_WORDS = new Set(
  [
    'في',
    'من',
    'على',
    'عن',
    'ان',
    'قال',
    'صلى',
    'الله',
    'عليه',
    'وسلم',
    'رضي',
    'عنه',
    'عنها',
    'عنهم',
    'كان',
    'اذا',
    'ما',
    'لا',
    'الى',
    'هو',
    'هي',
    'انما',
    'ثم',
    'او',
    'يا',
    'كل',
    'بين',
    'عند',
    'بعد',
    'قبل',
    'حتى',
    'هذا',
    'هذه',
    'التي',
    'الذي',
  ].map((w) => normalizeArabicForMatch(w))
);

function extractHadithContentTokens(normalizedText: string): string[] {
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const word of normalizedText.split(' ')) {
    if (word.length < 2) continue;
    if (ARABIC_HADITH_STOP_WORDS.has(word)) continue;
    if (!seen.has(word)) {
      seen.add(word);
      tokens.push(word);
    }
  }
  return tokens;
}

export function buildHadeethEncIndex(raw: Array<[string, string]>): HadeethEncIndexEntry[] {
  const entries: HadeethEncIndexEntry[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const id = String(row[0] ?? '').trim();
    const title = String(row[1] ?? '').trim();
    if (!id || !title) continue;
    const normTitle = normalizeArabicForMatch(title);
    if (!normTitle) continue;
    entries.push({
      id,
      title,
      normTitle,
      tokens: extractHadithContentTokens(normTitle),
    });
  }
  return entries;
}

let hadeethEncIndexCache: HadeethEncIndexEntry[] | null = null;
let hadeethEncIndexInFlight: Promise<HadeethEncIndexEntry[]> | null = null;

/**
 * Lazily fetches `public/data/hadeethenc_index.json` once and pre-computes
 * normalized titles & content tokens for high-precision Arabic Matn matching.
 */
export async function loadHadeethEncIndex(): Promise<HadeethEncIndexEntry[]> {
  if (hadeethEncIndexCache) return hadeethEncIndexCache;
  if (hadeethEncIndexInFlight) return hadeethEncIndexInFlight;

  hadeethEncIndexInFlight = (async () => {
    try {
      const res = await fetch(`${getAssetBaseUrl()}data/hadeethenc_index.json`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const raw = (await res.json()) as Array<[string, string]>;
      const built = buildHadeethEncIndex(Array.isArray(raw) ? raw : []);
      hadeethEncIndexCache = built;
      return built;
    } catch {
      return [];
    } finally {
      hadeethEncIndexInFlight = null;
    }
  })();

  return hadeethEncIndexInFlight;
}

/**
 * Pure synchronous matcher against a pre-built HadeethEnc index.
 * Requires either:
 *  - Exact normalized substring match of >= 18 chars (title inside matn, or matn inside title with >= 2 content tokens), OR
 *  - High-precision content-token containment >= 0.72 with at least 3 matched meaningful tokens.
 */
export function matchHadeethEncEntries(
  matnArabic: string,
  entries: HadeethEncIndexEntry[]
): HadeethEncMatch | null {
  const normMatn = normalizeArabicForMatch(matnArabic);
  if (normMatn.length < 10 || entries.length === 0) return null;

  const matnTokens = extractHadithContentTokens(normMatn);
  if (matnTokens.length < 2) return null;
  const matnTokenSet = new Set(matnTokens);

  let best: HadeethEncMatch | null = null;

  for (const entry of entries) {
    let score = 0;

    // Strongest signal: exact normalized HadeethEnc title appears verbatim inside the Matn
    if (entry.normTitle.length >= 18 && normMatn.includes(entry.normTitle)) {
      score = 1000 + entry.normTitle.length;
    } else if (normMatn.length >= 18 && entry.normTitle.includes(normMatn)) {
      // Also handle short famous Matn openings (e.g. "إنما الأعمال بالنيات")
      score = 900 + normMatn.length;
    }

    // Secondary high-precision signal: content-token containment >= 0.72 with >= 3 meaningful tokens
    if (entry.tokens.length >= 3) {
      let matched = 0;
      for (const tok of entry.tokens) {
        if (matnTokenSet.has(tok)) matched += 1;
      }
      const containment = matched / entry.tokens.length;
      if (matched >= 3 && containment >= 0.72) {
        const tokenScore = containment * 500 + matched * 15;
        if (tokenScore > score) {
          score = tokenScore;
        }
      }
    }

    if (score > 0 && (!best || score > best.score)) {
      best = { id: entry.id, title: entry.title, score };
    }
  }

  return best;
}

/**
 * High-precision Arabic Matn matcher against the verified HadeethEnc index.
 */
export async function findHadeethEncMatch(
  matnArabic: string,
  preloadedEntries?: HadeethEncIndexEntry[]
): Promise<HadeethEncMatch | null> {
  const entries = preloadedEntries ?? (await loadHadeethEncIndex());
  return matchHadeethEncEntries(matnArabic, entries);
}

function buildDorarSearchUrl(matnArabic: string): string {
  const normalized = normalizeArabicForMatch(matnArabic);
  const words = normalized.split(' ').filter(Boolean);
  const shortQuery = words.slice(0, 9).join(' ') || matnArabic.trim().slice(0, 64);
  return `https://dorar.net/hadith/search?q=${encodeURIComponent(shortQuery)}`;
}

const hadithWisdomCache = new Map<string, Extract<HadithWisdomResult, { matched: true }>>();

/**
 * Fetches verified scholarly commentary (الشرح الميسّر) and benefits (الحكمة والفوائد)
 * from HadeethEnc.com for a matched Arabic Hadith Matn.
 * NEVER fabricates or generates commentary — returns a Dorar.net search link if unmatched.
 */
export async function fetchHadithWisdom(matnArabic: string): Promise<HadithWisdomResult> {
  const dorarSearchUrl = buildDorarSearchUrl(matnArabic);
  const match = await findHadeethEncMatch(matnArabic);
  if (!match) {
    return { matched: false, dorarSearchUrl };
  }

  const cached = hadithWisdomCache.get(match.id);
  if (cached) return cached;

  try {
    const res = await fetch(
      `https://hadeethenc.com/api/v1/hadeeths/one/?language=ar&id=${encodeURIComponent(match.id)}`
    );
    if (!res.ok) {
      return { matched: false, dorarSearchUrl };
    }
    const json = (await res.json()) as {
      id?: string;
      title?: string;
      hints?: unknown;
      explanation?: unknown;
    };
    const hints = Array.isArray(json.hints)
      ? json.hints
          .filter((h): h is string => typeof h === 'string')
          .map((h) => h.trim())
          .filter(Boolean)
      : [];
    const explanation = typeof json.explanation === 'string' ? json.explanation.trim() : '';

    if (hints.length === 0 && !explanation) {
      return { matched: false, dorarSearchUrl };
    }

    const id = String(json.id ?? match.id).trim() || match.id;
    const result: Extract<HadithWisdomResult, { matched: true }> = {
      matched: true,
      id,
      title: (typeof json.title === 'string' && json.title.trim()) || match.title,
      hints,
      explanation,
      sourceLabel: 'موسوعة الأحاديث النبوية (HadeethEnc.com)',
      sourceUrl: `https://hadeethenc.com/ar/browse/hadith/${encodeURIComponent(id)}`,
    };
    hadithWisdomCache.set(match.id, result);
    return result;
  } catch {
    return { matched: false, dorarSearchUrl };
  }
}
