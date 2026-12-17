export const formats = {
  audio: { convert: ['m4a-to-mp3','wav-to-mp3','mp3-to-wav','ogg-to-mp3','flac-to-mp3'], extract: ['mp4-to-mp3'] },
  photo: { convert: ['avif-to-jpg','webp-to-jpg','png-to-jpg','jpg-to-png','png-to-webp'], 'photo-to-pdf': ['jpg-to-pdf','png-to-pdf'] },
  documents: { 'documents/pdf-to-images': ['pdf-to-jpg','pdf-to-png'] },
  video: { converter: ['mov-to-mp4','mp4-to-webm'] },
};

export function displayFormat(value:string) {
  return value === 'webp' ? 'WebP' : value === 'webm' ? 'WebM' : value.toUpperCase();
}

export function formatLinks(route:string, slugs:string[], lang:string) {
  const up = '../'.repeat(route.split('/').length);
  return `<nav class="container workspace-help" aria-label="${lang==='ru'?'Форматы':'Formats'}">${slugs.map(slug =>
    `<a class="btn btn--ghost btn--sm" href="${up}${slug}/">${slug.split('-to-').map(displayFormat).join(' → ')}</a>`).join(' ')}</nav>`;
}

// A fragment is never part of a canonical URL or sent with the HTTP request.
export function preserveOutput(outputs:string[]) {
  if(!outputs.some(output=>location.hash==='#output-'+output)) return;
  for(const link of document.querySelectorAll<HTMLAnchorElement>('a[data-lang-switch]')) link.hash=location.hash;
}
