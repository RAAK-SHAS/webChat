import { useEffect, useState } from 'react';
export const THEMES = ['violet', 'ocean', 'emerald', 'rose'] as const;
export type Theme = (typeof THEMES)[number];

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('pulse-theme') as Theme) || 'violet');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('pulse-theme', theme);
  }, [theme]);
  return { theme, setTheme };
}
