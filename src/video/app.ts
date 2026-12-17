import '../ui/tokens.css';
import '../ui/fonts.css';
import '../ui/styles.css';
import './video.css';
import { applyHeaderTheme, bindHeaderMenu, bindPrivatePrivacy } from '../ui/shell.ts';
import { bindToolSearch } from '../ui/tool-search.ts';
import { readInitialTheme, saveThemePreference } from '../ui/theme.ts';
import { required } from '../ui/dom.ts';
import { bindVideoCatalog } from './catalog.ts';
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
bindVideoCatalog(lang, import.meta.env.BASE_URL);
bindVideoInspector(lang);
bindVideoConverter(lang);
bindVideoFrames(lang);
bindSlideshow(lang);
bindVideoSplit(lang);

// On short screens Start can be visible while Cancel and all feedback are below the fold.
// Reveal a new state once. Never move focus or follow individual progress updates.
const statusLine = document.querySelector<HTMLElement>('.video-panel .video-status');
if (statusLine) {
  const panel = statusLine.closest('.video-panel')!;
  const start = document.getElementById(statusLine.id.replace(/-status$/, '-start'));
  const picker = panel.querySelector('.video-file-picker');
  let previous: string | undefined;
  let workingScroll = 0;
  new MutationObserver(() => {
    const state = statusLine.dataset.state;
    const wasWorking = previous === 'working';
    previous = state;
    if (!state || (state === 'working' && wasWorking) || (state === 'idle' && !wasWorking)) return;
    // A user who scrolled away during conversion should stay where they are.
    if (wasWorking && Math.abs(scrollY - workingScroll) > 2) return;
    if (state === 'working') workingScroll = scrollY;
    if (!matchMedia('(max-width: 767px)').matches || document.querySelector('dialog[open]')) return;
    const header = Math.max(0, document.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0);
    const visible = (el: Element | null) => {
      const rect = el?.getBoundingClientRect();
      return rect && rect.bottom > header && rect.top < innerHeight;
    };
    if (!visible(start) && !visible(statusLine) && !((!start || state === 'error' && !wasWorking) && visible(picker))) return;
    const line = statusLine.getBoundingClientRect();
    const bottom = state === 'ready' ? panel.querySelector('a[download]')?.getBoundingClientRect().bottom ?? line.bottom : line.bottom;
    if (bottom <= innerHeight && line.top >= header) return;
    const delta = Math.min(line.top - header - 12, bottom - innerHeight + 12);
    window.scrollBy({ top: delta, behavior: 'instant' });
    if (state === 'working') workingScroll = scrollY;
  }).observe(statusLine, { attributes: true, attributeFilter: ['data-state'] });
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', {
      scope: import.meta.env.BASE_URL,
      updateViaCache: 'none',
    }).then(registration => registration.update().catch(() => undefined)).catch(() => undefined);
  }, { once: true });
}

