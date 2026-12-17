/** Limite por propriedade no processo do Railway, compartilhado entre site, checkout e painel. */
export function createArtaxBudget({ now = Date.now, limit = 90 } = {}) {
  const calls = [];
  let pauseUntil = 0;
  return {
    take() {
      const at = now();
      if (at < pauseUntil) return false;
      while (calls.length && at - calls[0] >= 60000) calls.shift();
      if (calls.length >= limit) return false;
      calls.push(at);
      return true;
    },
    pause() { pauseUntil = now() + 60000; },
  };
}
