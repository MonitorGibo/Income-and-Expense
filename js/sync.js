const SyncModule = {
  isSyncing: false,

  // Only include Authorization: Bearer for legacy JWT keys (eyJ...); sb_publishable_ uses apikey header cleanly
  getHeaders(extra = {}) {
    const key = Config.SUPABASE_ANON_KEY;
    const headers = {
      'Content-Type': 'application/json',
      apikey: key,
      ...extra
    };
    if (key.startsWith('eyJ')) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  },

  pendingCount() {
    return StorageModule.getQueue().length + StorageModule.getSyncOps().length;
  },

  async syncPending() {
    if (!navigator.onLine) {
      UIModule.updateStatus();
      return { ok: false, reason: 'offline' };
    }
    if (this.isSyncing) return { ok: false, reason: 'busy' };

    const txQueue = StorageModule.getQueue();
    const opsQueue = StorageModule.getSyncOps();

    if ((!txQueue.length && !opsQueue.length) || Config.SUPABASE_URL.includes('YOUR_PROJECT_ID')) {
      UIModule.updateStatus();
      return { ok: true, count: 0 };
    }

    this.isSyncing = true;
    UIModule.updateStatus('Syncing...', 'online');

    let hadError = false;
    let syncedCount = 0;

    try {
      // 1. Push Money Tracker transactions
      if (txQueue.length) {
        const sentIds = txQueue.map(item => String(item.id));
        const res = await fetch(`${Config.SUPABASE_URL}/rest/v1/${Config.TABLE_NAME}`, {
          method: 'POST',
          headers: this.getHeaders({ Prefer: 'resolution=merge-duplicates' }),
          body: JSON.stringify(txQueue)
        });

        if (res.ok) {
          StorageModule.removeFromQueue(sentIds);
          syncedCount += sentIds.length;
        } else {
          hadError = true;
          const errText = await res.text().catch(() => '');
          console.error(`Transactions sync failed (${res.status}):`, errText);
        }
      }

      // 2. Push Loans, Loan Payments, Farm Records & Encrypted Virtual Cards ops
      if (opsQueue.length) {
        const doneKeys = [];
        for (const item of opsQueue) {
          try {
            let res;
            if (item.op === 'delete') {
              const delUrl = `${Config.SUPABASE_URL}/rest/v1/${item.table}?id=eq.${encodeURIComponent(item.data.id)}`;
              res = await fetch(delUrl, {
                method: 'DELETE',
                headers: this.getHeaders()
              });
            } else {
              const upUrl = `${Config.SUPABASE_URL}/rest/v1/${item.table}`;
              res = await fetch(upUrl, {
                method: 'POST',
                headers: this.getHeaders({ Prefer: 'resolution=merge-duplicates' }),
                body: JSON.stringify([item.data])
              });
            }

            if (res.ok) {
              doneKeys.push(item.key);
              syncedCount += 1;
            } else {
              hadError = true;
              const errText = await res.text().catch(() => '');
              console.error(`Sync ${item.table} ${item.op} failed (${res.status}):`, errText);
            }
          } catch (err) {
            hadError = true;
            console.warn(`Sync ${item.table} error:`, err);
          }
        }
        if (doneKeys.length) StorageModule.removeSyncOps(doneKeys);
      }

      const remaining = this.pendingCount();
      if (hadError) {
        UIModule.updateStatus(`Sync Failed (${remaining} pending)`, 'offline');
        return { ok: false, count: syncedCount };
      }

      UIModule.updateStatus(
        remaining ? `Online • Pending: ${remaining}` : 'Online • Synced',
        'online'
      );
      return { ok: true, count: syncedCount };
    } catch (err) {
      console.warn('Sync failed:', err);
      UIModule.updateStatus(`Sync Failed (${this.pendingCount()} pending)`, 'offline');
      return { ok: false, error: err.message };
    } finally {
      this.isSyncing = false;
    }
  },

  async fetchTable(tableName, orderBy) {
    const query = orderBy ? `?select=*&order=${orderBy}` : '?select=*';
    const res = await fetch(`${Config.SUPABASE_URL}/rest/v1/${tableName}${query}`, {
      method: 'GET',
      headers: this.getHeaders()
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.warn(`Pull ${tableName} failed (${res.status}):`, errText);
      return null;
    }
    return res.json();
  },

  async pullRemote() {
    if (!navigator.onLine || Config.SUPABASE_URL.includes('YOUR_PROJECT_ID')) {
      return { ok: false, reason: 'offline' };
    }

    try {
      const [txRows, loanRows, payRows, farmRows, cardRows] = await Promise.all([
        this.fetchTable(Config.TABLE_NAME, 'date.desc'),
        this.fetchTable(Config.LOANS_TABLE, 'start_date.desc'),
        this.fetchTable(Config.LOAN_PAYMENTS_TABLE, 'date.desc'),
        this.fetchTable(Config.FARM_TABLE, 'date.desc'),
        this.fetchTable(Config.CARDS_TABLE, 'name.asc')
      ]);

      if (txRows) StorageModule.mergeRemote(txRows);
      if (loanRows) StorageModule.mergeRemoteList(Config.LOANS_KEY, Config.LOANS_TABLE, loanRows);
      if (payRows) StorageModule.mergeRemoteList(Config.LOAN_PAYMENTS_KEY, Config.LOAN_PAYMENTS_TABLE, payRows);
      if (farmRows) StorageModule.mergeRemoteList(Config.FARM_KEY, Config.FARM_TABLE, farmRows);
      if (cardRows) StorageModule.mergeRemoteList(Config.CARDS_KEY, Config.CARDS_TABLE, cardRows);

      // Re-render all workspaces so every screen matches Supabase immediately
      UIModule.render(StorageModule.getAll());
      if (typeof LoansModule !== 'undefined') LoansModule.render();
      if (typeof FarmModule !== 'undefined') FarmModule.render();
      if (typeof OverviewModule !== 'undefined') OverviewModule.render();

      return { ok: true };
    } catch (err) {
      console.warn('Pull failed:', err);
      return { ok: false, error: err.message };
    }
  },

  async syncAll() {
    await this.syncPending();
    await this.pullRemote();
  }
};
