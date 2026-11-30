import React, { useEffect, useState } from 'react';
import { ArrowLeft, Compass, Navigation } from 'lucide-react';

interface QiblaCompassViewProps {
  cityLabel: string;
  qiblaDegrees: number;
  onBack: () => void;
}

interface DeviceOrientationWithCompass extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

export const QiblaCompassView: React.FC<QiblaCompassViewProps> = ({
  cityLabel,
  qiblaDegrees,
  onBack,
}) => {
  const [heading, setHeading] = useState<number | null>(null);
  const [sensorActive, setSensorActive] = useState(false);
  const [sensorError, setSensorError] = useState<string | null>(null);

  useEffect(() => {
    if (!sensorActive) return;
    const handleOrientation = (evt: DeviceOrientationEvent) => {
      const e = evt as DeviceOrientationWithCompass;
      if (typeof e.webkitCompassHeading === 'number' && Number.isFinite(e.webkitCompassHeading)) {
        setHeading(e.webkitCompassHeading);
      } else if (typeof evt.alpha === 'number' && Number.isFinite(evt.alpha)) {
        setHeading((360 - evt.alpha) % 360);
      }
    };
    window.addEventListener('deviceorientation', handleOrientation, true);
    return () => window.removeEventListener('deviceorientation', handleOrientation, true);
  }, [sensorActive]);

  const enableLiveCompass = async () => {
    setSensorError(null);
    try {
      const ctor = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof ctor?.requestPermission === 'function') {
        const res = await ctor.requestPermission();
        if (res !== 'granted') {
          setSensorError('Compass permission was denied in iOS Safari settings.');
          return;
        }
      }
      setSensorActive(true);
    } catch {
      setSensorError('Live compass sensor is unavailable on this browser. Use the static bearing below.');
    }
  };

  const roundedQibla = Math.round(qiblaDegrees);
  const relativeAngle =
    heading !== null ? ((qiblaDegrees - heading + 540) % 360) - 180 : qiblaDegrees;
  const isAligned = heading !== null && Math.abs(relativeAngle) <= 6;
  const dialRotation = heading !== null ? -heading : 0;

  return (
    <div className="cal-screen masjid-screen">
      <header className="cal-topbar">
        <button type="button" className="cal-circle-btn" aria-label="Back to Masjid" onClick={onBack}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        <h2 className="cal-topbar-title">Qibla Compass</h2>
        <span style={{ width: 38 }} aria-hidden="true" />
      </header>

      <div className="cal-scroll-body" style={{ alignItems: 'center' }}>
        <div className="cal-card" style={{ width: '100%', alignItems: 'center', padding: '22px 16px', gap: 18 }}>
          <div style={{ textAlign: 'center' }}>
            <span className="masjid-emerald-badge">{cityLabel}</span>
            <h3 className="cal-card-title" style={{ marginTop: 10, fontSize: 22 }}>
              {roundedQibla}° SSW
            </h3>
            <p className="cal-card-sub">
              {isAligned
                ? 'Facing the Kaaba — Qibla aligned'
                : heading !== null
                  ? `Turn ${relativeAngle > 0 ? 'right' : 'left'} ${Math.abs(Math.round(relativeAngle))}°`
                  : 'Tap Enable Live Compass and hold your phone flat'}
            </p>
          </div>

          {/* Compass Dial */}
          <div className={`masjid-compass-shell ${isAligned ? 'aligned' : ''}`}>
            <div className="masjid-compass-top-caret" aria-hidden="true" />
            <div
              className="masjid-compass-dial"
              style={{ transform: `rotate(${dialRotation}deg)` }}
            >
              <span className="masjid-cardinal n">N</span>
              <span className="masjid-cardinal e">E</span>
              <span className="masjid-cardinal s">S</span>
              <span className="masjid-cardinal w">W</span>

              {/* Qibla Bearing Pointer fixed at qiblaDegrees on the rotating rose */}
              <div
                className="masjid-qibla-arm"
                style={{ transform: `rotate(${qiblaDegrees}deg)` }}
              >
                <div className="masjid-kaaba-badge" title="Kaaba">🕋</div>
                <div className="masjid-qibla-line" />
              </div>
            </div>
            <div className="masjid-compass-hub">
              <Navigation size={20} style={{ color: isAligned ? '#22c55e' : '#f2f5fc' }} aria-hidden="true" />
            </div>
          </div>

          {!sensorActive ? (
            <button type="button" className="masjid-primary-btn" onClick={() => void enableLiveCompass()}>
              <Compass size={17} aria-hidden="true" />
              <span>Enable Live Compass</span>
            </button>
          ) : (
            <span className="cal-tiny-date">
              Live heading: {heading !== null ? `${Math.round(heading)}°` : 'Calibrating… move phone in a figure-8'}
            </span>
          )}

          {sensorError && (
            <p className="cal-card-sub" style={{ color: '#fbbf24', textAlign: 'center' }}>
              {sensorError}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
