import { create } from 'zustand';
import {
  DEFAULT_PREFERENCES,
  settingsRepository,
} from '../repositories/localStorageRepository';
import type { EditorPreferences, ThemeMode } from '../types';

interface SettingsStoreState {
  preferences: EditorPreferences;
  hydrated: boolean;
  hydrate: () => void;
  updatePreferences: (patch: Partial<EditorPreferences>) => void;
  setTheme: (theme: ThemeMode) => void;
  toggleSidebar: () => void;
  resetPreferences: () => void;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  preferences: DEFAULT_PREFERENCES,
  hydrated: false,

  hydrate: () => {
    const loaded = settingsRepository.get();
    set({ preferences: loaded, hydrated: true });
  },

  updatePreferences: (patch) => {
    const next = { ...get().preferences, ...patch };
    settingsRepository.save(next);
    set({ preferences: next });
  },

  setTheme: (theme) => {
    const next = { ...get().preferences, theme };
    settingsRepository.save(next);
    set({ preferences: next });
  },

  toggleSidebar: () => {
    const current = get().preferences;
    const next = { ...current, sidebarCollapsed: !current.sidebarCollapsed };
    settingsRepository.save(next);
    set({ preferences: next });
  },

  resetPreferences: () => {
    const next = settingsRepository.reset();
    set({ preferences: next });
  },
}));
