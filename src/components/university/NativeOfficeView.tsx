import React, { useEffect, useRef, useState } from 'react';

interface NativePptxViewProps {
  buffer: ArrayBuffer;
  containerWidth: number;
  zoom: number;
  onSlideCount?: (count: number) => void;
  onError: () => void;
}

export const NativePptxView: React.FC<NativePptxViewProps> = ({
  buffer,
  containerWidth,
  zoom,
  onSlideCount,
  onError,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [rendering, setRendering] = useState(true);

  // Render slides at a crisp base width (up to 920px on desktop, fit-width on mobile)
  const baseWidth = Math.max(280, Math.min(containerWidth - 16, 920));
  const targetWidth = Math.round(baseWidth * zoom);
  const targetHeight = Math.round((targetWidth * 9) / 16);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    let cancelled = false;
    let previewer: { destroy?: () => void; slideCount?: number } | null = null;
    el.innerHTML = '';

    void (async () => {
      try {
        const mod = await import('pptx-preview');
        if (cancelled || !hostRef.current) return;

        const instance = mod.init(hostRef.current, {
          width: targetWidth,
          height: targetHeight,
          mode: 'list',
        });
        previewer = instance;

        // Pass a fresh copy of the ArrayBuffer so repeated re-renders (e.g. zoom) never detach it
        await instance.preview(buffer.slice(0));
        if (cancelled) {
          instance.destroy?.();
          return;
        }

        if (typeof instance.slideCount === 'number' && instance.slideCount > 0) {
          onSlideCount?.(instance.slideCount);
        }
        setRendering(false);
      } catch {
        if (!cancelled) {
          setRendering(false);
          onError();
        }
      }
    })();

    return () => {
      cancelled = true;
      try {
        previewer?.destroy?.();
      } catch {
        // Ignore cleanup errors
      }
      if (el) el.innerHTML = '';
    };
  }, [buffer, targetWidth, targetHeight, onSlideCount, onError]);

  return (
    <div
      style={{
        width: '100%',
        minHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: zoom > 1 ? 'flex-start' : 'center',
        padding: '12px 8px 36px',
        boxSizing: 'border-box',
      }}
    >
      <style>{`
        .phoenix-pptx-host .pptx-preview-wrapper {
          background: transparent !important;
          padding: 0 !important;
          overflow: visible !important;
          height: auto !important;
        }
        .phoenix-pptx-host .pptx-preview-slide-wrapper {
          margin: 0 auto 14px !important;
          border-radius: 6px !important;
          overflow: hidden !important;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.55) !important;
          border: 1px solid rgba(255, 255, 255, 0.1) !important;
        }
      `}</style>
      {rendering && (
        <div
          style={{
            padding: '16px',
            fontSize: '13px',
            color: '#9ca3af',
          }}
        >
          Rendering high-res slides...
        </div>
      )}
      <div
        ref={hostRef}
        className="phoenix-pptx-host"
        style={{
          width: `${targetWidth}px`,
          maxWidth: zoom === 1 ? '100%' : 'none',
        }}
      />
    </div>
  );
};

interface NativeDocxViewProps {
  buffer: ArrayBuffer;
  containerWidth: number;
  zoom: number;
  onError: () => void;
}

export const NativeDocxView: React.FC<NativeDocxViewProps> = ({
  buffer,
  containerWidth,
  zoom,
  onError,
}) => {
  const styleRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [pageNaturalWidth, setPageNaturalWidth] = useState<number>(794);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    const bodyEl = bodyRef.current;
    const styleEl = styleRef.current;
    if (!bodyEl || !styleEl) return;

    let cancelled = false;
    bodyEl.innerHTML = '';
    styleEl.innerHTML = '';

    void (async () => {
      try {
        const docxPreview = await import('docx-preview');
        if (cancelled || !bodyRef.current || !styleRef.current) return;

        await docxPreview.renderAsync(buffer.slice(0), bodyRef.current, styleRef.current, {
          className: 'phoenix-docx-native',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          ignoreFonts: false,
          breakPages: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
        });

        if (cancelled || !bodyRef.current) return;

        const firstSection = bodyRef.current.querySelector('section.phoenix-docx-native') as HTMLElement | null;
        if (firstSection && firstSection.offsetWidth > 200) {
          setPageNaturalWidth(firstSection.offsetWidth);
        }
        setRendering(false);
      } catch {
        if (!cancelled) {
          setRendering(false);
          onError();
        }
      }
    })();

    return () => {
      cancelled = true;
      if (bodyEl) bodyEl.innerHTML = '';
      if (styleEl) styleEl.innerHTML = '';
    };
  }, [buffer, onError]);

  const availableWidth = Math.max(280, containerWidth - 16);
  const baseScale = Math.min(1, availableWidth / Math.max(pageNaturalWidth, 320));
  const finalScale = Math.round(baseScale * zoom * 1000) / 1000;

  return (
    <div
      style={{
        width: '100%',
        minHeight: '100%',
        padding: '10px 8px 36px',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        alignItems: zoom > 1 ? 'flex-start' : 'center',
      }}
    >
      <style>{`
        .phoenix-docx-native-wrapper {
          background: transparent !important;
          padding: 0 !important;
          display: flex !important;
          flex-direction: column !important;
          align-items: center !important;
          gap: 12px !important;
        }
        .phoenix-docx-native-wrapper > section.phoenix-docx-native {
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.55) !important;
          margin-bottom: 0 !important;
          border-radius: 4px !important;
        }
      `}</style>
      <div ref={styleRef} />
      {rendering && (
        <div style={{ padding: '16px', fontSize: '13px', color: '#9ca3af' }}>
          Rendering high-res document...
        </div>
      )}
      <div
        style={{
          width: `${Math.round(pageNaturalWidth * finalScale)}px`,
          overflow: 'visible',
        }}
      >
        <div
          ref={bodyRef}
          style={{
            width: `${pageNaturalWidth}px`,
            transform: `scale(${finalScale})`,
            transformOrigin: 'top left',
          }}
        />
      </div>
    </div>
  );
};
