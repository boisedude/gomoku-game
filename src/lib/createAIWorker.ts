/**
 * Worker construction lives alone here so tests can stub it. jsdom has no
 * Worker, so under Vitest the client falls back to the synchronous search.
 */
export function createAIWorker(): Worker {
  return new Worker(new URL('../workers/ai.worker.ts', import.meta.url), { type: 'module' })
}
