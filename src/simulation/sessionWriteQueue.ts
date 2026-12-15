/** Order renderer writes; a failed save must not prevent a later retry. */
export function createSessionWriteQueue(write: (snapshot: string) => Promise<void>) {
  let tail = Promise.resolve();
  return {
    enqueue(snapshot: string) {
      const result = tail.then(() => write(snapshot));
      tail = result.catch(() => {});
      return result;
    },
    settled: () => tail,
  };
}

