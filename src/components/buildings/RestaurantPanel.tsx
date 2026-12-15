import React, { useState } from 'react';
import { Button as GlassButton, SegmentedControl as GlassSegmented } from 'glisse';
import { Flame, X } from 'lucide-react';
import { triggerHaptic } from '../../services/haptics';
import { usePhoenix } from '../../store/phoenixContext';
import { ReelStudio } from '../restaurant/ReelStudio';
import { SocialsDashboard } from '../restaurant/SocialsDashboard';

export interface RestaurantPanelProps {
  onClose?: () => void;
}

type RestaurantTab = 'socials' | 'reel';

const TABS: Array<{ id: RestaurantTab; label: string }> = [
  { id: 'socials', label: 'Socials' },
  { id: 'reel', label: 'Reel Agent' },
];

const ESF_OLED_VARS = {
  '--cal-bg': '#000000',
  '--cal-surface': '#0c0c0e',
  '--cal-card': '#0c0c0e',
  '--cal-card-hover': '#141418',
  '--cal-soft': '#111114',
  '--cal-input': '#08080a',
  '--cal-line': 'rgba(255, 255, 255, 0.08)',
  '--cal-line-strong': 'rgba(255, 255, 255, 0.14)',
  '--cal-ink': '#f5f5f7',
  '--cal-ink-soft': '#d1d1d6',
  '--cal-muted': '#8e8e93',
  '--cal-blue': '#f97316',
  '--cal-blue-solid': '#f97316',
  '--cal-red': '#ef4444',
} as React.CSSProperties;

export const RestaurantPanel: React.FC<RestaurantPanelProps> = ({ onClose }) => {
  const { state } = usePhoenix();
  const [tab, setTab] = useState<RestaurantTab>('socials');

  const selectTab = (next: RestaurantTab) => {
    if (next !== tab) {
      triggerHaptic('light');
      setTab(next);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = TABS.findIndex((t) => t.id === tab);
    const nextIdx =
      e.key === 'ArrowRight'
        ? (idx + 1) % TABS.length
        : (idx - 1 + TABS.length) % TABS.length;
    selectTab(TABS[nextIdx].id);
  };

  const totalFollowers = state.socialChannels
    .filter((c) => c.id !== 'google_maps')
    .reduce((sum, c) => sum + (c.followers || 0), 0);

  return (
    <div
      className="caliber-app th-cal-app esf-oled"
      style={{
        ...ESF_OLED_VARS,
        background: '#000000',
        overflowX: 'hidden',
        maxWidth: '100%',
        ...(onClose
          ? undefined
          : {
              overflowY: 'visible',
              borderRadius: 16,
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }),
      }}
    >
      {/* Minimal Pitch-Black OLED Header with Ember Accent */}
      <div
        style={{
          background: '#000000',
          flexShrink: 0,
        }}
      >
        <header
          className="th-header"
          style={{
            background: '#000000',
            borderBottom: 'none',
            padding: '10px 16px 10px',
          }}
        >
          <div className="th-header-left">
            <div
              className="th-eyebrow"
              style={{
                color: '#fb923c',
                letterSpacing: '0.09em',
              }}
            >
              EMBER SMOKE &amp; FLAVOR · HQ
            </div>
            <h2
              className="th-date-title"
              style={{ color: '#f5f5f7', letterSpacing: '-0.02em' }}
            >
              Growth &amp; Reels
            </h2>
          </div>

          <div className="th-header-right">
            <div
              className="th-score-pill"
              title="Total followers across IG, TikTok & Facebook"
              style={{
                height: 34,
                padding: '0 11px',
                background: '#0c0c0e',
                border: '1px solid rgba(249, 115, 22, 0.28)',
                gap: 6,
              }}
            >
              <Flame size={14} color="#f97316" aria-hidden="true" />
              <span
                className="mono"
                style={{ color: '#fb923c', fontVariantNumeric: 'tabular-nums' }}
              >
                {totalFollowers.toLocaleString()}
              </span>
            </div>

            {onClose && (
              <GlassButton
                variant="glass"
                size="lg"
                tint="#f4f1ea"
                icon={<X size={17} aria-hidden="true" />}
                aria-label="Close Restaurant HQ"
                onClick={() => {
                  triggerHaptic('light');
                  onClose();
                }}
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                }}
              />
            )}
          </div>
        </header>

        {/* Native iOS 26 Liquid Glass Segmented Tabs */}
        <div
          style={{
            padding: '8px 14px 10px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: '#000000',
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          <GlassSegmented
            className="phoenix-seg-2"
            size="lg"
            aria-label="Ember Smoke & Flavor sections"
            onKeyDown={handleTabKeyDown}
            value={tab}
            onValueChange={(val) => selectTab(val as typeof tab)}
            items={TABS.map((t) => ({
              value: t.id,
              label:
                t.id === 'reel' && state.reelScripts.length > 0
                  ? `${t.label} (${state.reelScripts.length})`
                  : t.label,
            }))}
          />
        </div>
      </div>

      {/* Main Content */}
      <div
        className="cal-scroll-body th-scroll"
        onSubmitCapture={() => triggerHaptic('success')}
        style={
          onClose
            ? {
                background: '#000000',
                overflowX: 'hidden',
                padding: '14px 14px calc(24px + env(safe-area-inset-bottom, 0px))',
              }
            : {
                background: '#000000',
                overflowX: 'hidden',
                overflowY: 'visible',
                padding: '14px 14px calc(20px + env(safe-area-inset-bottom, 0px))',
              }
        }
      >
        {tab === 'socials' ? <SocialsDashboard /> : <ReelStudio />}
      </div>
    </div>
  );
};
