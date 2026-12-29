const StorageModule = {
  safeParse(raw, fallback) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  },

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

  // Generic Multi-Table Sync Ops Queue (upsert / delete)
  getSyncOps() {
    return this.getList(Config.SYNC_OPS_KEY);
  },

  queueOp(table, op, data) {
    const key = `${table}:${op}:${data.id}`;
    const ops = this.getSyncOps().filter(item => {
      return `${item.table}:${item.data.id}` !== `${table}:${data.id}`;
    });
    ops.push({ key, table, op, data });
    this.saveList(Config.SYNC_OPS_KEY, ops);
  },

  removeSyncOps(keys) {
    const keySet = new Set(keys);
    const remaining = this.getSyncOps().filter(item => !keySet.has(item.key));
    this.saveList(Config.SYNC_OPS_KEY, remaining);
  },

  mergeRemoteList(storageKey, tableName, remoteList) {
    if (!Array.isArray(remoteList)) return this.getList(storageKey);
    const pendingOps = this.getSyncOps().filter(o => o.table === tableName);
    const pendingUpsertIds = new Set(pendingOps.filter(o => o.op === 'upsert').map(o => String(o.data.id)));
    const pendingDeleteIds = new Set(pendingOps.filter(o => o.op === 'delete').map(o => String(o.data.id)));

    const mergedMap = new Map();
    remoteList.forEach(item => {
      if (!item || item.id === undefined) return;
      const id = String(item.id);
      if (pendingDeleteIds.has(id)) return;
      mergedMap.set(id, item);
    });

    this.getList(storageKey).forEach(localItem => {
      const id = String(localItem.id);
      if (pendingUpsertIds.has(id) || !mergedMap.has(id)) {
        if (!pendingDeleteIds.has(id)) mergedMap.set(id, localItem);
      }
    });

    const merged = Array.from(mergedMap.values()).sort((a, b) => {
      const dateDiff = String(b.date || b.start_date || '').localeCompare(String(a.date || a.start_date || ''));
      if (dateDiff !== 0) return dateDiff;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });

    this.saveList(storageKey, merged);
    return merged;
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
    const idx = list.findIndex(item => String(item.id) === String(tx.id));
    if (idx !== -1) list[idx] = tx;
    else list.unshift(tx);
    this.saveAll(list);
    this.queueUpsert(tx);
  },

  deleteTx(id) {
    this.deleteFromList(Config.STORAGE_KEY, id);
    // Remove from upsert queue if it wasn't pushed yet
    this.removeFromQueue([id]);
    this.queueOp(Config.TABLE_NAME, 'delete', { id });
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
    const pendingDeleteIds = new Set(
      this.getSyncOps()
        .filter(o => o.table === Config.TABLE_NAME && o.op === 'delete')
        .map(o => String(o.data.id))
    );
    const mergedMap = new Map();

    remoteList.forEach(item => {
      if (!item || item.id === undefined) return;
      const id = String(item.id);
      if (pendingDeleteIds.has(id)) return;
      mergedMap.set(id, item);
    });

    this.getAll().forEach(localItem => {
      const id = String(localItem.id);
      if (pendingDeleteIds.has(id)) return;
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
