import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  Download,
  ExternalLink,
  FileText,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Share,
} from 'lucide-react';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { triggerHaptic } from '../../services/haptics';
import type { UniMoodleMaterialType } from '../../types/phoenix';
import type { ParsedSheet, ParsedSlide } from './officeParser';

const LazyNativePptxView = lazy(() =>
  import('./NativeOfficeView').then((m) => ({ default: m.NativePptxView }))
);
const LazyNativeDocxView = lazy(() =>
  import('./NativeOfficeView').then((m) => ({ default: m.NativeDocxView }))
);

export interface InAppFileItem {
  title: string;
  url: string;
  originalUrl?: string;
  materialType?: UniMoodleMaterialType;
}

export interface InAppFileViewerProps {
  file: InAppFileItem;
  onClose: () => void;
}

type ViewerMode =
  | 'pdf'
  | 'image'
  | 'pptx-native'
  | 'docx-native'
  | 'office-embed'
  | 'docx'
  | 'pptx'
  | 'xlsx'
  | 'text'
  | 'office';

const MOODLE_FILE_CACHE_NAME = 'phoenix-moodle-files-v1';
const MIN_ZOOM = 0.75;
const MAX_ZOOM = 2.25;
const ZOOM_STEP = 0.25;
const RELEASE_PAGE_DISTANCE = 4;

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const LEGACY_EMBED_EXTENSIONS = new Set(['ppt', 'doc', 'xls']);
const NATIVE_TOGGLE_EXTENSIONS = new Set(['docx', 'pptx']);
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'java',
  'py',
  'js',
  'ts',
  'tsx',
  'jsx',
  'json',
  'xml',
  'fprg',
  'html',
  'css',
  'c',
  'cpp',
  'h',
  'sh',
  'sql',
]);
const LEGACY_OFFICE_EXTENSIONS = new Set(['doc', 'ppt', 'xls', 'rtf']);

function canUseOfficeEmbed(url: string): boolean {
  return /^https:\/\//i.test(url.trim());
}

function buildOfficeEmbedUrl(url: string): string {
  return `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`;
}

function extractFileExtension(file: InAppFileItem): string {
  const candidates: string[] = [];

  if (file.originalUrl) {
    candidates.push(file.originalUrl);
  }

  try {
    const parsed = new URL(file.url, window.location.origin);
    const nestedUrl = parsed.searchParams.get('url');
    if (nestedUrl) {
      candidates.push(nestedUrl);
    }
    candidates.push(parsed.pathname);
  } catch {
    candidates.push(file.url);
  }

  candidates.push(file.title);

  for (const raw of candidates) {
    const cleaned = raw.split('#')[0]?.split('?')[0] ?? '';
    let decoded = cleaned;
    try {
      decoded = decodeURIComponent(cleaned);
    } catch {
      // Keep original if malformed URI sequence
    }
    const match = decoded.match(/\.([a-zA-Z0-9]{2,5})$/);
    if (match?.[1]) {
      return match[1].toLowerCase();
    }
  }

  return '';
}

function detectInitialMode(
  file: InAppFileItem,
  ext: string,
  preferDarkReader: boolean
): ViewerMode | 'sniff' {
  if (ext === 'pdf') return 'pdf';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';

  if (ext === 'pptx') return preferDarkReader ? 'pptx' : 'pptx-native';
  if (ext === 'docx') return preferDarkReader ? 'docx' : 'docx-native';
  if (ext === 'xlsx' || ext === 'csv') return 'xlsx';
  if (TEXT_EXTENSIONS.has(ext)) return 'text';

  if (LEGACY_EMBED_EXTENSIONS.has(ext) && canUseOfficeEmbed(file.url)) {
    return 'office-embed';
  }
  if (LEGACY_OFFICE_EXTENSIONS.has(ext)) return 'office';

  if (file.materialType === 'pdf') return 'pdf';

  return 'sniff';
}

function hasPdfMagicBytes(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 5) return false;
  const header = new Uint8Array(buffer, 0, 5);
  return (
    header[0] === 0x25 &&
    header[1] === 0x50 &&
    header[2] === 0x44 &&
    header[3] === 0x46 &&
    header[4] === 0x2d
  );
}

function formatFileSize(bytes: number | null): string | null {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getOfficeBadge(ext: string, materialType?: UniMoodleMaterialType): {
  label: string;
  color: string;
} {
  if (ext === 'pptx' || ext === 'ppt' || materialType === 'slides') {
    return { label: ext ? ext.toUpperCase() : 'SLIDES', color: '#f59e0b' };
  }
  if (ext === 'docx' || ext === 'doc' || materialType === 'doc') {
    return { label: ext ? ext.toUpperCase() : 'DOCX', color: '#60a5fa' };
  }
  if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
    return { label: ext.toUpperCase(), color: '#34d399' };
  }
  return { label: ext ? ext.toUpperCase() : 'FILE', color: '#d4a84b' };
}

