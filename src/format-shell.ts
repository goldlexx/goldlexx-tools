// The landing uses the shared controls, but never boots an editor or analytics.
import { detectLangFromPath } from './i18n.ts';
import { required } from './ui/dom.ts';
import { applyHeaderTheme, bindHeaderMenu, bindPrivatePrivacy, type Direction } from './ui/shell.ts';
import { readInitialTheme, saveThemePreference } from './ui/theme.ts';
import { bindToolSearch } from './ui/tool-search.ts';

const base = import.meta.env.BASE_URL;
const lang = detectLangFromPath(location.pathname, base);
const direction = document.documentElement.dataset.direction as Direction;
applyHeaderTheme(lang, readInitialTheme());
required('theme-toggle').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  applyHeaderTheme(lang, dark);
  saveThemePreference(dark);
});
bindHeaderMenu(required<HTMLButtonElement>('mobile-menu-toggle'), required('mobile-drawer'));
bindToolSearch(() => lang, base, () => direction);
bindPrivatePrivacy(() => lang, direction);
if (import.meta.env.PROD && 'serviceWorker' in navigator &&
    document.querySelector('meta[name="robots"][content="index,follow"]')) {
  void navigator.serviceWorker.register(base + 'sw.js', { scope: base, updateViaCache: 'none' })
    .catch(() => undefined);
}
