const StorageModule = {
  safeParse(raw, fallback) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  },

  // Generic helpers for Loans & Farm modules
  getList(key) {
    return this.safeParse(localStorage.getItem(key), []);
  },

  saveList(key, list) {
    localStorage.setItem(key, JSON.stringify(list));
  },

  addToList(key, item) {
    const list = this.getList(key);
    list.unshift(item);
    this.saveList(key, list);
    return list;
  },

  deleteFromList(key, id) {
    const list = this.getList(key).filter(item => String(item.id) !== String(id));
    this.saveList(key, list);
    return list;
  },

  // Money Tracker methods
  getAll() {
    return this.getList(Config.STORAGE_KEY);
  },

  saveAll(list) {
    this.saveList(Config.STORAGE_KEY, list);
  },

  add(tx) {
    const list = this.getAll();
    list.unshift(tx);
    this.saveAll(list);
    this.queueUpsert(tx);
  },

  getQueue() {
    return this.getList(Config.QUEUE_KEY);
  },

  queueUpsert(tx) {
    const queue = this.getQueue().filter(item => String(item.id) !== String(tx.id));
    queue.push(tx);
    this.saveList(Config.QUEUE_KEY, queue);
  },

  removeFromQueue(ids) {
    const idSet = new Set(ids.map(String));
    const remaining = this.getQueue().filter(item => !idSet.has(String(item.id)));
    this.saveList(Config.QUEUE_KEY, remaining);
  },

  clearQueue() {
    localStorage.setItem(Config.QUEUE_KEY, '[]');
  },

  mergeRemote(remoteList) {
    if (!Array.isArray(remoteList)) return this.getAll();
    const pendingIds = new Set(this.getQueue().map(item => String(item.id)));
    const mergedMap = new Map();

    remoteList.forEach(item => {
      if (item && item.id !== undefined) {
        mergedMap.set(String(item.id), item);
      }
    });

    this.getAll().forEach(localItem => {
      const id = String(localItem.id);
      if (pendingIds.has(id) || !mergedMap.has(id)) {
        mergedMap.set(id, localItem);
      }
    });

    const merged = Array.from(mergedMap.values()).sort((a, b) => {
      const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateDiff !== 0) return dateDiff;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });

    this.saveAll(merged);
    return merged;
  }
};
