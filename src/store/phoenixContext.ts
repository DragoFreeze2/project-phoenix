import { createContext, useContext } from 'react';
import type {
  BuildingId,
  PhoenixState,
  ReelScriptItem,
  SocialChannel,
  SocialPlatform,
  SocialSnapshot,
} from '../types/phoenix';

export interface PhoenixContextValue {
  state: PhoenixState;
  todayKey: string;
  todaySalesReps: number;
  updateState: (updater: (prev: PhoenixState) => PhoenixState) => void;
  addKickUpMilestone: (title: string) => void;
  deleteKickUpMilestone: (id: string) => void;
  toggleKickUpMilestone: (id: string) => void;
  toggleDojoLesson: (lessonId: string) => void;
  updateSocialChannel: (
    id: SocialPlatform,
    patch: Partial<Omit<SocialChannel, 'id' | 'history'>>
  ) => void;
  logSocialSnapshot: (
    id: SocialPlatform,
    snap: Omit<SocialSnapshot, 'date'> & { date?: string }
  ) => void;
  saveReelScript: (item: Omit<ReelScriptItem, 'id' | 'date'>) => void;
  updateReelScriptStatus: (id: string, status: ReelScriptItem['status']) => void;
  deleteReelScript: (id: string) => void;
  updatePromiseText: (id: string, text: string) => void;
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
