const OverviewModule = {
  combinedChart: null,
  vaultPassword: null, // Kept in memory only while unlocked
  decryptedCache: {},  // cardId -> { accountNumber, username, password }
  pendingLogoDataUrl: '',

  init() {
    document.querySelectorAll('[data-ov-tab]').forEach(btn => {
      btn.addEventListener('click', () => this.goTab(btn.dataset.ovTab));
    });

    document.getElementById('ov-go-cards-btn').addEventListener('click', () => this.goTab('ov-tab-cards'));
    document.getElementById('ov-open-loans-btn').addEventListener('click', () => MenuModule.switchApp('loans'));
    document.getElementById('ov-open-farm-btn').addEventListener('click', () => MenuModule.switchApp('farm'));

    // Logo upload input & clear button
    const logoInput = document.getElementById('card-logo-file');
    const clearLogoBtn = document.getElementById('card-logo-clear');
    if (logoInput) {
      logoInput.addEventListener('change', async e => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await this.resizeLogoToDataUrl(file);
          this.pendingLogoDataUrl = dataUrl;
          this.updateLogoPreview(dataUrl);
        } catch {
          alert('Could not process that image. Please pick a smaller PNG/JPG.');
        }
      });
    }
    if (clearLogoBtn) {
      clearLogoBtn.addEventListener('click', () => {
        this.pendingLogoDataUrl = '';
        if (logoInput) logoInput.value = '';
        this.updateLogoPreview('');
      });
    }

    // Lock / Unlock button
    document.getElementById('vault-lock-btn').addEventListener('click', () => {
      if (this.vaultPassword) this.lockVault();
      else this.openUnlockModal();
    });

    // Unlock Modal events
    const unlockOverlay = document.getElementById('vault-unlock-overlay');
    document.getElementById('close-unlock-btn').addEventListener('click', () => {
      unlockOverlay.hidden = true;
      document.getElementById('unlock-error').hidden = true;
    });
    unlockOverlay.addEventListener('click', e => {
      if (e.target === unlockOverlay) unlockOverlay.hidden = true;
    });

    document.getElementById('vault-unlock-form').addEventListener('submit', async e => {
      e.preventDefault();
      const pw = document.getElementById('unlock-pw-input').value;
      const errEl = document.getElementById('unlock-error');
      errEl.hidden = true;

      const ok = await this.unlockVault(pw);
      if (!ok) {
        errEl.textContent = 'Incorrect master vault password.';
        errEl.hidden = false;
        return;
      }

      document.getElementById('unlock-pw-input').value = '';
      unlockOverlay.hidden = true;
      this.renderCards();
    });

    // Add / Edit Custom Card form
    document.getElementById('card-cancel-edit').addEventListener('click', () => this.resetCardForm());
    document.getElementById('card-form').addEventListener('submit', async e => {
      e.preventDefault();
      await this.handleSaveCard();
    });

    this.render();
  },

  resizeLogoToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const size = 128;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          // Center-crop square
          const min = Math.min(img.width, img.height);
          const sx = (img.width - min) / 2;
          const sy = (img.height - min) / 2;
          ctx.drawImage(img, sx, sy, min, min, 0, 0, size, size);
          resolve(canvas.toDataURL('image/webp', 0.82));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  },

  updateLogoPreview(dataUrl) {
    const prev = document.getElementById('card-logo-preview');
    const clearBtn = document.getElementById('card-logo-clear');
    if (!prev) return;
    if (dataUrl) {
      prev.innerHTML = `<img src="${UIModule.escapeHtml(dataUrl)}" alt="Logo preview" />`;
      if (clearBtn) clearBtn.hidden = false;
    } else {
      prev.innerHTML = `<span>Logo</span>`;
      if (clearBtn) clearBtn.hidden = true;
    }
  },

  goTab(tabId) {
    document.querySelectorAll('[data-ov-tab]').forEach(b => {
      b.classList.toggle('active', b.dataset.ovTab === tabId && !b.classList.contains('nav-fab'));
    });
    document.querySelectorAll('.ov-tab').forEach(t => {
      t.classList.toggle('active', t.id === tabId);
    });
    if (tabId === 'ov-tab-summary') setTimeout(() => this.resizeChart(), 40);
    if (tabId === 'ov-tab-cards') this.renderCards();
    if (tabId === 'ov-tab-add-card') {
      const pwInput = document.getElementById('card-vault-pw');
      if (this.vaultPassword && !pwInput.value) {
        pwInput.value = this.vaultPassword;
      }
    }
  },

  // --- Web Crypto AES-GCM Helpers ---
  bufToB64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    bytes.forEach(b => (bin += String.fromCharCode(b)));
    return btoa(bin);
  },

  b64ToBuf(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  },

  async deriveKey(password, saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    return crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes,
        iterations: 100000,
        hash: 'SHA-256'
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  },

  async encryptJson(obj, password) {
    if (!window.crypto || !crypto.subtle) {
      throw new Error('Encryption requires HTTPS (e.g. GitHub Pages) or localhost.');
    }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this.deriveKey(password, salt);
    const encoded = new TextEncoder().encode(JSON.stringify(obj));
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    return {
      salt: this.bufToB64(salt),
      iv: this.bufToB64(iv),
      data: this.bufToB64(cipher)
    };
  },

  async decryptJson(payload, password) {
    if (!window.crypto || !crypto.subtle) {
      throw new Error('Encryption requires HTTPS or localhost.');
    }
    const salt = new Uint8Array(this.b64ToBuf(payload.salt));
    const iv = new Uint8Array(this.b64ToBuf(payload.iv));
    const cipher = this.b64ToBuf(payload.data);
    const key = await this.deriveKey(password, salt);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
    return JSON.parse(new TextDecoder().decode(plainBuf));
  },

  getCards() {
    return StorageModule.getList(Config.CARDS_KEY);
  },

  saveCards(list) {
    StorageModule.saveList(Config.CARDS_KEY, list);
  },

  async unlockVault(password) {
    const cards = this.getCards();
    const canaryRaw = localStorage.getItem(Config.VAULT_CHECK_KEY);

    try {
      if (canaryRaw) {
        const canary = JSON.parse(canaryRaw);
        const res = await this.decryptJson(canary, password);
        if (res.ok !== true) return false;
      }

      const decrypted = {};
      for (const c of cards) {
        if (c.encrypted) {
          decrypted[c.id] = await this.decryptJson(c.encrypted, password);
        }
      }
      this.vaultPassword = password;
      this.decryptedCache = decrypted;
      return true;
    } catch {
      return false;
    }
  },

  lockVault() {
    this.vaultPassword = null;
    this.decryptedCache = {};
    this.renderCards();
  },

  openUnlockModal() {
    document.getElementById('unlock-error').hidden = true;
    document.getElementById('unlock-pw-input').value = '';
    document.getElementById('vault-unlock-overlay').hidden = false;
  },

  async handleSaveCard() {
    const editId = document.getElementById('card-edit-id').value;
    const name = document.getElementById('card-name').value.trim();
    const balance = parseFloat(document.getElementById('card-balance').value) || 0;
    const accountNumber = document.getElementById('card-number').value.trim();
    const username = document.getElementById('card-username').value.trim();
    const password = document.getElementById('card-password').value;
    const theme = document.getElementById('card-theme').value;
    const vaultPw = document.getElementById('card-vault-pw').value;

    if (!vaultPw) {
      alert('Please enter your Master Vault Password.');
      return;
    }

    const canaryRaw = localStorage.getItem(Config.VAULT_CHECK_KEY);
    if (canaryRaw) {
      try {
        const check = await this.decryptJson(JSON.parse(canaryRaw), vaultPw);
        if (check.ok !== true) throw new Error('bad');
      } catch {
        alert('Master Vault Password does not match your existing vault.');
        return;
      }
    } else {
      try {
        const canary = await this.encryptJson({ ok: true }, vaultPw);
        localStorage.setItem(Config.VAULT_CHECK_KEY, JSON.stringify(canary));
      } catch (err) {
        alert(err.message);
        return;
      }
    }

    const digits = accountNumber.replace(/\D/g, '');
    const last4 = digits.length >= 4 ? digits.slice(-4) : accountNumber.slice(-4);

    const encrypted = await this.encryptJson({ accountNumber, username, password }, vaultPw);
    const list = this.getCards();
    const id = editId || 'card_' + Date.now();

    const cardObj = {
      id,
      name,
      balance,
      last4,
      theme,
      logo_url: this.pendingLogoDataUrl || '',
      encrypted
    };

    if (editId) {
      const idx = list.findIndex(c => c.id === editId);
      if (idx !== -1) list[idx] = cardObj;
      else list.unshift(cardObj);
    } else {
      list.unshift(cardObj);
    }

    this.saveCards(list);
    StorageModule.queueOp(Config.CARDS_TABLE, 'upsert', cardObj);
    SyncModule.syncPending();

    this.vaultPassword = vaultPw;
    this.decryptedCache[id] = { accountNumber, username, password };

    this.resetCardForm();
    UIModule.render(StorageModule.getAll());
    this.render();
    this.goTab('ov-tab-cards');
  },

  editCard(cardId) {
    if (!this.vaultPassword) {
      this.openUnlockModal();
      return;
    }
    const card = this.getCards().find(c => c.id === cardId);
    const dec = this.decryptedCache[cardId] || {};
    if (!card) return;

    document.getElementById('card-form-title').textContent = 'Edit Virtual Card';
    document.getElementById('card-cancel-edit').hidden = false;
    document.getElementById('card-edit-id').value = card.id;
    document.getElementById('card-name').value = card.name;
    document.getElementById('card-balance').value = card.balance;
    document.getElementById('card-number').value = dec.accountNumber || '';
    document.getElementById('card-username').value = dec.username || '';
    document.getElementById('card-password').value = dec.password || '';
    document.getElementById('card-theme').value = card.theme || 'aurora';
    document.getElementById('card-vault-pw').value = this.vaultPassword;
    document.getElementById('btn-save-card').textContent = 'Update Encrypted Card';

    this.pendingLogoDataUrl = card.logo_url || '';
    this.updateLogoPreview(this.pendingLogoDataUrl);

    this.goTab('ov-tab-add-card');
  },

  deleteCard(cardId) {
    if (!confirm('Delete this virtual card?')) return;
    StorageModule.deleteFromList(Config.CARDS_KEY, cardId);
    StorageModule.queueOp(Config.CARDS_TABLE, 'delete', { id: cardId });
    SyncModule.syncPending();
    delete this.decryptedCache[cardId];
    UIModule.render(StorageModule.getAll());
    this.render();
    this.renderCards();
  },

  resetCardForm() {
    document.getElementById('card-form').reset();
    document.getElementById('card-edit-id').value = '';
    document.getElementById('card-form-title').textContent = 'Add Virtual Card';
    document.getElementById('card-cancel-edit').hidden = true;
    document.getElementById('btn-save-card').textContent = 'Save Encrypted Card';
    this.pendingLogoDataUrl = '';
    this.updateLogoPreview('');
  },

  computeTotals() {
    const moneyTx = StorageModule.getAll();
    const loans = StorageModule.getList(Config.LOANS_KEY);
    const loanPayments = StorageModule.getList(Config.LOAN_PAYMENTS_KEY);
    const farmRecords = StorageModule.getList(Config.FARM_KEY);
    const liveWallets = UIModule.getLiveWallets(moneyTx);
    const cards = this.getCards();

    let moneyIncome = 0;
    let moneyExpense = 0;
    moneyTx.forEach(tx => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'income') moneyIncome += amt;
      else moneyExpense += amt;
    });

    let farmIncome = 0;
    let farmExpense = 0;
    farmRecords.forEach(r => {
      const amt = Number(r.amount) || 0;
      if (r.type === 'income') farmIncome += amt;
      else farmExpense += amt;
    });

    let loanTotal = 0;
    let loanPaid = 0;
    loans.forEach(l => (loanTotal += Number(l.total_amount) || 0));
    loanPayments.forEach(p => (loanPaid += Number(p.amount) || 0));
    const loanRemaining = Math.max(0, loanTotal - loanPaid);

    // Total Live Card Balance = opening balances + synced income - expenses - loan payments
    let cardsTotal = 0;
    liveWallets.forEach(w => (cardsTotal += w.balance));

    const overallIncome = moneyIncome + farmIncome;
    const overallExpense = moneyExpense + farmExpense + loanPaid;
    const cashOnHand = overallIncome - overallExpense;
    const netWorth = cashOnHand - loanRemaining;

    return {
      moneyIncome, moneyExpense, moneyNet: moneyIncome - moneyExpense,
      farmIncome, farmExpense, farmNet: farmIncome - farmExpense,
      loanTotal, loanPaid, loanRemaining,
      cardsTotal, cardCount: cards.length,
      overallIncome, overallExpense, cashOnHand, netWorth,
      cards, liveWallets
    };
  },

  render() {
    const t = this.computeTotals();

    document.getElementById('ov-cash-on-hand').textContent = UIModule.formatMoney(t.cardsTotal || t.cashOnHand);
    document.getElementById('ov-total-income').textContent = UIModule.formatMoney(t.overallIncome);
    document.getElementById('ov-total-expense').textContent = UIModule.formatMoney(t.overallExpense);
    document.getElementById('ov-card-count').textContent = `${t.cardCount} Card${t.cardCount === 1 ? '' : 's'}`;
    document.getElementById('ov-networth-note').textContent = `Net worth after debt: ${UIModule.formatMoney((t.cardsTotal || t.cashOnHand) - t.loanRemaining)}`;

    document.getElementById('ov-money-net').textContent = UIModule.formatMoney(t.moneyNet);
    document.getElementById('ov-money-sub').textContent = `In ${UIModule.formatMoney(t.moneyIncome)} • Out ${UIModule.formatMoney(t.moneyExpense)}`;

    document.getElementById('ov-farm-net').textContent = UIModule.formatMoney(t.farmNet);
    document.getElementById('ov-farm-sub').textContent = `In ${UIModule.formatMoney(t.farmIncome)} • Out ${UIModule.formatMoney(t.farmExpense)}`;

    document.getElementById('ov-loan-paid').textContent = UIModule.formatMoney(t.loanPaid);
    document.getElementById('ov-loan-sub').textContent = `Debt left: ${UIModule.formatMoney(t.loanRemaining)}`;

    document.getElementById('ov-cards-total').textContent = UIModule.formatMoney(t.cardsTotal);

    const previewEl = document.getElementById('ov-preview-cards');
    previewEl.innerHTML = t.liveWallets.length
      ? t.liveWallets.map((w, i) => `
          <div class="mini-card ${w.balance < 0 ? 'negative' : ''}">
            ${UIModule.renderWalletIcon(w, i)}
            <strong>${UIModule.formatMoney(w.balance)}</strong>
            <small>${UIModule.escapeHtml(w.name)}${w.last4 ? ' •••• ' + UIModule.escapeHtml(w.last4) : ''}</small>
          </div>
        `).join('')
      : `<div class="mini-card"><small>No custom cards yet. Tap + to add one.</small></div>`;

    this.renderChart(t);
    this.renderCards();
  },

  renderCards() {
    const lockBtn = document.getElementById('vault-lock-btn');
    if (lockBtn) {
      lockBtn.textContent = this.vaultPassword ? '🔓 Unlocked (Lock)' : '🔒 Locked (Unlock)';
      lockBtn.className = this.vaultPassword ? 'tag-pill teal btn-like' : 'tag-pill pink btn-like';
    }

    const listEl = document.getElementById('virtual-cards-list');
    if (!listEl) return;
    const cards = this.getCards();
    const liveMap = {};
    UIModule.getLiveWallets().forEach(w => (liveMap[w.id] = w.balance));

    if (!cards.length) {
      listEl.innerHTML = `<div class="card-dark"><small class="muted-sm">No virtual cards saved yet. Tap the center + button to create your first encrypted card.</small></div>`;
      return;
    }

    listEl.innerHTML = cards.map(c => {
      const unlocked = Boolean(this.vaultPassword && this.decryptedCache[c.id]);
      const dec = unlocked ? this.decryptedCache[c.id] : null;
      const liveBal = liveMap[c.id] !== undefined ? liveMap[c.id] : Number(c.balance) || 0;
      const acctDisplay = unlocked && dec.accountNumber
        ? UIModule.escapeHtml(dec.accountNumber)
        : `•••• •••• •••• ${UIModule.escapeHtml(c.last4 || '0000')}`;

      const logoHtml = c.logo_url
        ? `<img src="${UIModule.escapeHtml(c.logo_url)}" alt="${UIModule.escapeHtml(c.name)}" class="vcard-logo-img" />`
        : '';

      const credsHtml = unlocked ? `
        <div class="vcard-creds">
          <div class="cred-row">
            <span>ACCOUNT</span>
            <div class="cred-val">
              <span>${UIModule.escapeHtml(dec.accountNumber || '-')}</span>
              ${dec.accountNumber ? `<button type="button" class="copy-btn" data-copy="${UIModule.escapeHtml(dec.accountNumber)}">Copy</button>` : ''}
            </div>
          </div>
          <div class="cred-row">
            <span>USER</span>
            <div class="cred-val">
              <span>${UIModule.escapeHtml(dec.username || '-')}</span>
              ${dec.username ? `<button type="button" class="copy-btn" data-copy="${UIModule.escapeHtml(dec.username)}">Copy</button>` : ''}
            </div>
          </div>
          <div class="cred-row">
            <span>PASSWORD</span>
            <div class="cred-val">
              <span>${UIModule.escapeHtml(dec.password || '-')}</span>
              ${dec.password ? `<button type="button" class="copy-btn" data-copy="${UIModule.escapeHtml(dec.password)}">Copy</button>` : ''}
            </div>
          </div>
        </div>
      ` : '';

      return `
        <div class="vcard ${UIModule.escapeHtml(c.theme || 'aurora')}">
          <div class="vcard-top">
            <div class="vcard-brand">
              ${logoHtml}
              <div>
                <div class="vcard-name">${UIModule.escapeHtml(c.name)}</div>
                <small style="opacity:0.8;font-size:0.65rem;">SYNCED LIVE WALLET</small>
              </div>
            </div>
            <div class="vcard-balance">
              <small>LIVE BALANCE</small>
              <strong>${UIModule.formatMoney(liveBal)}</strong>
            </div>
          </div>

          <div class="vcard-chip-row">
            <div class="vcard-chip"></div>
            <span class="vcard-wave">)))</span>
          </div>

          <div class="vcard-number">${acctDisplay}</div>
          ${credsHtml}

          <div class="vcard-actions">
            <button type="button" class="vcard-btn" data-toggle-card="${UIModule.escapeHtml(c.id)}">
              ${unlocked ? 'Hide & Lock' : '👁 Unlock Info'}
            </button>
            <button type="button" class="vcard-btn" data-edit-card="${UIModule.escapeHtml(c.id)}">Edit</button>
            <button type="button" class="vcard-btn danger" data-del-card="${UIModule.escapeHtml(c.id)}">Del</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-toggle-card]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (this.vaultPassword) this.lockVault();
        else this.openUnlockModal();
      });
    });

    listEl.querySelectorAll('[data-edit-card]').forEach(btn => {
      btn.addEventListener('click', () => this.editCard(btn.dataset.editCard));
    });

    listEl.querySelectorAll('[data-del-card]').forEach(btn => {
      btn.addEventListener('click', () => this.deleteCard(btn.dataset.delCard));
    });

    listEl.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', () => {
        navigator.clipboard?.writeText(btn.dataset.copy).then(() => {
          btn.textContent = 'Copied';
          setTimeout(() => (btn.textContent = 'Copy'), 1200);
        });
      });
    });
  },

  renderChart(t) {
    if (typeof Chart === 'undefined') return;
    const el = document.getElementById('overviewCombinedChart');
    if (!el) return;
    if (this.combinedChart) this.combinedChart.destroy();

    const ctx = el.getContext('2d');
    const g1 = ctx.createLinearGradient(0, 0, 0, 170);
    g1.addColorStop(0, '#10b981');
    g1.addColorStop(1, '#06b6d4');
    const g2 = ctx.createLinearGradient(0, 0, 0, 170);
    g2.addColorStop(0, '#f43f5e');
    g2.addColorStop(1, '#ec4899');
    const g3 = ctx.createLinearGradient(0, 0, 0, 170);
    g3.addColorStop(0, '#f59e0b');
    g3.addColorStop(1, '#8b5cf6');
    const g4 = ctx.createLinearGradient(0, 0, 0, 170);
    g4.addColorStop(0, '#6366f1');
    g4.addColorStop(1, '#3b82f6');

    this.combinedChart = new Chart(el, {
      type: 'bar',
      data: {
        labels: ['Income', 'Expense', 'Live Cash', 'Debt'],
        datasets: [{
          data: [t.overallIncome, t.overallExpense, Math.max(0, t.cardsTotal || t.cashOnHand), t.loanRemaining],
          backgroundColor: [g1, g2, g3, g4],
          borderRadius: 10,
          barThickness: 32
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#cbd5e1', font: { weight: '600', size: 11 } } },
          y: { grid: { color: 'rgba(255,255,255,0.06)' }, ticks: { color: '#9b9bb5', font: { size: 10 } } }
        }
      }
    });
  },

  resizeChart() {
    if (this.combinedChart) this.combinedChart.resize();
  }
};
