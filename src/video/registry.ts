import type { Lang } from '../i18n.ts';

export const videoTools = [
  {
    id: 'video-inspector',
    route: 'inspector',
    icon: 'video',
    category: 'inspect',
    ru: ['Информация о видео', 'Узнайте контейнер, кодеки, разрешение, частоту кадров и аудиодорожки.', 'MP4 · MOV · MKV · WebM · TS'],
    en: ['Video inspector', 'Inspect the container, codecs, resolution, frame rate and audio tracks.', 'MP4 · MOV · MKV · WebM · TS'],
  },
] as const;

export type VideoToolId = typeof videoTools[number]['id'];
export type VideoRoute = typeof videoTools[number]['route'];

export function videoToolPath(route: VideoRoute, lang: Lang) {
  return (lang === 'en' ? '/en/' : '/') + route + '/';
}

export function videoToolCopy(route: VideoRoute, lang: Lang) {
  return videoTools.find(tool => tool.route === route)![lang];
}
