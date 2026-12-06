export type HapticStyle = 'light' | 'medium' | 'bead' | 'success';

const VIBRATION_PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 8,
  bead: 10,
  medium: 16,
  success: [12, 55, 22],
};

let iosSwitchLabel: HTMLLabelElement | null = null;
let successTimerId: number | null = null;

function ensureIosTapticSwitch(): HTMLLabelElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (iosSwitchLabel && document.body.contains(iosSwitchLabel)) {
    return iosSwitchLabel;
  }

  try {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.position = 'fixed';
    label.style.left = '-9999px';
    label.style.top = '0';
    label.style.opacity = '0';
    label.style.pointerEvents = 'none';
    label.style.width = '1px';
    label.style.height = '1px';
    label.style.overflow = 'hidden';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', '');
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');

    label.appendChild(input);
    document.body.appendChild(label);
    iosSwitchLabel = label;
    return label;
  } catch {
    return null;
  }
}

function pulseIosSwitch(label: HTMLLabelElement): void {
  try {
    label.click();
  } catch {
    // Ignore restricted environments
  }
}

/**
 * Triggers real native iOS Safari 17.4+ Taptic Engine feedback via a hidden
 * `<input type="checkbox" switch>` label click, paired with `navigator.vibrate`
 * fallback for Android / Web. Safe in SSR and non-supporting browsers.
 */
export function triggerHaptic(style: HapticStyle = 'light'): void {
  try {
    if (typeof document !== 'undefined') {
      const label = ensureIosTapticSwitch();
      if (label) {
        pulseIosSwitch(label);
        if (style === 'success' && typeof window !== 'undefined') {
          if (successTimerId !== null) {
            window.clearTimeout(successTimerId);
          }
          successTimerId = window.setTimeout(() => {
            successTimerId = null;
            if (iosSwitchLabel && document.body?.contains(iosSwitchLabel)) {
              pulseIosSwitch(iosSwitchLabel);
            }
          }, 70);
        }
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(VIBRATION_PATTERNS[style]);
    }
  } catch {
    // Never throw from tactile feedback
  }
}
