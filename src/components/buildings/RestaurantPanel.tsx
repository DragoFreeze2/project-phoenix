import React, { useState } from 'react';
import { Flame, X } from 'lucide-react';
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

const CALIBER_FALLBACK_VARS = {
  '--cal-bg': '#0b0e16',
  '--cal-surface': '#101420',
  '--cal-card': '#151a27',
  '--cal-card-hover': '#1b2234',
  '--cal-soft': '#1d2436',
  '--cal-input': '#0d111b',
  '--cal-line': 'rgba(255, 255, 255, 0.075)',
  '--cal-line-strong': 'rgba(255, 255, 255, 0.13)',
  '--cal-ink': '#f2f5fc',
  '--cal-ink-soft': '#c7d1e6',
  '--cal-muted': '#8693b0',
  '--cal-blue': '#5ea0ff',
  '--cal-blue-solid': '#2f6fed',
  '--cal-red': '#f44348',
} as React.CSSProperties;

export const RestaurantPanel: React.FC<RestaurantPanelProps> = ({ onClose }) => {
  const { state } = usePhoenix();
  const [tab, setTab] = useState<RestaurantTab>('socials');

  const handleTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const idx = TABS.findIndex((t) => t.id === tab);
    const nextIdx =
      e.key === 'ArrowRight'
        ? (idx + 1) % TABS.length
        : (idx - 1 + TABS.length) % TABS.length;
    setTab(TABS[nextIdx].id);
  };

  const totalFollowers = state.socialChannels
    .filter((c) => c.id !== 'google_maps')
    .reduce((sum, c) => sum + (c.followers || 0), 0);

  return (
    <div
      className="caliber-app th-cal-app"
      style={{
        ...CALIBER_FALLBACK_VARS,
        ...(onClose
          ? undefined
          : {
              overflow: 'visible',
              borderRadius: 16,
              border: '1px solid var(--cal-line)',
            }),
      }}
    >
      {/* Caliber Header */}
      <header className="th-header">
        <div className="th-header-left">
          <div className="th-eyebrow">EMBER SMOKE &amp; FLAVOR · HQ</div>
          <h2 className="th-date-title">Growth &amp; Reels</h2>
        </div>

        <div className="th-header-right">
          <div className="th-score-pill" title="Total followers across IG, TikTok & Facebook">
            <Flame size={13} color="#ef6d48" aria-hidden="true" />
            <span className="mono">{totalFollowers.toLocaleString()}</span>
          </div>

          {onClose && (
            <button
              type="button"
              className="cal-circle-btn th-close-btn"
              aria-label="Close Restaurant HQ"
              onClick={onClose}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* 2 Clean Caliber Underline Tabs */}
      <div
        className="cal-underline-tabs"
        role="tablist"
        aria-label="Ember Smoke & Flavor sections"
        onKeyDown={handleTabKeyDown}
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`cal-underline-tab ${active ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.id === 'reel' && state.reelScripts.length > 0 ? (
                <span className="mono" style={{ marginLeft: 6, fontSize: 11, opacity: 0.75 }}>
                  ({state.reelScripts.length})
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <div
        className="cal-scroll-body th-scroll"
        style={
          onClose
            ? undefined
            : {
                overflowY: 'visible',
                paddingBottom: 16,
              }
        }
      >
        {tab === 'socials' ? <SocialsDashboard /> : <ReelStudio />}
      </div>
    </div>
  );
};
