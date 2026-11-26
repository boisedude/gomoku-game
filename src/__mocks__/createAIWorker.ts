/** Jest stand-in: no workers in tests, so the client answers synchronously. */
export function createAIWorker(): Worker {
  throw new Error('Workers are not available in tests')
}
