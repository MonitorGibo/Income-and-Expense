const SyncModule = {
  isSyncing: false,
  lastError: '',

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

  // Queue any existing local-only records (saved before v10) that are missing from Supabase
  queueMissingLocal(tableName, storageKey, remoteRows) {
    const localList = StorageModule.getList(storageKey);
    if (!localList.length) return 0;

    const remoteIds = new Set((remoteRows || []).map(r => String(r.id)));
    const pendingDeleteIds = new Set(
      StorageModule.getSyncOps()
        .filter(o => o.table === tableName && o.op === 'delete')
        .map(o => String(o.data.id))
    );

    let added = 0;
    localList.forEach(item => {
      if (!item || item.id === undefined) return;
      const id = String(item.id);
      if (!remoteIds.has(id) && !pendingDeleteIds.has(id)) {
        if (tableName === Config.TABLE_NAME) {
          StorageModule.queueUpsert(item);
        } else {
          StorageModule.queueOp(tableName, 'upsert', item);
        }
        added++;
      }
    });
    return added;
  },

  async syncPending(manual = false) {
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
    this.lastError = '';
    UIModule.updateStatus('Syncing...', 'online');

    let hadError = false;
    let syncedCount = 0;
    const errors = [];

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
          const msg = `${Config.TABLE_NAME} (${res.status}): ${errText.slice(0, 120)}`;
          errors.push(msg);
          console.error('Transactions sync failed:', msg);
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
              const msg = `${item.table} ${item.op} (${res.status}): ${errText.slice(0, 120)}`;
              if (!errors.includes(msg)) errors.push(msg);
              console.error('Sync failed:', msg);
            }
          } catch (err) {
            hadError = true;
            errors.push(`${item.table}: ${err.message}`);
          }
        }
        if (doneKeys.length) StorageModule.removeSyncOps(doneKeys);
      }

      const remaining = this.pendingCount();
      if (hadError) {
        this.lastError = errors.join('\n');
        UIModule.updateStatus(`Sync Failed (${remaining} pending)`, 'offline');
        if (manual) alert(`Sync Error:\n${this.lastError}`);
        return { ok: false, count: syncedCount, error: this.lastError };
      }

      UIModule.updateStatus(
        remaining ? `Online • Pending: ${remaining}` : 'Online • Synced',
        'online'
      );
      return { ok: true, count: syncedCount };
    } catch (err) {
      this.lastError = err.message;
      UIModule.updateStatus(`Sync Failed (${this.pendingCount()} pending)`, 'offline');
      if (manual) alert(`Sync Error:\n${err.message}`);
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
      return { ok: false, status: res.status, error: errText, rows: null };
    }
    return { ok: true, status: res.status, error: '', rows: await res.json() };
  },

  async pullRemote(manual = false) {
    if (!navigator.onLine || Config.SUPABASE_URL.includes('YOUR_PROJECT_ID')) {
      return { ok: false, reason: 'offline' };
    }

    try {
      const [txRes, loanRes, payRes, farmRes, cardRes] = await Promise.all([
        this.fetchTable(Config.TABLE_NAME, 'date.desc'),
        this.fetchTable(Config.LOANS_TABLE, 'start_date.desc'),
        this.fetchTable(Config.LOAN_PAYMENTS_TABLE, 'date.desc'),
        this.fetchTable(Config.FARM_TABLE, 'date.desc'),
        this.fetchTable(Config.CARDS_TABLE, 'name.asc')
      ]);

      // Backfill any older local records missing from Supabase so nothing stays trapped on one device
      let backfilled = 0;
      if (txRes.ok) {
        backfilled += this.queueMissingLocal(Config.TABLE_NAME, Config.STORAGE_KEY, txRes.rows);
        StorageModule.mergeRemote(txRes.rows);
      }
      if (loanRes.ok) {
        backfilled += this.queueMissingLocal(Config.LOANS_TABLE, Config.LOANS_KEY, loanRes.rows);
        StorageModule.mergeRemoteList(Config.LOANS_KEY, Config.LOANS_TABLE, loanRes.rows);
      }
      if (payRes.ok) {
        backfilled += this.queueMissingLocal(Config.LOAN_PAYMENTS_TABLE, Config.LOAN_PAYMENTS_KEY, payRes.rows);
        StorageModule.mergeRemoteList(Config.LOAN_PAYMENTS_KEY, Config.LOAN_PAYMENTS_TABLE, payRes.rows);
      }
      if (farmRes.ok) {
        backfilled += this.queueMissingLocal(Config.FARM_TABLE, Config.FARM_KEY, farmRes.rows);
        StorageModule.mergeRemoteList(Config.FARM_KEY, Config.FARM_TABLE, farmRes.rows);
      }
      if (cardRes.ok) {
        backfilled += this.queueMissingLocal(Config.CARDS_TABLE, Config.CARDS_KEY, cardRes.rows);
        StorageModule.mergeRemoteList(Config.CARDS_KEY, Config.CARDS_TABLE, cardRes.rows);
      }

      // Report missing tables / RLS errors clearly when user taps Sync manually
      const pullErrors = [];
      [
        [Config.TABLE_NAME, txRes],
        [Config.LOANS_TABLE, loanRes],
        [Config.LOAN_PAYMENTS_TABLE, payRes],
        [Config.FARM_TABLE, farmRes],
        [Config.CARDS_TABLE, cardRes]
      ].forEach(([name, r]) => {
        if (!r.ok) pullErrors.push(`${name} (${r.status}): ${String(r.error).slice(0, 100)}`);
      });

      UIModule.render(StorageModule.getAll());
      if (typeof LoansModule !== 'undefined') LoansModule.render();
      if (typeof FarmModule !== 'undefined') FarmModule.render();
      if (typeof OverviewModule !== 'undefined') OverviewModule.render();

      if (backfilled > 0) {
        await this.syncPending(manual);
      } else if (pullErrors.length && manual) {
        alert(`Supabase Table/Permission Error:\n${pullErrors.join('\n')}`);
      }

      return { ok: pullErrors.length === 0, backfilled, errors: pullErrors };
    } catch (err) {
      console.warn('Pull failed:', err);
      if (manual) alert(`Pull Error:\n${err.message}`);
      return { ok: false, error: err.message };
    }
  },

  async syncAll(manual = true) {
    await this.syncPending(manual);
    await this.pullRemote(manual);
  }
};
