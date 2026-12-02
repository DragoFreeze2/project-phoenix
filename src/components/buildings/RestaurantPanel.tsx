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
      {/* Signature Smokehouse Ember Top Hero */}
      <div
        style={{
          background:
            'linear-gradient(180deg, rgba(234, 88, 12, 0.16) 0%, rgba(11, 14, 22, 0) 100%)',
          flexShrink: 0,
        }}
      >
        <header
          className="th-header"
          style={{
            background: 'transparent',
            borderBottom: 'none',
            padding: '10px 16px 12px',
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
            <h2 className="th-date-title" style={{ letterSpacing: '-0.02em' }}>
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
                background: 'rgba(234, 88, 12, 0.12)',
                border: '1px solid rgba(249, 115, 22, 0.32)',
                gap: 6,
              }}
            >
              <Flame size={14} color="#f97316" aria-hidden="true" />
              <span className="mono" style={{ color: '#fed7aa' }}>
                {totalFollowers.toLocaleString()}
              </span>
            </div>

            {onClose && (
              <button
                type="button"
                className="cal-circle-btn th-close-btn"
                aria-label="Close Restaurant HQ"
                onClick={onClose}
                style={{
                  width: 44,
                  height: 44,
                  minWidth: 44,
                  minHeight: 44,
                }}
              >
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </header>

        {/* Crisp Underline Tabs Highlighted in Warm Ember */}
        <div
          role="tablist"
          aria-label="Ember Smoke & Flavor sections"
          onKeyDown={handleTabKeyDown}
          style={{
            display: 'flex',
            alignItems: 'stretch',
            padding: '0 14px',
            borderBottom: '1px solid var(--cal-line)',
            gap: 6,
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
                onClick={() => setTab(t.id)}
                style={{
                  position: 'relative',
                  flex: 1,
                  minWidth: 0,
                  minHeight: 46,
                  padding: '10px 12px',
                  background: 'transparent',
                  border: 'none',
                  color: active ? '#fb923c' : 'var(--cal-muted)',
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
                      background: active ? 'rgba(249, 115, 22, 0.16)' : 'rgba(255, 255, 255, 0.06)',
                      color: active ? '#fdba74' : 'var(--cal-muted)',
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
                      height: 3,
                      borderRadius: '3px 3px 0 0',
                      background: '#f97316',
                      boxShadow: '0 0 10px rgba(249, 115, 22, 0.45)',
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
        style={
          onClose
            ? {
                padding: '14px 14px calc(24px + env(safe-area-inset-bottom, 0px))',
              }
            : {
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
