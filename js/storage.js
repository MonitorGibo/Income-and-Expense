const StorageModule = {
  getAll() {
    return JSON.parse(localStorage.getItem(Config.STORAGE_KEY) || '[]');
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
    return JSON.parse(localStorage.getItem(Config.QUEUE_KEY) || '[]');
  },
  queueUpsert(tx) {
    const queue = this.getQueue();
    queue.push(tx);
    localStorage.setItem(Config.QUEUE_KEY, JSON.stringify(queue));
  },
  clearQueue() {
    localStorage.setItem(Config.QUEUE_KEY, '[]');
  }
};
