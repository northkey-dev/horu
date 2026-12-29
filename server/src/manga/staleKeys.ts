// Some sources (MangaFire) sign their requests with keys the site replaces every day or two. The extension
// keeps them in memory and would read them again on the site's "key_retired" answer (403), but Suwayomi takes
// every 403 of a site behind Cloudflare for a challenge and fails with a CloudflareBypassException first.
// The old keys then stay until Suwayomi starts again, so Horu restarts it and asks once more.

const COOLDOWN_MS = 3600_000;

export const looksLikeStaleKeys = (message: string): boolean => /CloudflareBypassException|key_retired/.test(message);

type Options = {
  /** Only a Suwayomi that Horu started itself can be restarted. */
  canRestart: () => boolean;
  restart: () => Promise<void>;
  now?: () => number;
};

/** Runs a call to Suwayomi, with one restart and a second try when the source's keys look out of date. */
export function withFreshKeys({ canRestart, restart, now = Date.now }: Options): <T>(call: () => Promise<T>) => Promise<T> {
  let restarts = 0;
  let last = -Infinity;
  let running: Promise<void> | undefined;

  return async (call) => {
    const before = restarts;
    try {
      return await call();
    } catch (err) {
      if (restarts === before) {
        // A real Cloudflare block gives the same error and a restart does not help: not again within the hour.
        if (!looksLikeStaleKeys((err as Error).message) || !canRestart() || now() - last < COOLDOWN_MS) throw err;
        restarts++;
        last = now();
        running = restart();
      }
      // Restarted for this call, or for another one meanwhile (which cut this one off, or it still had the old keys).
      await running;
      return call();
    }
  };
}
