const SyncModule = {
  async syncPending() {
    if (!navigator.onLine) return;
    const queue = StorageModule.getQueue();
    if (!queue.length || Config.SUPABASE_URL.includes('YOUR_PROJECT_ID')) return;

    try {
      const res = await fetch(`${Config.SUPABASE_URL}/rest/v1/${Config.TABLE_NAME}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: Config.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${Config.SUPABASE_ANON_KEY}`,
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify(queue)
      });
      if (res.ok) StorageModule.clearQueue();
    } catch (err) {
      console.warn('Sync failed, retrying when online:', err);
    }
  }
};
