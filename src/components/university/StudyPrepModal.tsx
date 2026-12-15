import React, { useMemo, useRef, useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { UKH_MDH_WEEKLY_PLAN, type UkhModule } from '../../data/universityData';
import { triggerHaptic } from '../../services/haptics';
import {
  addCustomFlashcard,
  deleteCustomFlashcard,
  generateStudyPackWithGemini,
  getCourseStudyPacks,
  updateFlashcardMastery,
  type StudyFlashcard,
  type StudyPack,
  type StudyQuizQuestion,
} from '../../services/ukhStudyAi';
import type { UniMoodleMaterial } from '../../types/phoenix';

export interface StudyPrepModalProps {
  module: UkhModule;
  courseCode: string;
  courseName: string;
  accent: string;
  moodleMaterials: UniMoodleMaterial[];
  geminiApiKey?: string;
  onClose: () => void;
  onPacksChanged?: () => void;
}

interface StudySourceItem {
  id: string;
  kind: 'week' | 'moodle' | 'topic';
  badge: string;
  title: string;
  subtitle?: string;
  assessment?: string;
  syllabusContext: string;
  assessmentContext: string;
}

type StudioTab = 'flashcards' | 'quiz' | 'cheatsheet';

const STUDY_PREP_STYLES = `
.usp-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  width: 100%;
  max-width: 100%;
  background: #000000;
  color: #f3f1ec;
  font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, 'Inter', sans-serif);
  overflow: hidden;
  box-sizing: border-box;
}

.usp-root *,
.usp-root *::before,
.usp-root *::after {
  box-sizing: border-box;
}

.usp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 54px;
  padding: 4px 12px;
  background: #000000;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
  z-index: 4;
}

.usp-back-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 10px 0 4px;
  background: transparent;
  border: none;
  border-radius: 10px;
  color: #d4a84b;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.usp-back-btn:active {
  background: rgba(212, 168, 75, 0.12);
}

.usp-title-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  flex: 1 1 auto;
  text-align: center;
}

.usp-title-code {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #d4a84b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.usp-title-main {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  color: #f3f1ec;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

.usp-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 10px;
  color: #9ba4b8;
  cursor: pointer;
  flex-shrink: 0;
}

.usp-icon-btn:active {
  background: rgba(255, 255, 255, 0.06);
  color: #f3f1ec;
}

.usp-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  padding: 14px 16px calc(24px + env(safe-area-inset-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.usp-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.usp-section-label {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8d96ab;
}

.usp-mono-meta {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 11px;
  color: #8d96ab;
}

.usp-seg-bar {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  padding: 4px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
}

.usp-seg-bar.usp-tabs-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.usp-seg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 9px;
  color: #9ba4b8;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.usp-seg-btn.active {
  background: rgba(212, 168, 75, 0.14);
  border-color: rgba(212, 168, 75, 0.34);
  color: #f3f1ec;
}

.usp-source-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.usp-source-card {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 54px;
  padding: 11px 12px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
  color: #f3f1ec;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.usp-source-card.selected {
  border-color: rgba(212, 168, 75, 0.55);
  background: rgba(212, 168, 75, 0.07);
}

.usp-source-badge {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 11px;
  font-weight: 700;
  color: #d4a84b;
  min-width: 34px;
  flex-shrink: 0;
}

.usp-source-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  flex: 1 1 auto;
}

.usp-source-title {
  font-size: 13.5px;
  font-weight: 600;
  color: #f3f1ec;
  line-height: 1.3;
  word-break: break-word;
}

.usp-source-meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.usp-source-sub {
  font-size: 11.5px;
  color: #8d96ab;
  line-height: 1.25;
}

.usp-assess-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 6px;
  background: rgba(212, 168, 75, 0.12);
  border: 1px solid rgba(212, 168, 75, 0.3);
  color: #e7c16e;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 10.5px;
  font-weight: 600;
}

.usp-cached-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #34d399;
  box-shadow: 0 0 8px rgba(52, 211, 153, 0.6);
  flex-shrink: 0;
}

.usp-action-dock {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
  background: #000000;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  flex-shrink: 0;
}

.usp-action-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.usp-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 46px;
  padding: 0 16px;
  background: #d4a84b;
  border: 1px solid #d4a84b;
  border-radius: 12px;
  color: #000000;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.1s ease;
}

.usp-btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.usp-btn-primary:active:not(:disabled) {
  transform: scale(0.99);
}

.usp-btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 46px;
  padding: 0 14px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 12px;
  color: #f3f1ec;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.usp-btn-secondary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.usp-btn-ghost-full {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  min-height: 44px;
  padding: 0 12px;
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 11px;
  color: #c7cedd;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.usp-error-box {
  padding: 12px;
  border-radius: 12px;
  background: rgba(248, 113, 113, 0.1);
  border: 1px solid rgba(248, 113, 113, 0.28);
  color: #fca5a5;
  font-size: 12.5px;
  line-height: 1.45;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.usp-pack-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.usp-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border-radius: 8px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 11px;
  font-weight: 600;
  color: #c7cedd;
}

.usp-pill.is-mastered {
  border-color: rgba(52, 211, 153, 0.32);
  background: rgba(52, 211, 153, 0.1);
  color: #34d399;
}

.usp-flip-card {
  width: 100%;
  min-height: 220px;
  padding: 20px 18px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 16px;
  color: #f3f1ec;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  transition: border-color 0.2s ease, background-color 0.2s ease, transform 0.12s ease;
}

.usp-flip-card.is-flipped {
  border-color: rgba(212, 168, 75, 0.45);
  background: linear-gradient(180deg, #100f0b 0%, #0c0c0e 100%);
}

.usp-flip-card:active {
  transform: scale(0.992);
}

.usp-card-kicker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #8d96ab;
}

.usp-card-kicker.is-answer {
  color: #d4a84b;
}

.usp-card-body {
  font-size: 16px;
  line-height: 1.5;
  font-weight: 600;
  color: #f3f1ec;
  word-break: break-word;
}

.usp-card-body.is-answer {
  font-size: 15px;
  font-weight: 500;
  color: #e9e6df;
}

.usp-card-hint {
  font-size: 11.5px;
  color: #7c8599;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.usp-rate-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.usp-rate-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 48px;
  padding: 0 14px;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.1s ease, background-color 0.15s ease;
}

.usp-rate-btn:active {
  transform: scale(0.98);
}

.usp-rate-again {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.38);
  color: #fbbf24;
}

.usp-rate-gotit {
  background: rgba(52, 211, 153, 0.14);
  border: 1px solid rgba(52, 211, 153, 0.42);
  color: #34d399;
}

.usp-nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.usp-inline-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
}

.usp-textarea {
  width: 100%;
  min-height: 64px;
  padding: 10px 12px;
  background: #000000;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 10px;
  color: #f3f1ec;
  font-family: inherit;
  font-size: 13.5px;
  line-height: 1.4;
  resize: vertical;
}

.usp-textarea:focus {
  outline: none;
  border-color: rgba(212, 168, 75, 0.65);
}

.usp-quiz-bar-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.usp-quiz-bar-fill {
  height: 100%;
  border-radius: 999px;
  background: #d4a84b;
  transition: width 0.25s ease;
}

.usp-quiz-card {
  padding: 16px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.usp-quiz-question {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.45;
  color: #f3f1ec;
  word-break: break-word;
}

.usp-quiz-options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.usp-quiz-opt {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 48px;
  padding: 10px 12px;
  background: #050507;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 12px;
  color: #f3f1ec;
  font-size: 13.5px;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  word-break: break-word;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.usp-quiz-opt.is-correct {
  background: rgba(52, 211, 153, 0.14);
  border-color: rgba(52, 211, 153, 0.5);
  color: #a7f3d0;
}

.usp-quiz-opt.is-wrong {
  background: rgba(248, 113, 113, 0.14);
  border-color: rgba(248, 113, 113, 0.5);
  color: #fecaca;
}

.usp-quiz-opt-letter {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.06);
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 11px;
  font-weight: 700;
  color: #9ba4b8;
  flex-shrink: 0;
}

.usp-quiz-explanation {
  padding: 11px 12px;
  border-radius: 10px;
  background: rgba(212, 168, 75, 0.09);
  border: 1px solid rgba(212, 168, 75, 0.25);
  color: #e9dec5;
  font-size: 12.5px;
  line-height: 1.45;
}

.usp-cheat-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.usp-cheat-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 13px 14px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 12px;
}

.usp-cheat-num {
  font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
  font-size: 11.5px;
  font-weight: 700;
  color: #d4a84b;
  min-width: 22px;
  padding-top: 2px;
  flex-shrink: 0;
}

.usp-cheat-text {
  font-size: 13.5px;
  line-height: 1.5;
  color: #f3f1ec;
  word-break: break-word;
}

.usp-empty-card {
  padding: 20px 16px;
  background: #0c0c0e;
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.usp-empty-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: #f3f1ec;
}

.usp-empty-sub {
  margin: 0;
  font-size: 12.5px;
  color: #8d96ab;
  line-height: 1.45;
  max-width: 300px;
}

.usp-spin {
  animation: usp-spin-anim 0.9s linear infinite;
}

@keyframes usp-spin-anim {
  to {
    transform: rotate(360deg);
  }
}
`;

export const StudyPrepModal: React.FC<StudyPrepModalProps> = ({
  module,
  courseCode,
  courseName,
  accent,
  moodleMaterials,
  geminiApiKey,
  onClose,
  onPacksChanged,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const mdhPlan = UKH_MDH_WEEKLY_PLAN[module.id];
  const assessmentContext = useMemo(() => {
    if (!mdhPlan || mdhPlan.assessmentsSummary.length === 0) return '';
    return mdhPlan.assessmentsSummary
      .map((a) => `${a.title} ${a.weightPct}% (${a.dueWeek})`)
      .join(', ');
  }, [mdhPlan]);

  const weekSources = useMemo<StudySourceItem[]>(() => {
    if (mdhPlan && mdhPlan.weeks.length > 0) {
      return mdhPlan.weeks.map((w) => ({
        id: `mdh-w${w.week}`,
        kind: 'week',
        badge: `W${w.week}`,
        title: w.topic,
        assessment: w.assessment,
        syllabusContext: `MDH Week ${w.week}: ${w.topic}. Core module topics: ${module.topics.join(', ')}.`,
        assessmentContext: w.assessment
          ? `Week ${w.week} graded assessment: ${w.assessment}. Module breakdown: ${assessmentContext}`
          : assessmentContext,
      }));
    }
    return module.topics.map((topic, idx) => ({
      id: `topic-${idx + 1}`,
      kind: 'topic',
      badge: `T${idx + 1}`,
      title: topic,
      syllabusContext: `Course syllabus topic ${idx + 1}: ${topic}.`,
      assessmentContext,
    }));
  }, [mdhPlan, module.topics, assessmentContext]);

  const moodleSources = useMemo<StudySourceItem[]>(() => {
    return moodleMaterials.map((mat) => ({
      id: `moodle-${mat.id}`,
      kind: 'moodle',
      badge: mat.type.toUpperCase().slice(0, 4),
      title: mat.title,
      subtitle: mat.section || 'Moodle Resource',
      syllabusContext: `Moodle resource "${mat.title}" in section "${mat.section || 'General'}". Module topics: ${module.topics.join(', ')}.`,
      assessmentContext,
    }));
  }, [moodleMaterials, module.topics, assessmentContext]);

  const [sourceFilter, setSourceFilter] = useState<'weeks' | 'moodle'>('weeks');
  const visibleSources = sourceFilter === 'moodle' && moodleSources.length > 0
    ? moodleSources
    : weekSources;

  const [selectedSourceId, setSelectedSourceId] = useState<string>(
    () => weekSources[0]?.id ?? moodleSources[0]?.id ?? ''
  );

  const selectedSource = useMemo(() => {
    return (
      weekSources.find((s) => s.id === selectedSourceId) ??
      moodleSources.find((s) => s.id === selectedSourceId) ??
      visibleSources[0] ??
      null
    );
  }, [weekSources, moodleSources, visibleSources, selectedSourceId]);

  const [cachedPacks, setCachedPacks] = useState<Record<string, StudyPack>>(() =>
    getCourseStudyPacks(courseCode)
  );
  const [openPackSourceId, setOpenPackSourceId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('flashcards');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  /* Flashcards session state */
  const [deckQueueIds, setDeckQueueIds] = useState<string[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [sessionDone, setSessionDone] = useState(false);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customFront, setCustomFront] = useState('');
  const [customBack, setCustomBack] = useState('');

  /* Quiz session state */
  const [quizQuestions, setQuizQuestions] = useState<StudyQuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [quizFinished, setQuizFinished] = useState(false);

  const activePack = openPackSourceId ? (cachedPacks[openPackSourceId] ?? null) : null;
  const selectedCachedPack = selectedSource ? (cachedPacks[selectedSource.id] ?? null) : null;

  const refreshPacks = () => {
    setCachedPacks(getCourseStudyPacks(courseCode));
    onPacksChanged?.();
  };

  const resetStudySessionForPack = (pack: StudyPack, startWithCustomForm = false) => {
    setDeckQueueIds(pack.flashcards.map((c) => c.id));
    setCardIndex(0);
    setIsFlipped(false);
    setSessionDone(false);
    setShowCustomForm(startWithCustomForm);
    setCustomFront('');
    setCustomBack('');

    setQuizQuestions(pack.quiz);
    setQuizIndex(0);
    setSelectedOption(null);
    setQuizScore(0);
    setMissedIds([]);
    setQuizFinished(false);
    setActiveTab('flashcards');
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top: 0 });
    });
  };

  const handleOpenCachedPack = (sourceId: string) => {
    const pack = cachedPacks[sourceId];
    if (!pack) return;
    triggerHaptic('light');
    setGenError(null);
    setOpenPackSourceId(sourceId);
    resetStudySessionForPack(pack, false);
  };

  const handleGeneratePack = async (targetSource: StudySourceItem | null) => {
    if (!targetSource || generating) return;
    triggerHaptic('light');
    setGenerating(true);
    setGenError(null);

    const res = await generateStudyPackWithGemini({
      apiKey: geminiApiKey,
      courseCode,
      courseName,
      sourceId: targetSource.id,
      sourceTitle: `${targetSource.badge} · ${targetSource.title}`,
      syllabusContext: targetSource.syllabusContext,
      assessmentContext: targetSource.assessmentContext,
    });

    setGenerating(false);

    if (!res.ok) {
      triggerHaptic('medium');
      setGenError(res.error);
      return;
    }

    triggerHaptic('success');
    refreshPacks();
    setOpenPackSourceId(targetSource.id);
    resetStudySessionForPack(res.pack, false);
  };

  const handleStartOfflineCustomDeck = (targetSource: StudySourceItem | null) => {
    if (!targetSource) return;
    triggerHaptic('light');
    setGenError(null);
    const existing = cachedPacks[targetSource.id];
    if (existing) {
      setOpenPackSourceId(targetSource.id);
      resetStudySessionForPack(existing, true);
      return;
    }
    setOpenPackSourceId(targetSource.id);
    setDeckQueueIds([]);
    setCardIndex(0);
    setIsFlipped(false);
    setSessionDone(false);
    setShowCustomForm(true);
    setCustomFront('');
    setCustomBack('');
    setQuizQuestions([]);
    setQuizIndex(0);
    setSelectedOption(null);
    setQuizScore(0);
    setMissedIds([]);
    setQuizFinished(false);
    setActiveTab('flashcards');
  };

  const activeSourceForOpenPack = useMemo(() => {
    if (!openPackSourceId) return null;
    return (
      weekSources.find((s) => s.id === openPackSourceId) ??
      moodleSources.find((s) => s.id === openPackSourceId) ??
      null
    );
  }, [openPackSourceId, weekSources, moodleSources]);

  /* Resolve ordered cards in current flashcard queue */
  const orderedCards = useMemo<StudyFlashcard[]>(() => {
    if (!activePack) return [];
    const byId = new Map(activePack.flashcards.map((c) => [c.id, c]));
    const resolved: StudyFlashcard[] = [];
    for (const id of deckQueueIds) {
      const found = byId.get(id);
      if (found) resolved.push(found);
    }
    if (resolved.length === 0 && activePack.flashcards.length > 0 && !sessionDone) {
      return activePack.flashcards;
    }
    return resolved;
  }, [activePack, deckQueueIds, sessionDone]);

  const safeCardIndex = orderedCards.length > 0
    ? Math.min(cardIndex, orderedCards.length - 1)
    : 0;
  const currentCard = orderedCards[safeCardIndex] ?? null;

  const masteredCount = useMemo(() => {
    if (!activePack) return 0;
    return activePack.flashcards.filter((c) => c.mastery === 'mastered').length;
  }, [activePack]);

  const handleFlipCard = () => {
    if (!currentCard) return;
    triggerHaptic('light');
    setIsFlipped((v) => !v);
  };

  const handleRateCard = (rating: 'again' | 'gotit') => {
    if (!currentCard || !openPackSourceId) return;
    const mastery = rating === 'gotit' ? 'mastered' : 'learning';
    triggerHaptic(rating === 'gotit' ? 'success' : 'medium');
    updateFlashcardMastery(courseCode, openPackSourceId, currentCard.id, mastery);
    refreshPacks();

    setIsFlipped(false);

    if (rating === 'again') {
      // Cycle card back to the end of the review queue so the user sees it again
      setDeckQueueIds((prev) => {
        const base = prev.length > 0 ? prev.slice() : orderedCards.map((c) => c.id);
        const nextIdx = Math.min(cardIndex, Math.max(0, base.length - 1));
        const [removed] = base.splice(nextIdx, 1);
        if (removed) base.push(removed);
        return base;
      });
      if (orderedCards.length <= 1) {
        setCardIndex(0);
      }
      return;
    }

    // "Got It" advances to next card or finishes session
    if (safeCardIndex + 1 >= orderedCards.length) {
      setSessionDone(true);
    } else {
      setCardIndex(safeCardIndex + 1);
    }
  };

  const handleRestartFlashcards = () => {
    if (!activePack) return;
    triggerHaptic('light');
    setDeckQueueIds(activePack.flashcards.map((c) => c.id));
    setCardIndex(0);
    setIsFlipped(false);
    setSessionDone(false);
  };

  const handleAddCustomCardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const front = customFront.trim();
    const back = customBack.trim();
    if (!front || !back || !openPackSourceId) return;

    const sourceTitle = activeSourceForOpenPack
      ? `${activeSourceForOpenPack.badge} · ${activeSourceForOpenPack.title}`
      : activePack?.sourceTitle ?? `${courseCode} Custom Deck`;

    const updated = addCustomFlashcard(courseCode, openPackSourceId, sourceTitle, front, back);
    triggerHaptic('success');
    refreshPacks();

    const addedCard = updated.flashcards[updated.flashcards.length - 1];
    if (addedCard) {
      setDeckQueueIds((prev) => {
        const next = [...prev, addedCard.id];
        setCardIndex(next.length - 1);
        return next;
      });
    }
    setSessionDone(false);
    setIsFlipped(false);
    setCustomFront('');
    setCustomBack('');
    setShowCustomForm(false);
  };

  const handleDeleteCurrentCustomCard = () => {
    if (!currentCard || !currentCard.isCustom || !openPackSourceId) return;
    triggerHaptic('medium');
    deleteCustomFlashcard(courseCode, openPackSourceId, currentCard.id);
    refreshPacks();
    setDeckQueueIds((prev) => prev.filter((id) => id !== currentCard.id));
    setCardIndex((prev) => Math.max(0, prev - 1));
    setIsFlipped(false);
  };

  /* Quiz handlers */
  const currentQuizQuestion = quizQuestions[quizIndex] ?? null;

  const handleSelectQuizOption = (optionIdx: number) => {
    if (!currentQuizQuestion || selectedOption !== null) return;
    const isCorrect = optionIdx === currentQuizQuestion.correctIndex;
    triggerHaptic(isCorrect ? 'success' : 'medium');
    setSelectedOption(optionIdx);
    if (isCorrect) {
      setQuizScore((s) => s + 1);
    } else {
      setMissedIds((prev) =>
        prev.includes(currentQuizQuestion.id) ? prev : [...prev, currentQuizQuestion.id]
      );
    }
  };

  const handleNextQuizQuestion = () => {
    triggerHaptic('light');
    if (quizIndex + 1 >= quizQuestions.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((i) => i + 1);
      setSelectedOption(null);
    }
  };

  const handleRetakeQuiz = (missedOnly: boolean) => {
    if (!activePack) return;
    triggerHaptic('light');
    const nextList = missedOnly
      ? activePack.quiz.filter((q) => missedIds.includes(q.id))
      : activePack.quiz;
    setQuizQuestions(nextList.length > 0 ? nextList : activePack.quiz);
    setQuizIndex(0);
    setSelectedOption(null);
    setQuizScore(0);
    setMissedIds([]);
    setQuizFinished(false);
  };

  /* ============================================================================
     RENDER: OPEN STUDY PACK STUDIO (3 TABS)
     ============================================================================ */
  if (openPackSourceId !== null) {
    const packTitle =
      activePack?.sourceTitle ??
      (activeSourceForOpenPack
        ? `${activeSourceForOpenPack.badge} · ${activeSourceForOpenPack.title}`
        : 'Study Pack');

    return (
      <div className="usp-root" role="region" aria-label={`${courseCode} Study Pack`}>
        <style>{STUDY_PREP_STYLES}</style>

        <header className="usp-header">
          <GlassButton
            variant="glass"
            size="md"
            tint="#f4f1ea"
            onClick={() => {
              triggerHaptic('light');
              setOpenPackSourceId(null);
              setGenError(null);
            }}
            aria-label="Back to Sources"
            style={{ height: 38, minHeight: 38, padding: '0 10px 0 6px', gap: 3, fontSize: 13 }}
          >
            <ChevronLeft size={18} aria-hidden="true" />
            <span>Sources</span>
          </GlassButton>

          <div className="usp-title-wrap">
            <span className="usp-title-code">{courseCode}</span>
            <h2 className="usp-title-main">{packTitle}</h2>
          </div>

          <GlassButton
            variant="glass"
            size="lg"
            tint="#f4f1ea"
            icon={<RefreshCw size={17} className={generating ? 'usp-spin' : ''} aria-hidden="true" />}
            onClick={() => handleGeneratePack(activeSourceForOpenPack)}
            disabled={generating || !activeSourceForOpenPack}
            aria-label="Regenerate AI Study Pack"
            title="Regenerate AI Study Pack"
            style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
          />
        </header>

        <div className="usp-scroll" ref={scrollRef}>
          {/* 3-Tab Switcher */}
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <GlassSegmented
              className="phoenix-seg-3"
              size="lg"
              aria-label="Study modes"
              value={activeTab}
              onValueChange={(val) => {
                triggerHaptic('light');
                setActiveTab(val as typeof activeTab);
              }}
              items={[
                {
                  value: 'flashcards',
                  label: (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Layers size={14} aria-hidden="true" />
                      <span>Cards</span>
                    </span>
                  ),
                },
                {
                  value: 'quiz',
                  label: (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={14} aria-hidden="true" />
                      <span>Quiz</span>
                    </span>
                  ),
                },
                {
                  value: 'cheatsheet',
                  label: (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <FileText size={14} aria-hidden="true" />
                      <span>Sheet</span>
                    </span>
                  ),
                },
              ]}
            />
          </div>

          {genError && (
            <div className="usp-error-box" role="alert">
              <span>{genError}</span>
            </div>
          )}

          {/* TAB 1: FLASHCARDS */}
          {activeTab === 'flashcards' && (
            <>
              <div className="usp-pack-meta">
                <span className="usp-pill">
                  {orderedCards.length > 0 && !sessionDone
                    ? `Card ${safeCardIndex + 1} of ${orderedCards.length}`
                    : `${activePack?.flashcards.length ?? 0} cards`}
                </span>
                <span className="usp-pill is-mastered">
                  <Check size={12} aria-hidden="true" />
                  <span>
                    {masteredCount}/{activePack?.flashcards.length ?? 0} mastered
                  </span>
                </span>
              </div>

              {sessionDone && (activePack?.flashcards.length ?? 0) > 0 ? (
                <div className="usp-empty-card">
                  <Check size={28} color="#34d399" aria-hidden="true" />
                  <h3 className="usp-empty-title">Deck Complete</h3>
                  <p className="usp-empty-sub">
                    {masteredCount} of {activePack?.flashcards.length ?? 0} flashcards mastered for{' '}
                    {packTitle}.
                  </p>
                  <button
                    type="button"
                    className="usp-btn-primary"
                    onClick={handleRestartFlashcards}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Review All Again</span>
                  </button>
                </div>
              ) : currentCard ? (
                <>
                  <button
                    type="button"
                    className={`usp-flip-card ${isFlipped ? 'is-flipped' : ''}`}
                    onClick={handleFlipCard}
                    aria-label={isFlipped ? 'Showing answer. Tap to flip back to question.' : 'Showing question. Tap to reveal answer.'}
                  >
                    <div className={`usp-card-kicker ${isFlipped ? 'is-answer' : ''}`}>
                      <span>
                        {isFlipped ? 'Answer' : 'Question'}
                        {currentCard.isCustom ? ' · Custom' : ''}
                      </span>
                      <span
                        style={{
                          color:
                            currentCard.mastery === 'mastered'
                              ? '#34d399'
                              : currentCard.mastery === 'learning'
                                ? '#fbbf24'
                                : '#8d96ab',
                        }}
                      >
                        {currentCard.mastery}
                      </span>
                    </div>

                    <div className={`usp-card-body ${isFlipped ? 'is-answer' : ''}`}>
                      {isFlipped ? currentCard.back : currentCard.front}
                    </div>

                    <div className="usp-card-hint">
                      <span>{isFlipped ? 'Tap to hide answer' : 'Tap card to reveal answer'}</span>
                      <span>
                        {safeCardIndex + 1}/{orderedCards.length}
                      </span>
                    </div>
                  </button>

                  {isFlipped ? (
                    <div className="usp-rate-grid">
                      <button
                        type="button"
                        className="usp-rate-btn usp-rate-again"
                        onClick={() => handleRateCard('again')}
                      >
                        <RotateCcw size={16} aria-hidden="true" />
                        <span>Again</span>
                      </button>
                      <button
                        type="button"
                        className="usp-rate-btn usp-rate-gotit"
                        onClick={() => handleRateCard('gotit')}
                      >
                        <Check size={17} aria-hidden="true" />
                        <span>Got It</span>
                      </button>
                    </div>
                  ) : (
                    <div className="usp-nav-row">
                      <button
                        type="button"
                        className="usp-btn-secondary"
                        disabled={safeCardIndex <= 0}
                        onClick={() => {
                          triggerHaptic('light');
                          setCardIndex((i) => Math.max(0, i - 1));
                          setIsFlipped(false);
                        }}
                      >
                        <ChevronLeft size={16} aria-hidden="true" />
                        <span>Prev</span>
                      </button>

                      {currentCard.isCustom && (
                        <button
                          type="button"
                          className="usp-icon-btn"
                          onClick={handleDeleteCurrentCustomCard}
                          aria-label="Delete custom flashcard"
                          style={{ color: '#f87171' }}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      )}

                      <button
                        type="button"
                        className="usp-btn-secondary"
                        disabled={safeCardIndex >= orderedCards.length - 1}
                        onClick={() => {
                          triggerHaptic('light');
                          setCardIndex((i) => Math.min(orderedCards.length - 1, i + 1));
                          setIsFlipped(false);
                        }}
                      >
                        <span>Next</span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="usp-empty-card">
                  <Layers size={26} color="#d4a84b" aria-hidden="true" />
                  <h3 className="usp-empty-title">No Flashcards Yet</h3>
                  <p className="usp-empty-sub">
                    Add your own custom flashcards offline below, or generate a full AI study pack.
                  </p>
                </div>
              )}

              {/* + Add Custom Card inline form */}
              {showCustomForm ? (
                <form className="usp-inline-form" onSubmit={handleAddCustomCardSubmit}>
                  <div className="usp-section-head">
                    <span className="usp-section-label">New Custom Card (Offline)</span>
                    <button
                      type="button"
                      className="usp-icon-btn"
                      style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
                      onClick={() => setShowCustomForm(false)}
                      aria-label="Cancel custom card"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <textarea
                    className="usp-textarea"
                    placeholder="Front — Question or concept prompt"
                    value={customFront}
                    onChange={(e) => setCustomFront(e.target.value)}
                    aria-label="Flashcard front question"
                    required
                  />
                  <textarea
                    className="usp-textarea"
                    placeholder="Back — Concise exam answer"
                    value={customBack}
                    onChange={(e) => setCustomBack(e.target.value)}
                    aria-label="Flashcard back answer"
                    required
                  />
                  <button
                    type="submit"
                    className="usp-btn-primary"
                    disabled={!customFront.trim() || !customBack.trim()}
                  >
                    <Plus size={16} aria-hidden="true" />
                    <span>Save Flashcard</span>
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  className="usp-btn-ghost-full"
                  onClick={() => {
                    triggerHaptic('light');
                    setShowCustomForm(true);
                  }}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Add Custom Card</span>
                </button>
              )}
            </>
          )}

          {/* TAB 2: PRACTICE QUIZ */}
          {activeTab === 'quiz' && (
            <>
              {quizQuestions.length === 0 ? (
                <div className="usp-empty-card">
                  <Sparkles size={26} color="#d4a84b" aria-hidden="true" />
                  <h3 className="usp-empty-title">No Practice Quiz Yet</h3>
                  <p className="usp-empty-sub">
                    Generate an AI Study Pack to unlock a 5-question university-level practice quiz.
                  </p>
                  <button
                    type="button"
                    className="usp-btn-primary"
                    disabled={generating || !activeSourceForOpenPack}
                    onClick={() => handleGeneratePack(activeSourceForOpenPack)}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>{generating ? 'Generating…' : 'Generate AI Study Pack'}</span>
                  </button>
                </div>
              ) : quizFinished ? (
                <div className="usp-empty-card">
                  <span
                    style={{
                      fontFamily: 'var(--font-mono, monospace)',
                      fontSize: 32,
                      fontWeight: 800,
                      color:
                        quizScore / quizQuestions.length >= 0.6 ? '#34d399' : '#f87171',
                    }}
                  >
                    {quizScore}/{quizQuestions.length}
                  </span>
                  <h3 className="usp-empty-title">
                    {Math.round((quizScore / quizQuestions.length) * 100)}% Score
                  </h3>
                  <p className="usp-empty-sub">
                    {quizScore / quizQuestions.length >= 0.6
                      ? 'Above the 60% UKH passing mark. Solid recall.'
                      : 'Below the 60% UKH pass mark — retry your missed questions to lock it in.'}
                  </p>
                  {missedIds.length > 0 && (
                    <button
                      type="button"
                      className="usp-btn-primary"
                      onClick={() => handleRetakeQuiz(true)}
                    >
                      <RotateCcw size={16} aria-hidden="true" />
                      <span>Retry Missed ({missedIds.length})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="usp-btn-ghost-full"
                    onClick={() => handleRetakeQuiz(false)}
                  >
                    <span>Retake Full Quiz</span>
                  </button>
                </div>
              ) : currentQuizQuestion ? (
                <>
                  <div className="usp-pack-meta">
                    <span className="usp-pill">
                      Question {quizIndex + 1} of {quizQuestions.length}
                    </span>
                    <span className="usp-pill is-mastered">
                      Score {quizScore}/{quizQuestions.length}
                    </span>
                  </div>

                  <div className="usp-quiz-bar-track" aria-hidden="true">
                    <div
                      className="usp-quiz-bar-fill"
                      style={{
                        width: `${((quizIndex + (selectedOption !== null ? 1 : 0)) / quizQuestions.length) * 100}%`,
                      }}
                    />
                  </div>

                  <div className="usp-quiz-card">
                    <p className="usp-quiz-question">{currentQuizQuestion.question}</p>

                    <div className="usp-quiz-options">
                      {currentQuizQuestion.options.map((opt, idx) => {
                        const letter = String.fromCharCode(65 + idx);
                        const answered = selectedOption !== null;
                        const isCorrect = idx === currentQuizQuestion.correctIndex;
                        const isPicked = idx === selectedOption;
                        let stateClass = '';
                        if (answered) {
                          if (isCorrect) stateClass = 'is-correct';
                          else if (isPicked) stateClass = 'is-wrong';
                        }
                        return (
                          <button
                            key={`${currentQuizQuestion.id}-${idx}`}
                            type="button"
                            className={`usp-quiz-opt ${stateClass}`}
                            disabled={answered}
                            onClick={() => handleSelectQuizOption(idx)}
                          >
                            <span className="usp-quiz-opt-letter">{letter}</span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedOption !== null && (
                      <>
                        <div className="usp-quiz-explanation">
                          {currentQuizQuestion.explanation}
                        </div>
                        <button
                          type="button"
                          className="usp-btn-primary"
                          onClick={handleNextQuizQuestion}
                        >
                          <span>
                            {quizIndex + 1 >= quizQuestions.length
                              ? 'View Results'
                              : 'Next Question'}
                          </span>
                          <ChevronRight size={16} aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </>
              ) : null}
            </>
          )}

          {/* TAB 3: CHEAT SHEET */}
          {activeTab === 'cheatsheet' && (
            <>
              {!activePack || activePack.cheatSheet.length === 0 ? (
                <div className="usp-empty-card">
                  <BookOpen size={26} color="#d4a84b" aria-hidden="true" />
                  <h3 className="usp-empty-title">No Cheat Sheet Yet</h3>
                  <p className="usp-empty-sub">
                    Generate an AI Study Pack for crisp, high-yield exam bullet points.
                  </p>
                  <button
                    type="button"
                    className="usp-btn-primary"
                    disabled={generating || !activeSourceForOpenPack}
                    onClick={() => handleGeneratePack(activeSourceForOpenPack)}
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>{generating ? 'Generating…' : 'Generate AI Study Pack'}</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="usp-section-head">
                    <span className="usp-section-label">High-Yield Exam Sheet</span>
                    <span className="usp-mono-meta">
                      {activePack.cheatSheet.length} points
                    </span>
                  </div>
                  <div className="usp-cheat-list">
                    {activePack.cheatSheet.map((bullet, idx) => (
                      <div key={`${activePack.id}-cs-${idx}`} className="usp-cheat-card">
                        <span className="usp-cheat-num">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="usp-cheat-text">{bullet}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  /* ============================================================================
     RENDER: SOURCE PICKER
     ============================================================================ */
  return (
    <div className="usp-root" role="region" aria-label={`${courseCode} Study and Exam Prep`}>
      <style>{STUDY_PREP_STYLES}</style>

      <header className="usp-header">
        <button
          type="button"
          className="usp-back-btn"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          aria-label={`Back to ${courseCode}`}
        >
          <ChevronLeft size={18} aria-hidden="true" />
          <span>{courseCode}</span>
        </button>

        <div className="usp-title-wrap">
          <span className="usp-title-code" style={{ color: accent }}>
            Study &amp; Exam Prep
          </span>
          <h2 className="usp-title-main">{courseName}</h2>
        </div>

        <button
          type="button"
          className="usp-icon-btn"
          onClick={onClose}
          aria-label="Close Study Prep"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div className="usp-scroll" ref={scrollRef}>
        {moodleSources.length > 0 && (
          <div className="usp-seg-bar" role="tablist" aria-label="Study source type">
            <button
              type="button"
              role="tab"
              aria-selected={sourceFilter === 'weeks'}
              className={`usp-seg-btn ${sourceFilter === 'weeks' ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setSourceFilter('weeks');
                if (weekSources[0]) setSelectedSourceId(weekSources[0].id);
              }}
            >
              <span>{mdhPlan ? 'MDH Weeks (1–13)' : 'Syllabus Topics'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sourceFilter === 'moodle'}
              className={`usp-seg-btn ${sourceFilter === 'moodle' ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic('light');
                setSourceFilter('moodle');
                if (moodleSources[0]) setSelectedSourceId(moodleSources[0].id);
              }}
            >
              <span>Moodle Slides ({moodleSources.length})</span>
            </button>
          </div>
        )}

        <div className="usp-section-head">
          <span className="usp-section-label">
            {sourceFilter === 'moodle' && moodleSources.length > 0
              ? 'Synced Moodle Lectures'
              : mdhPlan
                ? 'MDH Weekly Plan'
                : 'Course Topics'}
          </span>
          <span className="usp-mono-meta">
            {Object.keys(cachedPacks).length} cached
          </span>
        </div>

        {genError && (
          <div className="usp-error-box" role="alert">
            <span>{genError}</span>
            {selectedSource && (
              <button
                type="button"
                className="usp-btn-ghost-full"
                onClick={() => handleStartOfflineCustomDeck(selectedSource)}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Create Custom Flashcards Offline</span>
              </button>
            )}
          </div>
        )}

        <div className="usp-source-list" role="radiogroup" aria-label="Select study source">
          {visibleSources.map((src) => {
            const isSelected = selectedSource?.id === src.id;
            const cached = cachedPacks[src.id];
            const mastered = cached
              ? cached.flashcards.filter((c) => c.mastery === 'mastered').length
              : 0;

            return (
              <button
                key={src.id}
                type="button"
                role="radio"
                aria-checked={isSelected}
                className={`usp-source-card ${isSelected ? 'selected' : ''}`}
                onClick={() => {
                  triggerHaptic('light');
                  setSelectedSourceId(src.id);
                  setGenError(null);
                }}
              >
                <span className="usp-source-badge">{src.badge}</span>
                <div className="usp-source-main">
                  <span className="usp-source-title">{src.title}</span>
                  {(src.assessment || src.subtitle || cached) && (
                    <div className="usp-source-meta-row">
                      {src.assessment && (
                        <span className="usp-assess-pill">{src.assessment}</span>
                      )}
                      {src.subtitle && (
                        <span className="usp-source-sub">{src.subtitle}</span>
                      )}
                      {cached && (
                        <span className="usp-source-sub" style={{ color: '#34d399' }}>
                          {mastered}/{cached.flashcards.length} mastered
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {cached && (
                  <span
                    className="usp-cached-dot"
                    title="Cached offline study pack ready"
                    aria-label="Cached offline"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom Action Dock */}
      <div className="usp-action-dock">
        {selectedCachedPack ? (
          <div className="usp-action-row">
            <button
              type="button"
              className="usp-btn-primary"
              onClick={() => selectedSource && handleOpenCachedPack(selectedSource.id)}
            >
              <Layers size={16} aria-hidden="true" />
              <span>Open Cached Pack</span>
            </button>
            <button
              type="button"
              className="usp-btn-secondary"
              disabled={generating || !selectedSource}
              onClick={() => handleGeneratePack(selectedSource)}
              aria-label="Regenerate AI Study Pack"
            >
              <RefreshCw size={15} className={generating ? 'usp-spin' : ''} aria-hidden="true" />
              <span>{generating ? '…' : 'Regenerate'}</span>
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="usp-btn-primary"
              disabled={generating || !selectedSource}
              onClick={() => handleGeneratePack(selectedSource)}
            >
              {generating ? (
                <RefreshCw size={16} className="usp-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={16} aria-hidden="true" />
              )}
              <span>{generating ? 'Generating Study Pack…' : 'Generate AI Study Pack'}</span>
            </button>
            <button
              type="button"
              className="usp-btn-ghost-full"
              disabled={!selectedSource}
              onClick={() => handleStartOfflineCustomDeck(selectedSource)}
            >
              <Plus size={15} aria-hidden="true" />
              <span>Create Custom Cards Offline</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};
