// Simula a API documental usada pelos adapters. Teste remoto separado exercita Firestore real.
export function fakeFirestore() {
  const records = new Map();
  let tail = Promise.resolve();
  const snapshot = (ref) => ({
    id: ref.id,
    exists: records.has(ref.path),
    data: () => structuredClone(records.get(ref.path)),
    ref,
  });
  const doc = (path) => ({
    path,
    id: path.split("/").at(-1),
    get: async () => snapshot(doc(path)),
    create: async (value) => {
      if (records.has(path)) throw new Error("ALREADY_EXISTS");
      records.set(path, structuredClone(value));
    },
    set: async (value) => records.set(path, structuredClone(value)),
    delete: async () => records.delete(path),
  });
  const collection = (name, filters = [], order, limit = Infinity) => {
    const q = {
      doc: (id) => doc(name + "/" + id),
      where: (key, op, value) =>
        collection(name, [...filters, { key, value }], order, limit),
      orderBy: (key) => collection(name, filters, key, limit),
      limit: (n) => collection(name, filters, order, n),
      get: async () => ({
        docs: [...records.keys()]
          .filter((p) => p.startsWith(name + "/"))
          .map((p) => snapshot(doc(p)))
          .filter((s) =>
            filters.every(
              (f) => s.data()[f.key] != null && s.data()[f.key] <= f.value,
            ),
          )
          .sort((a, b) => (a.data()[order] ?? 0) - (b.data()[order] ?? 0))
          .slice(0, limit),
      }),
    };
    return q;
  };
  return {
    records,
    collection,
    doc,
    runTransaction(fn) {
      const run = tail.then(async () => {
        const writes = [];
        const result = await fn({
          get: async (ref) => snapshot(ref),
          set: (ref, value) =>
            writes.push(() => records.set(ref.path, structuredClone(value))),
          create: (ref, value) => {
            if (records.has(ref.path)) throw new Error("ALREADY_EXISTS");
            writes.push(() => records.set(ref.path, structuredClone(value)));
          },
        });
        writes.forEach((write) => write());
        return result;
      });
      tail = run.catch(() => {});
      return run;
    },
  };
}
