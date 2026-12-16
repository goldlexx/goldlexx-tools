export function formatAudioBytes(lang:'ru'|'en', bytes:number) {
  const scale = bytes < 1024 ? 1 : bytes < 1024 ** 2 ? 1024 : 1024 ** 2;
  const unit = lang === 'ru'
    ? (scale === 1 ? 'Б' : scale === 1024 ? 'КиБ' : 'МиБ')
    : (scale === 1 ? 'B' : scale === 1024 ? 'KiB' : 'MiB');
  const value = scale === 1 ? String(bytes) : (bytes / scale).toFixed(1);
  return (lang === 'ru' ? value.replace('.', ',') : value) + ' ' + unit;
}
