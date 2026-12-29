const SyncModule = {
  isSyncing: false,

  async syncPending() {
    if (!navigator.onLine) {
      UIModule.updateStatus();
      return { ok: false, reason: 'offline' };
    }
    if (this.isSyncing) return { ok: false, reason: 'busy' };

    const queue = StorageModule.getQueue();
    if (!queue.length || Config.SUPABASE_URL.includes('YOUR_PROJECT_ID')) {
      UIModule.updateStatus();
      return { ok: true, count: 0 };
    }

    this.isSyncing = true;
    UIModule.updateStatus('Syncing...', 'online');

    const sentIds = queue.map(item => String(item.id));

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

      if (res.ok) {
        StorageModule.removeFromQueue(sentIds);
        const remaining = StorageModule.getQueue().length;
        UIModule.updateStatus(
          remaining ? `Online • Pending: ${remaining}` : 'Online • Synced',
          'online'
        );
        return { ok: true, count: sentIds.length };
      }

      const errText = await res.text().catch(() => '');
      console.error(`Supabase sync failed (${res.status}):`, errText);
      UIModule.updateStatus(`Sync Failed (${queue.length} pending)`, 'offline');
      return { ok: false, status: res.status, error: errText };
    } catch (err) {
      console.warn('Sync failed, retrying when online:', err);
      UIModule.updateStatus(`Sync Failed (${queue.length} pending)`, 'offline');
      return { ok: false, error: err.message };
    } finally {
      this.isSyncing = false;
    }
  },

  async pullRemote() {
    if (!navigator.onLine || Config.SUPABASE_URL.includes('YOUR_PROJECT_ID')) {
      return { ok: false, reason: 'offline' };
    }

    try {
      const url = `${Config.SUPABASE_URL}/rest/v1/${Config.TABLE_NAME}?select=*&order=date.desc`;
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          apikey: Config.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${Config.SUPABASE_ANON_KEY}`
        }
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        console.warn(`Supabase pull failed (${res.status}):`, errText);
        return { ok: false, status: res.status };
      }

      const rows = await res.json();
      const merged = StorageModule.mergeRemote(rows);
      UIModule.render(merged);
      return { ok: true, count: rows.length };
    } catch (err) {
      console.warn('Pull failed:', err);
      return { ok: false, error: err.message };
    }
  }
};
