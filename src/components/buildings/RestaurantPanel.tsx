import React, { useState } from 'react';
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
              <button
                type="button"
                className="cal-circle-btn th-close-btn"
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
                  background: '#111114',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  color: '#d1d1d6',
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Crisp Underline Tabs Highlighted in Restrained Ember Orange */}
        <div
          role="tablist"
          aria-label="Ember Smoke & Flavor sections"
          onKeyDown={handleTabKeyDown}
          style={{
            display: 'flex',
            alignItems: 'stretch',
            padding: '0 14px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            gap: 6,
            background: '#000000',
          }}
        >
          {TABS.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(t.id)}
                style={{
                  position: 'relative',
                  flex: 1,
                  minWidth: 0,
                  minHeight: 46,
                  padding: '10px 12px',
                  background: 'transparent',
                  border: 'none',
                  color: active ? '#fb923c' : '#8e8e93',
                  fontSize: 14.5,
                  fontWeight: active ? 700 : 600,
                  whiteSpace: 'nowrap',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  transition: 'color 0.15s ease',
                }}
              >
                <span>{t.label}</span>
                {t.id === 'reel' && state.reelScripts.length > 0 ? (
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: 999,
                      background: active ? 'rgba(249, 115, 22, 0.14)' : '#111114',
                      border: active
                        ? '1px solid rgba(249, 115, 22, 0.28)'
                        : '1px solid rgba(255, 255, 255, 0.08)',
                      color: active ? '#fb923c' : '#8e8e93',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {state.reelScripts.length}
                  </span>
                ) : null}
                {active && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: 16,
                      right: 16,
                      bottom: 0,
                      height: 2,
                      borderRadius: '2px 2px 0 0',
                      background: '#f97316',
                    }}
                  />
                )}
              </button>
            );
          })}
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