async function fetchFileWithCache(
  url: string,
  signal: AbortSignal
): Promise<{
  buffer: ArrayBuffer;
  contentType: string;
  fromCache: boolean;
  byteLength: number;
}> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MOODLE_FILE_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached && cached.ok) {
        const contentType = cached.headers.get('content-type') ?? '';
        const buffer = await cached.arrayBuffer();
        return {
          buffer,
          contentType,
          fromCache: true,
          byteLength: buffer.byteLength,
        };
      }
    } catch {
      // Cache API unavailable or restricted; fall through to network
    }
  }

  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const contentType = response.headers.get('content-type') ?? '';
  const responseForCache = response.clone();
  const buffer = await response.arrayBuffer();

  if (typeof caches !== 'undefined' && buffer.byteLength > 0) {
    try {
      const cache = await caches.open(MOODLE_FILE_CACHE_NAME);
      await cache.put(url, responseForCache);
    } catch {
      // Ignore quota or opaque cache errors
    }
  }

  return {
    buffer,
    contentType,
    fromCache: false,
    byteLength: buffer.byteLength,
  };
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  baseWidth: number;
  zoom: number;
  defaultAspectRatio: number;
  shouldRender: boolean;
  shouldRelease: boolean;
  registerPageEl: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    baseWidth,
    zoom,
    defaultAspectRatio,
    shouldRender,
    shouldRelease,
    registerPageEl,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const renderTaskRef = useRef<RenderTask | null>(null);
    const renderedKeyRef = useRef<string | null>(null);
    const [aspectRatio, setAspectRatio] = useState<number>(defaultAspectRatio);
    const [isRendered, setIsRendered] = useState<boolean>(false);

    const cssWidth = Math.max(120, Math.floor(baseWidth * zoom));
    const cssHeight = Math.max(120, Math.floor(cssWidth * aspectRatio));

    const handleRef = useCallback(
      (el: HTMLDivElement | null) => {
        registerPageEl(pageNumber, el);
      },
      [pageNumber, registerPageEl]
    );

    useEffect(() => {
      const canvas = canvasRef.current;

      if (shouldRelease) {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // Ignore cancel error
          }
          renderTaskRef.current = null;
        }
        if (canvas && (canvas.width !== 0 || canvas.height !== 0)) {
          canvas.width = 0;
          canvas.height = 0;
        }
        renderedKeyRef.current = null;
        return;
      }

      if (!shouldRender || !canvas) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetKey = `${cssWidth}x${dpr}`;
      if (renderedKeyRef.current === targetKey) {
        return;
      }

      let cancelled = false;

      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore cancel error
        }
        renderTaskRef.current = null;
      }

      void (async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const nextRatio =
            baseViewport.width > 0 ? baseViewport.height / baseViewport.width : defaultAspectRatio;
          if (Math.abs(nextRatio - aspectRatio) > 0.005) {
            setAspectRatio(nextRatio);
          }

          const fitScale = baseWidth / baseViewport.width;
          const cssScale = fitScale * zoom;
          const renderViewport = page.getViewport({ scale: cssScale * dpr });

          const currentCanvas = canvasRef.current;
          if (!currentCanvas || cancelled) return;

          const ctx = currentCanvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          currentCanvas.width = Math.max(1, Math.floor(renderViewport.width));
          currentCanvas.height = Math.max(1, Math.floor(renderViewport.height));

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, currentCanvas.width, currentCanvas.height);

          const task = page.render({
            canvas: currentCanvas,
            canvasContext: ctx,
            viewport: renderViewport,
          });
          renderTaskRef.current = task;

          await task.promise;
          if (cancelled) return;

          renderTaskRef.current = null;
          renderedKeyRef.current = targetKey;
          setIsRendered(true);
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name !== 'RenderingCancelledException' && !cancelled) {
            // Keep placeholder visible if a single page fails to render
            setIsRendered(false);
          }
        }
      })();

      return () => {
        cancelled = true;
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // Ignore cancel error
          }
          renderTaskRef.current = null;
        }
      };
    }, [
      pdfDoc,
      pageNumber,
      baseWidth,
      zoom,
      cssWidth,
      defaultAspectRatio,
      aspectRatio,
      shouldRender,
      shouldRelease,
    ]);

    const showCanvas = isRendered && !shouldRelease;

    return (
      <div
        ref={handleRef}
        data-page-number={pageNumber}
        style={{
          position: 'relative',
          width: `${cssWidth}px`,
          height: `${cssHeight}px`,
          background: '#0d0d10',
          borderRadius: '6px',
          overflow: 'hidden',
          boxShadow: '0 2px 14px rgba(0, 0, 0, 0.7)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          flexShrink: 0,
        }}
      >
        <canvas
          ref={canvasRef}
          style={{
            display: 'block',
            width: `${cssWidth}px`,
            height: `${cssHeight}px`,
            opacity: showCanvas ? 1 : 0,
            transition: 'opacity 0.14s ease',
          }}
        />
        {!showCanvas && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'rgba(255, 255, 255, 0.35)',
              fontSize: '12px',
              fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
              letterSpacing: '0.04em',
            }}
          >
            Page {pageNumber}
          </div>
        )}
      </div>
    );
  }
);

PdfPageCanvas.displayName = 'PdfPageCanvas';

interface InAppFileViewerSessionProps extends InAppFileViewerProps {
  onRetry: () => void;
}

