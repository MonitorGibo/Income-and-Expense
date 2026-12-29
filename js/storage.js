const StorageModule = {
  safeParse(raw, fallback) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  },

  getAll() {
    return this.safeParse(localStorage.getItem(Config.STORAGE_KEY), []);
  },

  saveAll(list) {
    localStorage.setItem(Config.STORAGE_KEY, JSON.stringify(list));
  },

  add(tx) {
    const list = this.getAll();
    list.unshift(tx);
    this.saveAll(list);
    this.queueUpsert(tx);
  },

  getQueue() {
    return this.safeParse(localStorage.getItem(Config.QUEUE_KEY), []);
  },

  queueUpsert(tx) {
    const queue = this.getQueue().filter(item => String(item.id) !== String(tx.id));
    queue.push(tx);
    localStorage.setItem(Config.QUEUE_KEY, JSON.stringify(queue));
  },

  // Removes only the specific IDs that were confirmed uploaded to avoid losing items added mid-sync
  removeFromQueue(ids) {
    const idSet = new Set(ids.map(String));
    const remaining = this.getQueue().filter(item => !idSet.has(String(item.id)));
    localStorage.setItem(Config.QUEUE_KEY, JSON.stringify(remaining));
  },

  clearQueue() {
    localStorage.setItem(Config.QUEUE_KEY, '[]');
  },

  // Merge remote Supabase records with local data while preserving unsynced local items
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
