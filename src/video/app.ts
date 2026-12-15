import '../ui/tokens.css';
import '../ui/fonts.css';
import '../ui/styles.css';
import './video.css';
import { applyHeaderTheme, bindHeaderMenu, bindPrivatePrivacy } from '../ui/shell.ts';
import { bindToolSearch } from '../ui/tool-search.ts';
import { readInitialTheme, saveThemePreference } from '../ui/theme.ts';
import { required } from '../ui/dom.ts';
import { bindVideoInspector } from './inspector.ts';
import { bindVideoSplit } from './split.ts';
import { bindSlideshow } from './slideshow.ts';
import { bindVideoFrames } from './frames.ts';
import { bindVideoConverter } from './converter.ts';

const lang = document.documentElement.lang === 'en' ? 'en' : 'ru';
const toggle = required<HTMLButtonElement>('theme-toggle');
applyHeaderTheme(lang, readInitialTheme());
toggle.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  applyHeaderTheme(lang, dark);
  saveThemePreference(dark);
});
bindHeaderMenu(required<HTMLButtonElement>('mobile-menu-toggle'), required('mobile-drawer'));
bindToolSearch(() => lang, import.meta.env.BASE_URL, () => 'video');
bindPrivatePrivacy(() => lang, 'video');
bindVideoInspector(lang);
bindVideoConverter(lang);
bindVideoFrames(lang);
bindSlideshow(lang);
bindVideoSplit(lang);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', {
      scope: import.meta.env.BASE_URL,
      updateViaCache: 'none',
    }).then(registration => registration.update().catch(() => undefined)).catch(() => undefined);
  }, { once: true });
}
