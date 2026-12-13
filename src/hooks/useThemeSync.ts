import { useEffect } from 'react';
import { useSettingsStore } from '../stores/useSettingsStore';

export function useThemeSync(): void {
  const theme = useSettingsStore((s) => s.preferences.theme);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const apply = () => {
      const shouldBeDark =
        theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', shouldBeDark);
    };

    apply();
    if (theme === 'system') {
      media.addEventListener('change', apply);
      return () => media.removeEventListener('change', apply);
    }
    return undefined;
  }, [theme]);
}
