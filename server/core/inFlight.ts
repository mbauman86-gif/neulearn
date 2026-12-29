// Share one running promise per key, so a double tap gets the same answer as the first
// tap instead of starting the work twice.
const running = new Map<string, Promise<unknown>>();

export function shareInFlight<T>(key: string, start: () => Promise<T>): Promise<T> {
  const existing = running.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = start().finally(() => running.delete(key));
  running.set(key, promise);
  return promise;
}
