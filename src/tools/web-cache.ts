// Read-only, in-memory, tied to this tool runtime. Permissions are checked
// before acquisition. Never transfer entries between tasks or identities.
type Entry<T> = {
  work: Promise<T>;
  abort: AbortController;
  subscribers: number;
  expires: number;
};

export function createWebCache() {
  const entries = new Map<string, Entry<unknown>>();
  return async function read<T>(key: string, refresh: boolean, signal: AbortSignal | undefined,
    run: (signal: AbortSignal) => Promise<T>, keep: (result: T) => boolean) {
    signal?.throwIfAborted();
    let entry = entries.get(key) as Entry<T> | undefined;
    if (!entry || refresh || Date.now() >= entry.expires) {
      const abort = new AbortController();
      const current: Entry<T> = { work: run(abort.signal), abort, subscribers: 0, expires: Infinity };
      const discard = () => { if (entries.get(key) === current) entries.delete(key); };
      entries.set(key, current);
      current.work.then(value => {
        current.expires = Date.now() + 60_000;
        if (!keep(value)) discard();
        if (entries.size > 16) {
          for (const [id, item] of entries) {
            if (item.expires !== Infinity) entries.delete(id);
            if (entries.size <= 16) break;
          }
        }
      }, discard);
      entry = current;
    }
    const active = entry;
    active.subscribers++;
    return new Promise<T>((resolve, reject) => {
      const cancel = () => reject(signal?.reason);
      signal?.addEventListener("abort", cancel, { once: true });
      active.work.then(resolve, reject).finally(() => signal?.removeEventListener("abort", cancel));
    }).finally(() => {
      active.subscribers--;
      if (!active.subscribers && active.expires === Infinity) {
        if (entries.get(key) === active) entries.delete(key);
        active.abort.abort();
      }
    });
  };
}