const InAppFileViewerSession: React.FC<InAppFileViewerSessionProps> = ({
  file,
  onClose,
  onRetry,
}) => {
  const fileExt = useMemo(() => extractFileExtension(file), [file]);
  const canToggleDarkReader = NATIVE_TOGGLE_EXTENSIONS.has(fileExt);
  const canLegacyEmbed = LEGACY_EMBED_EXTENSIONS.has(fileExt) && canUseOfficeEmbed(file.url);

  const [preferDarkReader, setPreferDarkReader] = useState<boolean>(false);
  const [embedLoaded, setEmbedLoaded] = useState<boolean>(false);

  const initialMode = useMemo(
    () => detectInitialMode(file, fileExt, preferDarkReader),
    [file, fileExt, preferDarkReader]
  );

  const [resolvedMode, setResolvedMode] = useState<ViewerMode>(
    initialMode === 'sniff' ? 'pdf' : initialMode
  );
  const [loading, setLoading] = useState<boolean>(
    initialMode !== 'office' && initialMode !== 'office-embed'
  );
  const [loadingLabel, setLoadingLabel] = useState<string>(() => {
    if (initialMode === 'image') return 'Loading image...';
    if (initialMode === 'docx' || initialMode === 'docx-native') return 'Opening document...';
    if (initialMode === 'pptx' || initialMode === 'pptx-native') return 'Opening slides...';
    if (initialMode === 'xlsx') return 'Opening spreadsheet...';
    if (initialMode === 'text') return 'Opening file...';
    return 'Loading lecture PDF...';
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);

  // PDF state
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [visiblePages, setVisiblePages] = useState<Set<number>>(() => new Set([1, 2]));
  const [defaultAspectRatio, setDefaultAspectRatio] = useState<number>(1.414);
  const [zoom, setZoom] = useState<number>(1);

  // Image state
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);

  // Office / Text in-app state
  const [officeBuffer, setOfficeBuffer] = useState<ArrayBuffer | null>(null);
  const [nativeSlideCount, setNativeSlideCount] = useState<number>(0);
  const [docxHtml, setDocxHtml] = useState<string | null>(null);
  const [pptxSlides, setPptxSlides] = useState<ParsedSlide[]>([]);
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState<number>(0);
  const [textContent, setTextContent] = useState<string | null>(null);

  const officeEmbedUrl = useMemo(
    () => (canLegacyEmbed ? buildOfficeEmbedUrl(file.url) : null),
    [canLegacyEmbed, file.url]
  );

  // Layout measurement
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const visibleRatiosRef = useRef<Map<number, number>>(new Map());
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );

  // Lock background scroll & Escape key handling
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        triggerHaptic('light');
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  // Measure scroll container width for crisp fit-width without horizontal overflow
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.floor(el.clientWidth);
      if (next > 0) {
        setContainerWidth(next);
      }
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Load file bytes / PDF / image / DOCX / PPTX / XLSX / text / office metadata
  useEffect(() => {
    const controller = new AbortController();
    let activeLoadingTask: PDFDocumentLoadingTask | null = null;
    let createdObjectUrl: string | null = null;
    let revokePptxUrls: (() => void) | null = null;

    if (initialMode === 'office-embed') {
      return () => {
        controller.abort();
      };
    }

    if (initialMode === 'office') {
      // Optional non-blocking HEAD check for legacy binary office file size
      void (async () => {
        try {
          const headRes = await fetch(file.url, {
            method: 'HEAD',
            signal: controller.signal,
            credentials: 'omit',
          });
          if (!controller.signal.aborted && headRes.ok) {
            const len = Number(headRes.headers.get('content-length'));
            if (Number.isFinite(len) && len > 0) {
              setFileSizeBytes(len);
            }
          }
        } catch {
          // Size badge is purely optional
        }
      })();

      return () => {
        controller.abort();
      };
    }

    void (async () => {
      try {
        const fetched = await fetchFileWithCache(file.url, controller.signal);
        if (controller.signal.aborted) return;

        setFromCache(fetched.fromCache);
        setFileSizeBytes(fetched.byteLength);

        if (fetched.fromCache) {
          setLoadingLabel('Loaded from offline cache');
        }

        const ct = fetched.contentType.toLowerCase();
        let mode: ViewerMode;
        if (initialMode === 'image' || ct.startsWith('image/')) {
          mode = 'image';
        } else if (
          initialMode === 'pdf' ||
          ct.includes('application/pdf') ||
          hasPdfMagicBytes(fetched.buffer)
        ) {
          mode = 'pdf';
        } else if (initialMode === 'docx-native') {
          mode = 'docx-native';
        } else if (initialMode === 'pptx-native') {
          mode = 'pptx-native';
        } else if (initialMode === 'docx' || ct.includes('wordprocessingml')) {
          mode = preferDarkReader ? 'docx' : 'docx-native';
        } else if (initialMode === 'pptx' || ct.includes('presentationml')) {
          mode = preferDarkReader ? 'pptx' : 'pptx-native';
        } else if (
          initialMode === 'xlsx' ||
          ct.includes('spreadsheetml') ||
          ct.includes('text/csv')
        ) {
          mode = 'xlsx';
        } else if (
          initialMode === 'text' ||
          ct.startsWith('text/') ||
          ct.includes('application/json') ||
          ct.includes('application/xml')
        ) {
          mode = 'text';
        } else {
          mode = 'office';
        }

        setResolvedMode(mode);

        if (mode === 'office') {
          setLoading(false);
          return;
        }

        if (mode === 'pptx-native' || mode === 'docx-native') {
          setOfficeBuffer(fetched.buffer);
          setLoading(false);
          return;
        }

        if (mode === 'docx') {
          try {
            const { parseDocxBuffer } = await import('./officeParser');
            const html = await parseDocxBuffer(fetched.buffer);
            if (controller.signal.aborted) return;
            setDocxHtml(html);
            setLoading(false);
          } catch {
            if (controller.signal.aborted) return;
            setResolvedMode('office');
            setLoading(false);
          }
          return;
        }

        if (mode === 'pptx') {
          try {
            const { parsePptxBuffer } = await import('./officeParser');
            const parsed = await parsePptxBuffer(fetched.buffer);
            if (controller.signal.aborted) {
              parsed.revokeUrls();
              return;
            }
            revokePptxUrls = parsed.revokeUrls;
            if (parsed.slides.length === 0) {
              setResolvedMode('office');
            } else {
              setPptxSlides(parsed.slides);
            }
            setLoading(false);
          } catch {
            if (controller.signal.aborted) return;
            setResolvedMode('office');
            setLoading(false);
          }
          return;
        }

        if (mode === 'xlsx') {
          try {
            const { parseCsvText, parseXlsxBuffer } = await import('./officeParser');
            const isCsv = fileExt === 'csv' || ct.includes('text/csv');
            const parsedSheets = isCsv
              ? [parseCsvText(new TextDecoder('utf-8').decode(fetched.buffer))]
              : await parseXlsxBuffer(fetched.buffer);
            if (controller.signal.aborted) return;
            if (parsedSheets.length === 0) {
              setResolvedMode('office');
            } else {
              setSheets(parsedSheets);
              setActiveSheetIdx(0);
            }
            setLoading(false);
          } catch {
            if (controller.signal.aborted) return;
            setResolvedMode('office');
            setLoading(false);
          }
          return;
        }

        if (mode === 'text') {
          const decoded = new TextDecoder('utf-8').decode(fetched.buffer);
          if (controller.signal.aborted) return;
          setTextContent(decoded);
          setLoading(false);
          return;
        }

        if (mode === 'image') {
          const blob = new Blob([fetched.buffer], {
            type: ct || (fileExt ? `image/${fileExt === 'jpg' ? 'jpeg' : fileExt}` : 'image/png'),
          });
          createdObjectUrl = URL.createObjectURL(blob);
          if (controller.signal.aborted) {
            URL.revokeObjectURL(createdObjectUrl);
            createdObjectUrl = null;
            return;
          }
          setImageObjectUrl(createdObjectUrl);
          setLoading(false);
          return;
        }

        // PDF mode — load pdfjs-dist lazily
        const pdfjs = await import('pdfjs-dist');
        if (controller.signal.aborted) return;

        if (pdfjs.GlobalWorkerOptions.workerSrc !== pdfWorkerUrl) {
          pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
        }

        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(fetched.buffer),
          useSystemFonts: true,
        });
        activeLoadingTask = loadingTask;

        const doc = await loadingTask.promise;
        if (controller.signal.aborted) {
          void loadingTask.destroy();
          return;
        }

        try {
          const firstPage = await doc.getPage(1);
          if (!controller.signal.aborted) {
            const vp = firstPage.getViewport({ scale: 1 });
            if (vp.width > 0 && vp.height > 0) {
              setDefaultAspectRatio(vp.height / vp.width);
            }
          }
        } catch {
          // Keep default A4 aspect ratio
        }

        if (controller.signal.aborted) {
          void loadingTask.destroy();
          return;
        }

        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setVisiblePages(new Set(doc.numPages > 1 ? [1, 2] : [1]));
        setLoading(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load file. Check your connection and try again.';
        setErrorMsg(message);
        setLoading(false);
      }
    })();

    return () => {
      controller.abort();
      if (activeLoadingTask) {
        void activeLoadingTask.destroy();
      }
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
      if (revokePptxUrls) {
        revokePptxUrls();
      }
    };
  }, [file.url, fileExt, initialMode, preferDarkReader]);

  const registerPageEl = useCallback((pageNumber: number, el: HTMLDivElement | null) => {
    if (el) {
      pageElementsRef.current.set(pageNumber, el);
    } else {
      pageElementsRef.current.delete(pageNumber);
    }
  }, []);

  // Track visible PDF pages & current page via IntersectionObserver
  useEffect(() => {
    if (resolvedMode !== 'pdf' || !pdfDoc || numPages <= 0) return;
    const root = scrollContainerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const pageAttr = (entry.target as HTMLElement).dataset.pageNumber;
          const pageNum = pageAttr ? Number(pageAttr) : NaN;
          if (!Number.isFinite(pageNum)) continue;
          if (entry.isIntersecting && entry.intersectionRatio > 0) {
            visibleRatiosRef.current.set(pageNum, entry.intersectionRatio);
          } else {
            visibleRatiosRef.current.delete(pageNum);
          }
        }

        if (visibleRatiosRef.current.size > 0) {
          let bestPage = 1;
          let bestRatio = -1;
          const nextVisible = new Set<number>();

          for (const [pageNum, ratio] of visibleRatiosRef.current.entries()) {
            nextVisible.add(pageNum);
            if (ratio > bestRatio || (ratio === bestRatio && pageNum < bestPage)) {
              bestRatio = ratio;
              bestPage = pageNum;
            }
          }

          setCurrentPage(bestPage);
          setVisiblePages(nextVisible);
        }
      },
      {
        root,
        rootMargin: '25% 0px 25% 0px',
        threshold: [0, 0.2, 0.5, 0.8, 1],
      }
    );

    for (const el of pageElementsRef.current.values()) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
    };
  }, [resolvedMode, pdfDoc, numPages]);

  const basePdfWidth = useMemo(() => {
    const horizontalPadding = 16;
    const available = Math.max(240, containerWidth - horizontalPadding);
    return Math.min(available, 920);
  }, [containerWidth]);

  const handleBack = () => {
    triggerHaptic('light');
    onClose();
  };

  const handleZoomOut = () => {
    triggerHaptic('light');
    setZoom((prev) => Math.max(MIN_ZOOM, Math.round((prev - ZOOM_STEP) * 100) / 100));
  };

  const handleZoomIn = () => {
    triggerHaptic('light');
    setZoom((prev) => Math.min(MAX_ZOOM, Math.round((prev + ZOOM_STEP) * 100) / 100));
  };

  const handleToggleImageZoom = () => {
    triggerHaptic('light');
    setZoom((prev) => (prev > 1.05 ? 1 : 1.75));
  };

  const handleShareOrExternal = async () => {
    triggerHaptic('light');
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: file.title,
          url: file.url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }
    window.open(file.url, '_blank', 'noopener,noreferrer');
  };

  const handleRetry = () => {
    triggerHaptic('light');
    onRetry();
  };

  const officeBadge = getOfficeBadge(fileExt, file.materialType);
  const formattedSize = formatFileSize(fileSizeBytes);
  const showZoomControls =
    !loading &&
    !errorMsg &&
    (resolvedMode === 'pdf' ||
      resolvedMode === 'image' ||
      resolvedMode === 'pptx-native' ||
      resolvedMode === 'docx-native' ||
      resolvedMode === 'docx' ||
      resolvedMode === 'pptx' ||
      resolvedMode === 'xlsx' ||
      resolvedMode === 'text');

  const pageNumbers = useMemo(() => {
    if (numPages <= 0) return [];
    return Array.from({ length: numPages }, (_, idx) => idx + 1);
  }, [numPages]);

  const overlay = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={file.title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        background: '#000000',
        color: '#f4f1ea',
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        WebkitFontSmoothing: 'antialiased',
      }}
    >
      {/* Top Pitch-Black OLED Bar */}
      <header
        style={{
          flexShrink: 0,
          background: '#000000',
          borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingLeft: 'max(6px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(6px, env(safe-area-inset-right, 0px))',
        }}
      >
        <div
          style={{
            minHeight: '52px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '4px 2px',
          }}
        >
          {/* Back button */}
          <button
            type="button"
            onClick={handleBack}
            aria-label="Back"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '2px',
              minWidth: '44px',
              minHeight: '44px',
              padding: '0 8px 0 4px',
              background: 'transparent',
              border: 'none',
              borderRadius: '10px',
              color: '#f4f1ea',
              fontSize: '14px',
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0,
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <ChevronLeft size={20} aria-hidden="true" />
            <span>Back</span>
          </button>

          {/* Center: Title + Page pill + Cached Offline dot */}
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: '2px',
              padding: '0 2px',
            }}
          >
            <div
              style={{
                fontSize: '13.5px',
                fontWeight: 600,
                color: '#f4f1ea',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                lineHeight: 1.25,
              }}
              title={file.title}
            >
              {file.title}
            </div>

            {(resolvedMode === 'pdf' && numPages > 0) ||
            (resolvedMode === 'pptx-native' && nativeSlideCount > 0) ||
            fromCache ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  minWidth: 0,
                }}
              >
                {resolvedMode === 'pdf' && numPages > 0 && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '1px 7px',
                      borderRadius: '6px',
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      color: '#d7d3c8',
                      fontSize: '11px',
                      fontWeight: 600,
                      fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
                      lineHeight: 1.4,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Page {currentPage} / {numPages}
                  </span>
                )}

                {resolvedMode === 'pptx-native' && nativeSlideCount > 0 && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '1px 7px',
                      borderRadius: '6px',
                      background: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.12)',
                      color: '#d7d3c8',
                      fontSize: '11px',
                      fontWeight: 600,
                      fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
                      lineHeight: 1.4,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {nativeSlideCount} slides
                  </span>
                )}

                {fromCache && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      fontSize: '10.5px',
                      fontWeight: 600,
                      color: '#34d399',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: '#34d399',
                        boxShadow: '0 0 6px rgba(52, 211, 153, 0.7)',
                        flexShrink: 0,
                      }}
                    />
                    <span>Cached Offline</span>
                  </span>
                )}
              </div>
            ) : null}
          </div>

          {/* Right controls: Mode toggle, Zoom (- / +) & Share / External */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '2px',
              flexShrink: 0,
            }}
          >
            {canToggleDarkReader && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  const nextDark = !preferDarkReader;
                  setPreferDarkReader(nextDark);
                  setErrorMsg(null);
                  setLoading(true);
                }}
                aria-label={
                  preferDarkReader
                    ? 'Switch to high-res Original view'
                    : 'Switch to OLED Dark Reader view'
                }
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '36px',
                  padding: '0 10px',
                  marginRight: '4px',
                  background: 'rgba(212, 168, 75, 0.14)',
                  border: '1px solid rgba(212, 168, 75, 0.45)',
                  borderRadius: '8px',
                  color: '#f4f1ea',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  WebkitTapHighlightColor: 'transparent',
                }}
              >
                {preferDarkReader ? 'Original' : 'Dark'}
              </button>
            )}

            {showZoomControls && (
              <>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: '44px',
                    minHeight: '44px',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '10px',
                    color: zoom <= MIN_ZOOM ? 'rgba(255, 255, 255, 0.28)' : '#f4f1ea',
                    cursor: zoom <= MIN_ZOOM ? 'default' : 'pointer',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                >
                  <Minus size={17} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: '44px',
                    minHeight: '44px',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '10px',
                    color: zoom >= MAX_ZOOM ? 'rgba(255, 255, 255, 0.28)' : '#f4f1ea',
                    cursor: zoom >= MAX_ZOOM ? 'default' : 'pointer',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                >
                  <Plus size={17} aria-hidden="true" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleShareOrExternal()}
              aria-label="Share or open externally"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: '44px',
                minHeight: '44px',
                background: 'transparent',
                border: 'none',
                borderRadius: '10px',
                color: '#d4a84b',
                cursor: 'pointer',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              <Share size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <div
        ref={scrollContainerRef}
        style={{
          flex: 1,
          minHeight: 0,
          width: '100%',
          background: '#000000',
          overflowY: 'auto',
          overflowX: zoom > 1 ? 'auto' : 'hidden',
          WebkitOverflowScrolling: 'touch',
          paddingBottom: 'max(20px, env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* Loading State */}
        {loading && (
          <div
            role="status"
            aria-live="polite"
            style={{
              height: '100%',
              minHeight: '260px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '14px',
              padding: '24px',
              textAlign: 'center',
            }}
          >
            <Loader2
              size={28}
              aria-hidden="true"
              style={{
                color: '#d4a84b',
                animation: 'phoenixViewerSpin 0.9s linear infinite',
              }}
            />
            <span
              style={{
                fontSize: '14px',
                fontWeight: 500,
                color: '#d7d3c8',
              }}
            >
              {loadingLabel}
            </span>
          </div>
        )}

        {/* Error State */}
        {!loading && errorMsg && (
          <div
            role="alert"
            style={{
              height: '100%',
              minHeight: '280px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '14px',
              padding: '28px 24px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                maxWidth: '340px',
                width: '100%',
                background: '#0a0a0d',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '16px',
                padding: '22px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <span
                style={{
                  fontSize: '15px',
                  fontWeight: 700,
                  color: '#f4f1ea',
                }}
              >
                Couldn&apos;t load file
              </span>
              <p
                style={{
                  margin: 0,
                  fontSize: '13px',
                  lineHeight: 1.45,
                  color: '#9ca3af',
                }}
              >
                {errorMsg}
              </p>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  width: '100%',
                  marginTop: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={handleRetry}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    width: '100%',
                    minHeight: '46px',
                    padding: '0 16px',
                    borderRadius: '12px',
                    border: 'none',
                    background: '#d4a84b',
                    color: '#000000',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  <span>Retry</span>
                </button>
                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => triggerHaptic('light')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    width: '100%',
                    minHeight: '44px',
                    padding: '0 16px',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: 'transparent',
                    color: '#f4f1ea',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    textDecoration: 'none',
                    boxSizing: 'border-box',
                  }}
                >
                  <span>Open in Safari</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        )}

        {/* PDF Virtualized Canvas List */}
        {!loading && !errorMsg && resolvedMode === 'pdf' && pdfDoc && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: zoom > 1 ? 'flex-start' : 'center',
              gap: '12px',
              padding: '12px 8px 20px',
              minWidth: zoom > 1 ? 'max-content' : '100%',
              boxSizing: 'border-box',
            }}
          >
            {pageNumbers.map((pageNumber) => {
              let nearVisible = Math.abs(pageNumber - currentPage) <= 1;
              if (!nearVisible) {
                for (const vis of visiblePages) {
                  if (Math.abs(pageNumber - vis) <= 1) {
                    nearVisible = true;
                    break;
                  }
                }
              }
              const shouldRelease = Math.abs(pageNumber - currentPage) > RELEASE_PAGE_DISTANCE;

              return (
                <PdfPageCanvas
                  key={pageNumber}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNumber}
                  baseWidth={basePdfWidth}
                  zoom={zoom}
                  defaultAspectRatio={defaultAspectRatio}
                  shouldRender={nearVisible}
                  shouldRelease={shouldRelease}
                  registerPageEl={registerPageEl}
                />
              );
            })}
          </div>
        )}

        {/* Image Native OLED Viewer */}
        {!loading && !errorMsg && resolvedMode === 'image' && imageObjectUrl && (
          <div
            style={{
              minHeight: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: zoom > 1 ? 'flex-start' : 'center',
              justifyContent: 'center',
              padding: '12px 8px 24px',
              boxSizing: 'border-box',
            }}
          >
            <img
              src={imageObjectUrl}
              alt={file.title}
              onClick={handleToggleImageZoom}
              style={{
                display: 'block',
                width: zoom === 1 ? '100%' : `${Math.round(basePdfWidth * zoom)}px`,
                maxWidth: zoom === 1 ? `${basePdfWidth}px` : 'none',
                height: 'auto',
                borderRadius: '6px',
                cursor: zoom > 1 ? 'zoom-out' : 'zoom-in',
                userSelect: 'none',
                WebkitUserSelect: 'none',
              }}
            />
          </div>
        )}

        {/* Native High-Res Client-Side PowerPoint Renderer (Zero Watermark, Offline-Ready) */}
        {!loading && !errorMsg && resolvedMode === 'pptx-native' && officeBuffer && (
          <Suspense
            fallback={
              <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
                Loading high-res slide engine...
              </div>
            }
          >
            <LazyNativePptxView
              buffer={officeBuffer}
              containerWidth={containerWidth}
              zoom={zoom}
              onSlideCount={setNativeSlideCount}
              onError={() => {
                setPreferDarkReader(true);
                setLoading(true);
              }}
            />
          </Suspense>
        )}

        {/* Native High-Res Client-Side Word Renderer (Zero Watermark, Offline-Ready) */}
        {!loading && !errorMsg && resolvedMode === 'docx-native' && officeBuffer && (
          <Suspense
            fallback={
              <div style={{ padding: '24px', textAlign: 'center', color: '#9ca3af', fontSize: '13px' }}>
                Loading high-res document engine...
              </div>
            }
          >
            <LazyNativeDocxView
              buffer={officeBuffer}
              containerWidth={containerWidth}
              zoom={zoom}
              onError={() => {
                setPreferDarkReader(true);
                setLoading(true);
              }}
            />
          </Suspense>
        )}

        {/* Microsoft Office Online Full-Fidelity Embed (Legacy .ppt/.doc/.xls) */}
        {!loading && !errorMsg && resolvedMode === 'office-embed' && officeEmbedUrl && (
          <div
            style={{
              position: 'relative',
              width: '100%',
              height: '100%',
              minHeight: '100%',
              background: '#000000',
              overflow: 'hidden',
            }}
          >
            {!embedLoaded && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 2,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '12px',
                  background: '#000000',
                  pointerEvents: 'none',
                }}
              >
                <Loader2
                  size={28}
                  style={{
                    color: '#d4a84b',
                    animation: 'phoenixViewerSpin 0.9s linear infinite',
                  }}
                  aria-hidden="true"
                />
                <span style={{ fontSize: '13.5px', fontWeight: 500, color: '#d1d5db' }}>
                  Loading original {officeBadge.label} layout...
                </span>
              </div>
            )}
            <iframe
              src={officeEmbedUrl}
              title={file.title}
              onLoad={() => setEmbedLoaded(true)}
              allowFullScreen
              style={{
                display: 'block',
                width: '100%',
                height: '100%',
                border: 'none',
                background: '#ffffff',
              }}
            />
          </div>
        )}

        {/* DOCX Native In-App OLED Viewer */}
        {!loading && !errorMsg && resolvedMode === 'docx' && docxHtml !== null && (
          <div
            style={{
              width: '100%',
              maxWidth: '760px',
              margin: '0 auto',
              padding: '16px 14px 36px',
              boxSizing: 'border-box',
              fontSize: `${Math.round(14.5 * zoom * 10) / 10}px`,
            }}
          >
            <style>{`
              .phoenix-docx-body {
                color: #f4f1ea;
                line-height: 1.65;
                word-break: break-word;
              }
              .phoenix-docx-body h1,
              .phoenix-docx-body h2,
              .phoenix-docx-body h3,
              .phoenix-docx-body h4 {
                color: #f9f6ef;
                margin: 1.15em 0 0.45em;
                line-height: 1.3;
                font-weight: 700;
              }
              .phoenix-docx-body h1 { font-size: 1.45em; border-bottom: 1px solid rgba(255,255,255,0.12); padding-bottom: 0.25em; }
              .phoenix-docx-body h2 { font-size: 1.22em; color: #e8c775; }
              .phoenix-docx-body h3 { font-size: 1.08em; }
              .phoenix-docx-body p { margin: 0.55em 0; }
              .phoenix-docx-body ul, .phoenix-docx-body ol { margin: 0.5em 0 0.7em; padding-left: 1.35em; }
              .phoenix-docx-body li { margin: 0.25em 0; }
              .phoenix-docx-body a { color: #d4a84b; text-decoration: underline; }
              .phoenix-docx-body img { max-width: 100%; height: auto; border-radius: 8px; margin: 10px 0; display: block; }
              .phoenix-docx-body table {
                width: 100%;
                border-collapse: collapse;
                margin: 12px 0;
                display: block;
                overflow-x: auto;
                -webkit-overflow-scrolling: touch;
                font-size: 0.92em;
              }
              .phoenix-docx-body th, .phoenix-docx-body td {
                border: 1px solid rgba(255,255,255,0.16);
                padding: 7px 9px;
                text-align: left;
                vertical-align: top;
              }
              .phoenix-docx-body th {
                background: rgba(212,168,75,0.14);
                color: #f4f1ea;
                font-weight: 700;
              }
              .phoenix-docx-body pre, .phoenix-docx-body code {
                font-family: var(--font-mono, ui-monospace, SFMono-Regular, monospace);
                background: rgba(255,255,255,0.07);
                border-radius: 5px;
              }
              .phoenix-docx-body code { padding: 1px 4px; font-size: 0.92em; }
              .phoenix-docx-body pre { padding: 10px 12px; overflow-x: auto; }
              .phoenix-docx-body blockquote {
                margin: 10px 0;
                padding: 6px 12px;
                border-left: 3px solid #d4a84b;
                background: rgba(255,255,255,0.04);
                color: #d1d5db;
              }
            `}</style>
            <div
              className="phoenix-docx-body"
              style={{
                background: '#08080b',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '14px',
                padding: '18px 16px',
              }}
              dangerouslySetInnerHTML={{
                __html:
                  docxHtml.trim().length > 0
                    ? docxHtml
                    : '<p>This document appears to be empty.</p>',
              }}
            />
          </div>
        )}

        {/* PPTX Native In-App OLED Slide Deck */}
        {!loading && !errorMsg && resolvedMode === 'pptx' && pptxSlides.length > 0 && (
          <div
            style={{
              width: '100%',
              maxWidth: '760px',
              margin: '0 auto',
              padding: '14px 12px 36px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              fontSize: `${Math.round(14.5 * zoom * 10) / 10}px`,
            }}
          >
            {pptxSlides.map((slide) => (
              <section
                key={slide.index}
                aria-label={`Slide ${slide.index}`}
                style={{
                  background: '#08080b',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  borderRadius: '14px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                    paddingBottom: '8px',
                  }}
                >
                  <h2
                    style={{
                      margin: 0,
                      fontSize: '1.15em',
                      fontWeight: 700,
                      color: '#f4f1ea',
                      lineHeight: 1.3,
                      wordBreak: 'break-word',
                    }}
                  >
                    {slide.title}
                  </h2>
                  <span
                    style={{
                      flexShrink: 0,
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#d4a84b',
                      padding: '2px 7px',
                      borderRadius: '6px',
                      background: 'rgba(212, 168, 75, 0.12)',
                      border: '1px solid rgba(212, 168, 75, 0.3)',
                      fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
                    }}
                  >
                    {slide.index} / {pptxSlides.length}
                  </span>
                </div>

                {slide.blocks.map((block, bIdx) => {
                  if (block.kind === 'paragraph') {
                    return (
                      <p
                        key={bIdx}
                        style={{
                          margin: 0,
                          lineHeight: 1.55,
                          color: '#e5e7eb',
                          paddingLeft: block.isBullet ? '14px' : 0,
                          textIndent: block.isBullet ? '-10px' : 0,
                          wordBreak: 'break-word',
                        }}
                      >
                        {block.isBullet ? `• ${block.text}` : block.text}
                      </p>
                    );
                  }
                  return (
                    <div key={bIdx} style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '0.9em',
                        }}
                      >
                        <tbody>
                          {block.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  style={{
                                    border: '1px solid rgba(255,255,255,0.14)',
                                    padding: '6px 8px',
                                    background:
                                      rIdx === 0 ? 'rgba(212,168,75,0.12)' : 'transparent',
                                    fontWeight: rIdx === 0 ? 700 : 400,
                                    color: '#f4f1ea',
                                  }}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}

                {slide.images.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
                    {slide.images.map((src, imgIdx) => (
                      <img
                        key={imgIdx}
                        src={src}
                        alt={`Slide ${slide.index} visual ${imgIdx + 1}`}
                        style={{
                          maxWidth: '100%',
                          height: 'auto',
                          borderRadius: '8px',
                          border: '1px solid rgba(255,255,255,0.08)',
                        }}
                      />
                    ))}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        {/* XLSX / CSV Native In-App OLED Spreadsheet Viewer */}
        {!loading && !errorMsg && resolvedMode === 'xlsx' && sheets.length > 0 && (
          <div
            style={{
              width: '100%',
              maxWidth: '960px',
              margin: '0 auto',
              padding: '12px 10px 36px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
              fontSize: `${Math.round(13.5 * zoom * 10) / 10}px`,
            }}
          >
            {sheets.length > 1 && (
              <div
                role="tablist"
                aria-label="Spreadsheet tabs"
                style={{
                  display: 'flex',
                  gap: '6px',
                  overflowX: 'auto',
                  WebkitOverflowScrolling: 'touch',
                  paddingBottom: '4px',
                }}
              >
                {sheets.map((sh, idx) => {
                  const active = idx === activeSheetIdx;
                  return (
                    <button
                      key={sh.name + idx}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        triggerHaptic('light');
                        setActiveSheetIdx(idx);
                      }}
                      style={{
                        minHeight: '40px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: active
                          ? '1px solid rgba(212, 168, 75, 0.7)'
                          : '1px solid rgba(255, 255, 255, 0.14)',
                        background: active ? 'rgba(212, 168, 75, 0.18)' : '#0a0a0e',
                        color: active ? '#f4f1ea' : '#9ca3af',
                        fontSize: '12.5px',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                        cursor: 'pointer',
                      }}
                    >
                      {sh.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div
              style={{
                background: '#08080b',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '12px',
                overflowX: 'auto',
                WebkitOverflowScrolling: 'touch',
              }}
            >
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                }}
              >
                <tbody>
                  {(sheets[activeSheetIdx]?.rows ?? []).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          style={{
                            border: '1px solid rgba(255, 255, 255, 0.1)',
                            padding: '7px 10px',
                            background:
                              rIdx === 0
                                ? 'rgba(212, 168, 75, 0.14)'
                                : rIdx % 2 === 1
                                  ? 'rgba(255, 255, 255, 0.02)'
                                  : 'transparent',
                            fontWeight: rIdx === 0 ? 700 : 400,
                            color: '#f4f1ea',
                            whiteSpace: 'pre-wrap',
                            minWidth: '72px',
                          }}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Plain Text / Code Native In-App OLED Viewer */}
        {!loading && !errorMsg && resolvedMode === 'text' && textContent !== null && (
          <div
            style={{
              width: '100%',
              maxWidth: '820px',
              margin: '0 auto',
              padding: '14px 12px 36px',
              boxSizing: 'border-box',
            }}
          >
            <pre
              style={{
                margin: 0,
                background: '#08080b',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '14px',
                padding: '16px 14px',
                color: '#f4f1ea',
                fontSize: `${Math.round(13 * zoom * 10) / 10}px`,
                lineHeight: 1.55,
                fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                overflowX: 'auto',
              }}
            >
              {textContent}
            </pre>
          </div>
        )}

        {/* Office / Other File Native Quick Look Card */}
        {!loading && !errorMsg && resolvedMode === 'office' && (
          <div
            style={{
              height: '100%',
              minHeight: '320px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px 18px',
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                width: '100%',
                maxWidth: '380px',
                background: '#08080b',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '18px',
                padding: '26px 22px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '14px',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '14px',
                  background: `${officeBadge.color}18`,
                  border: `1px solid ${officeBadge.color}55`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: officeBadge.color,
                }}
              >
                <FileText size={26} aria-hidden="true" />
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <span
                  style={{
                    padding: '3px 9px',
                    borderRadius: '6px',
                    border: `1px solid ${officeBadge.color}80`,
                    color: officeBadge.color,
                    fontSize: '11px',
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
                  }}
                >
                  {officeBadge.label}
                </span>
                {formattedSize && (
                  <span
                    style={{
                      fontSize: '12px',
                      color: '#9ca3af',
                      fontFamily: 'var(--font-mono, ui-monospace, SFMono-Regular, monospace)',
                    }}
                  >
                    {formattedSize}
                  </span>
                )}
              </div>

              <h2
                style={{
                  margin: 0,
                  fontSize: '16px',
                  fontWeight: 700,
                  color: '#f4f1ea',
                  lineHeight: 1.35,
                  wordBreak: 'break-word',
                }}
              >
                {file.title}
              </h2>

              <p
                style={{
                  margin: 0,
                  fontSize: '13px',
                  lineHeight: 1.45,
                  color: '#9ca3af',
                }}
              >
                Open natively with iOS Quick Look &amp; Files for full formatting and slide
                playback.
              </p>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  width: '100%',
                  marginTop: '6px',
                }}
              >
                <a
                  href={file.url}
                  download={file.title}
                  onClick={() => triggerHaptic('light')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    width: '100%',
                    minHeight: '48px',
                    padding: '0 16px',
                    borderRadius: '12px',
                    background: '#d4a84b',
                    color: '#000000',
                    fontSize: '14px',
                    fontWeight: 700,
                    textDecoration: 'none',
                    boxSizing: 'border-box',
                  }}
                >
                  <Download size={16} aria-hidden="true" />
                  <span>Download / Open in Files</span>
                </a>

                <a
                  href={file.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => triggerHaptic('light')}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    width: '100%',
                    minHeight: '46px',
                    padding: '0 16px',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    background: 'rgba(255, 255, 255, 0.04)',
                    color: '#f4f1ea',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    textDecoration: 'none',
                    boxSizing: 'border-box',
                  }}
                >
                  <span>Open in Safari</span>
                  <ExternalLink size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      <style>{`@keyframes phoenixViewerSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  if (typeof document === 'undefined') {
    return overlay;
  }

  return createPortal(overlay, document.body);
};

export const InAppFileViewer: React.FC<InAppFileViewerProps> = ({ file, onClose }) => {
  const [retryToken, setRetryToken] = useState(0);

  return (
    <InAppFileViewerSession
      key={`${file.url}::${retryToken}`}
      file={file}
      onClose={onClose}
      onRetry={() => setRetryToken((t) => t + 1)}
    />
  );
};

export default InAppFileViewer;
