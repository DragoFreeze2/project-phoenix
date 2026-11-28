import { createContext, useContext } from 'react';
import type { BuildingId, PhoenixState } from '../types/phoenix';

export interface PhoenixContextValue {
  state: PhoenixState;
  todayKey: string;
  updateState: (updater: (prev: PhoenixState) => PhoenixState) => void;
  resetAllData: () => void;
  importJsonState: (jsonStr: string) => { ok: boolean; error?: string };
  phoenixScore: number;
  buildingVitality: Record<BuildingId, number>;
}

export const PhoenixContext = createContext<PhoenixContextValue | null>(null);

export function usePhoenix() {
  const ctx = useContext(PhoenixContext);
  if (!ctx) throw new Error('usePhoenix must be used inside PhoenixProvider');
  return ctx;
}
