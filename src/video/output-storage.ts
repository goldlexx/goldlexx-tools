import { videoLimits } from './limits.ts';

export async function releaseVideoOutput(name: string | undefined): Promise<void> {
  if (!name || !name.startsWith(videoLimits.opfsTempPrefix) || !/^[a-z0-9-]+\.tmp$/i.test(name)) return;
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(name);
  } catch {
    // A later conversion retries stale-file cleanup if removal was interrupted.
  }
}
