import { videoLimits } from './limits.ts';

// Only entries created by the VIDEO writer belong to its retention sweep.
export function videoOutputTimestamp(name: string): number | undefined {
  if (!name.startsWith(videoLimits.opfsTempPrefix)) return;
  const suffix = name.slice(videoLimits.opfsTempPrefix.length);
  const match = /^([1-9]\d*)-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.tmp$/i.exec(suffix);
  const timestamp = Number(match?.[1]);
  return Number.isSafeInteger(timestamp) ? timestamp : undefined;
}

export async function releaseVideoOutput(name: string | undefined): Promise<void> {
  if (!name || videoOutputTimestamp(name) === undefined) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(name);
  } catch {
    // A later conversion retries stale-file cleanup if removal was interrupted.
  }
}
