// Admin: Kelola Akun Server (Pusat Lisensi) — model "1 kode = 1 AKUN".
// Akun hidup di server (tabel app_accounts, project pusat-lisensi-aplikasi),
// sehingga akun yang sama bisa login dari perangkat mana pun.
//
// Panel ini memakai ADMIN KEY Pusat Lisensi (TIDAK di-hardcode di repo publik).
// Admin key diminta saat pertama dan disimpan lokal di perangkat admin saja.
(function () {
  const KEY_STORE = 'erhk2026_pusat_admin_key';

  function getKey() {
    try { return localStorage.getItem(KEY_STORE) || ''; } catch (e) { return ''; }
  }
  function setKey(v) {
    try { if (v) localStorage.setItem(KEY_STORE, v); else localStorage.removeItem(KEY_STORE); } catch (e) {}
  }
  function fmt(iso) {
    if (!iso) return '-';
    try { return new Date(iso).toLocaleString('id-ID'); } catch (e) { return iso; }
  }
  // Pesan alasan gagal (dipakai beberapa panel).
  function reasonMsg(r) {
    const m = {
      no_admin_key: 'Admin Key belum diisi.',
      invalid_admin_key: 'Admin Key salah.',
      network_error: 'Server tidak terjangkau.',
      not_found: 'Kode tidak ada di server.',
      has_account: 'Kode masih terpakai akun (hapus akunnya dulu).',
      account_required: 'Akun tidak dipilih.',
      username_taken: 'Username sudah dipakai akun lain.',
      weak_password: 'Password minimal 6 karakter.',
      unknown_action: 'Aksi tidak dikenal.',
      action_unavailable: 'Aksi gagal di server.',
      directory_unavailable: 'Direktori akun tidak tersedia.',
      stats_unavailable: 'Statistik akun tidak tersedia.',
    };
    return m[(r && r.reason)] || ((r && r.reason) || 'gagal');
  }
  function codePrefix(c) {
    // Ambil prefix sebelum segmen acak pertama, mis. 'FULL-' / 'E-RHK-PENGAWAS-'
    const i = String(c).indexOf('-');
    return i > 0 ? String(c).slice(0, i + 1) : '';
  }

  Page.AdminAkunServer = function () {
    return renderPage('akun');
  };

  // Halaman khusus: Daftar Kode & status aktivasi
  Page.AdminKodeServer = function () {
    return renderPage('kode');
  };

  function renderPage(defaultTab) {
    const ready = !!(window.SupabaseSync && typeof SupabaseSync.adminListAccounts === 'function');
    const appSlug = (window.SupabaseSync && SupabaseSync.APP_SLUG) || 'e-rhk-pengawas';

    UI.shell('Kelola Akun', `
      ${UI.adminHeader('akun', 'server')}
      <h5>Akun Server — Server Baru &amp; Legacy</h5>
      <div class="alert alert-light border mb-3">
        <i class="bi bi-cloud-check text-primary"></i>
        Panel ini mengelola <strong>akun & kode</strong> di <em>Pusat Lisensi</em> (model <strong>1 kode = 1 akun</strong>).
        Akun server membuat pengguna bisa <strong>login dari perangkat mana pun</strong>. Data RHK tetap tersimpan lokal per perangkat.
        <div class="small text-muted mt-1">App slug: <code>${U.escapeHtml(appSlug)}</code></div>
      </div>

      ${!ready ? `<div class="alert alert-danger"><i class="bi bi-exclamation-triangle"></i> Modul <code>SupabaseSync</code> belum termuat. Refresh halaman.</div>` : ''}

      <div class="card mb-3"><div class="card-body">
        <label class="form-label">Admin Key Pusat Lisensi</label>
        <div class="input-group mb-2">
          <input class="form-control" id="akKey" type="password" placeholder="PJWS-ADM-..." autocomplete="off" />
          <button class="btn btn-outline-secondary" id="akToggle" type="button"><i class="bi bi-eye"></i></button>
          <button class="btn btn-primary" id="akLoad" type="button"><i class="bi bi-arrow-clockwise"></i> Muat Data</button>
        </div>
        <div class="form-check">
          <input class="form-check-input" type="checkbox" id="akRemember" />
          <label class="form-check-label small" for="akRemember">Ingat key di perangkat ini (hanya perangkat admin)</label>
        </div>
        <div class="small text-muted mt-1">Key tidak dikirim ke mana pun kecuali ke Pusat Lisensi via HTTPS.</div>
      </div></div>

      <div id="akTabs">
        <div id="akStats" class="mb-2"></div>
        <div id="akPanelAkun"><div class="text-muted small">Muat data untuk melihat daftar akun.</div></div>
        <details class="mt-3"${defaultTab === 'kode' ? ' open' : ''}>
          <summary class="fw-semibold mb-2">Lanjutan: daftar kode server &amp; status aktivasi</summary>
          <p class="small text-muted">Sumber: Pusat Lisensi. Daftar ini terpisah dari daftar kode lokal pada tab Kode Aktivasi.</p>
          <div id="akPanelKode"><div class="text-muted small">Muat data untuk melihat daftar kode.</div></div>
        </details>
      </div>
    `);

    const keyInput = document.getElementById('akKey');
    const remember = document.getElementById('akRemember');
    keyInput.value = getKey();
    remember.checked = !!getKey();

    const listElAkun = document.getElementById('akPanelAkun');
    const listElKode = document.getElementById('akPanelKode');

    document.getElementById('akToggle').addEventListener('click', () => {
      keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('akLoad').addEventListener('click', load);

    function renderCodes(codes) {
      const total = codes.length;
      const used = codes.filter(c => c.account_username).length;
      const unused = total - used;
      const revoked = codes.filter(c => c.is_active === false).length;
      document.getElementById('akStats').innerHTML = `
        <div class="row g-2 mb-2">
          <div class="col-6 col-md-3"><div class="border rounded p-2 text-center"><div class="h5 mb-0">${total}</div><div class="small text-muted">Total kode</div></div></div>
          <div class="col-6 col-md-3"><div class="border rounded p-2 text-center"><div class="h5 mb-0 text-danger">${used}</div><div class="small text-muted">Sudah diaktivasi</div></div></div>
          <div class="col-6 col-md-3"><div class="border rounded p-2 text-center"><div class="h5 mb-0 text-success">${unused}</div><div class="small text-muted">Belum dipakai</div></div></div>
          <div class="col-6 col-md-3"><div class="border rounded p-2 text-center"><div class="h5 mb-0 text-secondary">${revoked}</div><div class="small text-muted">Dicabut</div></div></div>
        </div>`;

      const filter = String((document.getElementById('akCodeFilter') || {}).value || '').toUpperCase();
      const onlyUsed = !!(document.getElementById('akOnlyUsed') || {}).checked;
      let rows = codes.slice().sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      if (filter) rows = rows.filter(c => (c.code || '').toUpperCase().includes(filter) || String(c.account_username || '').toUpperCase().includes(filter) || String(c.account_fullname || '').toUpperCase().includes(filter));
      if (onlyUsed) rows = rows.filter(c => !!c.account_username);

      document.getElementById('akPanelKode').innerHTML = `
        <div class="row g-2 align-items-end mb-2">
          <div class="col-md-6">
            <input class="form-control form-control-sm" id="akCodeFilter" placeholder="Cari kode / username / nama…" value="${U.escapeHtml(filter)}" />
          </div>
          <div class="col-md-6">
            <div class="form-check form-switch">
              <input class="form-check-input" type="checkbox" id="akOnlyUsed" ${onlyUsed ? 'checked' : ''} />
              <label class="form-check-label small" for="akOnlyUsed">Tampilkan hanya yang sudah diaktivasi</label>
            </div>
          </div>
        </div>
        <div class="card"><div class="table-responsive"><table class="table table-sm table-hover align-middle mb-0">
          <thead><tr>
            <th>Kode</th><th>Status</th><th>Diaktivasi oleh</th><th>Nama</th><th>Login terakhir</th><th>Dibuat</th><th class="text-end" style="width:7rem;">Aksi</th>
          </tr></thead>
          <tbody>
            ${rows.map(c => {
              const aktiv = !!c.account_username;
              const st = c.is_active === false ? '<span class="badge bg-secondary">dicabut</span>' : (aktiv ? '<span class="badge bg-danger">terpakai</span>' : '<span class="badge bg-success">tersedia</span>');
              return `<tr>
                <td style="font-family:'Courier New',monospace;font-size:.82em;">${U.escapeHtml(c.code)}${c.recipient ? `<div class="small text-muted">${U.escapeHtml(c.recipient)}</div>` : ''}</td>
                <td>${st}</td>
                <td style="font-family:'Courier New',monospace;font-size:.82em;">${U.escapeHtml(c.account_username || '—')}</td>
                <td>${U.escapeHtml(c.account_fullname || '—')}</td>
                <td class="small text-muted">${fmt(c.account_last_login)}</td>
                <td class="small text-muted">${fmt(c.created_at)}</td>
                <td class="text-end"><button class="btn btn-sm btn-outline-secondary" data-copy="${U.escapeHtml(c.code)}" title="Salin kode">📋</button></td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div></div>
        <div class="small text-muted mt-2">Kode <strong>terpakai</strong> = sudah diaktivasi jadi akun (1 kode = 1 akun). Untuk membebaskan kode, hapus akunnya di bagian <em>Akun Server</em>.</div>`;

      const f = document.getElementById('akCodeFilter');
      if (f) f.addEventListener('input', () => renderCodes(codes));
      const ou = document.getElementById('akOnlyUsed');
      if (ou) ou.addEventListener('change', () => renderCodes(codes));
      document.querySelectorAll('#akPanelKode button[data-copy]').forEach(b => b.addEventListener('click', () => {
        if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy);
        UI.toast('Kode disalin: ' + b.dataset.copy, 'success');
      }));
    }

    async function load() {
      const key = String(keyInput.value || '').trim();
      if (!key) return UI.toast('Admin key kosong.', 'danger');
      if (remember.checked) setKey(key); else setKey('');
      const statsEl = document.getElementById('akStats');
      listElAkun.innerHTML = '<div class="text-muted small"><span class="spinner-border spinner-border-sm"></span> Memuat…</div>';
      listElKode.innerHTML = '<div class="text-muted small"><span class="spinner-border spinner-border-sm"></span> Memuat…</div>';
      statsEl.innerHTML = '';

      const [res, stats, codesRes] = await Promise.all([
        SupabaseSync.adminListAccounts(key, appSlug),
        SupabaseSync.adminGetAccountStats(key, appSlug),
        (SupabaseSync.adminListCodes ? SupabaseSync.adminListCodes(key, appSlug) : Promise.resolve(null)),
      ]);

      // Panel Kode (status aktivasi tiap kode)
      if (codesRes && codesRes.success === true) {
        renderCodes(codesRes.codes || []);
      } else if (codesRes) {
        listElKode.innerHTML = `<div class="alert alert-danger mb-0"><i class="bi bi-x-circle"></i> Gagal memuat daftar kode. ${U.escapeHtml(reasonMsg(codesRes))}</div>`;
      }

      let listEl = listElAkun;
      if (!res || res.success !== true) {
        listEl.innerHTML = `<div class="alert alert-danger mb-0"><i class="bi bi-x-circle"></i> Gagal memuat. ${
          res && res.reason === 'invalid_admin_key'
            ? 'Admin key salah.'
            : 'Periksa koneksi / key, lalu coba lagi.'
        }</div>`;
        return;
      }

      const accounts = res.accounts || [];
      if (stats && stats.success) {
        statsEl.innerHTML = `
          <div class="row g-2 mb-2">
            <div class="col-12 col-md-4"><div class="border rounded p-2 text-center"><div class="h4 mb-0 text-info">${stats.total_accounts || 0}</div><div class="small text-muted">Akun Terdaftar</div></div></div>
            <div class="col-6 col-md-4"><div class="border rounded p-2 text-center"><div class="h4 mb-0 text-success">${stats.active_accounts || 0}</div><div class="small text-muted">Akun Aktif</div></div></div>
            <div class="col-6 col-md-4"><div class="border rounded p-2 text-center"><div class="h4 mb-0 text-danger">${stats.revoked_accounts || 0}</div><div class="small text-muted">Akun Diblokir</div></div></div>
          </div>`;
      }

      if (!accounts.length) {
        listEl.innerHTML = '<div class="alert alert-info mb-0">Belum ada akun server terdaftar.</div>';
        return;
      }

      listEl.innerHTML = `
        <div class="card"><div class="table-responsive"><table class="table table-sm table-hover align-middle mb-0">
          <thead class="table-light"><tr>
            <th>Username</th><th>Nama</th><th>Madrasah</th><th>Kabupaten</th><th>Role</th>
            <th>Status</th><th>Kode</th><th>Tier</th><th>Login Terakhir</th><th class="text-end" style="width:11.5rem;">Aksi</th>
          </tr></thead>
          <tbody>
            ${accounts.map(a => {
              const blocked = a.status !== 'active';
              return `<tr>
                <td style="font-family:'Courier New',monospace;font-size:.85em;">${U.escapeHtml(a.username)}</td>
                <td>${U.escapeHtml(a.fullname || '-')}</td>
                <td class="small">${U.escapeHtml(a.madrasah || '-')}</td>
                <td class="small">${U.escapeHtml(a.kabupaten || '-')}</td>
                <td><span class="badge ${a.role === 'admin' ? 'bg-success' : 'bg-secondary'}">${U.escapeHtml(a.role || 'user')}</span></td>
                <td><span class="badge ${blocked ? 'bg-danger' : 'bg-success'}">${blocked ? 'Diblokir' : 'Aktif'}</span></td>
                <td style="font-family:'Courier New',monospace;font-size:.8em;">${U.escapeHtml(a.license_code || '-')}</td>
                <td>${U.escapeHtml(a.tier || '-')}</td>
                <td class="small text-muted">${fmt(a.last_login_at)}</td>
                <td class="text-end text-nowrap">
                  <button class="btn btn-sm btn-outline-warning" data-ak-edit="${U.escapeHtml(a.id)}" title="Edit Identitas"><i class="bi bi-pencil"></i></button>
                  <button class="btn btn-sm btn-outline-primary" data-ak-reset="${U.escapeHtml(a.id)}" data-username="${U.escapeHtml(a.username)}" title="Reset Password"><i class="bi bi-key"></i></button>
                  <button class="btn btn-sm btn-outline-info" data-ak-devices="${U.escapeHtml(a.id)}" data-username="${U.escapeHtml(a.username)}" title="Perangkat"><i class="bi bi-phone"></i></button>
                  ${blocked
                    ? `<button class="btn btn-sm btn-outline-success" data-ak-unblock="${U.escapeHtml(a.id)}" title="Buka Blokir Akun"><i class="bi bi-unlock"></i></button>`
                    : `<button class="btn btn-sm btn-outline-secondary" data-ak-block="${U.escapeHtml(a.id)}" title="Blokir Akun"><i class="bi bi-lock"></i></button>`}
                  <button class="btn btn-sm btn-outline-danger" data-ak-del="${U.escapeHtml(a.id)}" data-username="${U.escapeHtml(a.username)}" title="Hapus Akun"><i class="bi bi-trash"></i></button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table></div></div>
        <div class="small text-muted mt-2">Diblokir = akun tidak bisa login, tapi data lokal di perangkat tidak dihapus. Hapus = kode aktivasi bebas dipakai akun baru.</div>
      `;

      const find = (id) => accounts.find(x => String(x.id) === String(id)) || null;

      async function run(action, id, payload, okMsg, confirmMsg) {
        if (confirmMsg && !await UI.confirmDialog(confirmMsg)) return false;
        const r = await SupabaseSync.adminAccountAction(key, action, id, payload);
        const ok = r && r.success === true;
        if (!ok && action !== 'devices') {
          UI.toast('Gagal: ' + reasonMsg(r), 'danger');
        }
        if (ok && okMsg) UI.toast(okMsg, 'success');
        return ok ? r : false;
      }

      // --- Edit Identitas ---
      listEl.querySelectorAll('button[data-ak-edit]').forEach(b => b.addEventListener('click', () => {
        const a = find(b.dataset.akEdit);
        if (!a) return;
        UI.showModal('Edit Identitas Akun', `
          <div class="mb-2"><label class="form-label small fw-bold">Username</label><input class="form-control" id="ea-username" value="${U.escapeHtml(a.username || '')}" autocomplete="off"></div>
          <div class="mb-2"><label class="form-label small fw-bold">Nama Lengkap</label><input class="form-control" id="ea-nama" value="${U.escapeHtml(a.fullname || '')}"></div>
          <div class="mb-2"><label class="form-label small fw-bold">Nama Madrasah</label><input class="form-control" id="ea-madrasah" value="${U.escapeHtml(a.madrasah || '')}"></div>
          <div class="mb-2"><label class="form-label small fw-bold">Kabupaten/Kota</label><input class="form-control" id="ea-kabupaten" value="${U.escapeHtml(a.kabupaten || '')}"></div>
          <div class="mb-2"><label class="form-label small fw-bold">Role</label>
            <select class="form-select" id="ea-role">
              <option value="pengawas"${a.role === 'pengawas' ? ' selected' : ''}>Pengawas - Pembina</option>
              <option value="kamad"${a.role === 'kamad' ? ' selected' : ''}>Kepala Madrasah (Kamad)</option>
              <option value="user"${!a.role || a.role === 'user' ? ' selected' : ''}>Pengguna</option>
            </select>
          </div>
          <button class="btn btn-warning w-100" id="ea-save"><i class="bi bi-check-circle"></i> Simpan</button>`, {
          onMount: (wrap, close) => {
            wrap.querySelector('#ea-save').addEventListener('click', async () => {
              const username = String(wrap.querySelector('#ea-username').value || '').trim().toLowerCase();
              if (!username) return UI.toast('Username wajib diisi.', 'danger');
              const btn = wrap.querySelector('#ea-save');
              btn.disabled = true;
              const r = await run('edit', a.id, {
                username,
                fullname: wrap.querySelector('#ea-nama').value.trim(),
                madrasah: wrap.querySelector('#ea-madrasah').value.trim(),
                kabupaten: wrap.querySelector('#ea-kabupaten').value.trim(),
                role: wrap.querySelector('#ea-role').value,
              }, 'Identitas akun diperbarui.');
              btn.disabled = false;
              if (r) { close(); load(); }
            });
          },
        });
      }));

      // --- Reset Password ---
      listEl.querySelectorAll('button[data-ak-reset]').forEach(b => b.addEventListener('click', () => {
        const a = find(b.dataset.akReset);
        if (!a) return;
        UI.showModal('Reset Password', `
          <p class="small text-muted">Akun: <code>${U.escapeHtml(a.username)}</code></p>
          <div class="mb-2"><label class="form-label small fw-bold">Password Baru</label><input class="form-control" id="rp-pass" placeholder="Minimal 6 karakter"></div>
          <div class="form-text mb-2">Gunakan kombinasi huruf &amp; angka, lalu bagikan ke pemilik akun.</div>
          <button class="btn btn-primary w-100" id="rp-save"><i class="bi bi-check-circle"></i> Reset Password</button>`, {
          onMount: (wrap, close) => {
            wrap.querySelector('#rp-save').addEventListener('click', async () => {
              const pw = String(wrap.querySelector('#rp-pass').value || '');
              if (pw.length < 6) return UI.toast('Password minimal 6 karakter.', 'danger');
              const btn = wrap.querySelector('#rp-save');
              btn.disabled = true;
              const r = await run('reset-password', a.id, { password: pw }, 'Password direset. Beri tahu pengguna password barunya.');
              btn.disabled = false;
              if (r) close();
            });
          },
        });
      }));

      // --- Perangkat ---
      listEl.querySelectorAll('button[data-ak-devices]').forEach(b => b.addEventListener('click', () => {
        const a = find(b.dataset.akDevices);
        if (!a) return;
        UI.showModal('Perangkat Akun: ' + a.username,
          '<div class="text-center py-3"><span class="spinner-border spinner-border-sm"></span> Memuat…</div>', {
          size: 'lg',
          onMount: async (wrap) => {
            const r = await SupabaseSync.adminAccountAction(key, 'devices', a.id, {});
            if (!r || r.success !== true) {
              wrap.innerHTML = `<div class="alert alert-danger mb-0">Gagal memuat perangkat. ${U.escapeHtml(reasonMsg(r))}</div>`;
              return;
            }
            const rows = Array.isArray(r.devices) ? r.devices : [];
            if (!rows.length) {
              wrap.innerHTML = '<div class="text-center text-muted py-3"><i class="bi bi-inbox"></i> Belum ada perangkat tercatat. Perangkat tercatat otomatis saat pengguna login.</div>';
              return;
            }
            wrap.innerHTML = `
              <div class="table-responsive"><table class="table table-sm align-middle mb-0">
                <thead class="table-light"><tr><th>Device ID</th><th>Perangkat / Browser</th><th>Pertama</th><th>Terakhir</th></tr></thead>
                <tbody>${rows.map(d => `<tr>
                  <td style="font-family:'Courier New',monospace;font-size:.78em;">${U.escapeHtml(d.device_id || '-')}</td>
                  <td class="small">${U.escapeHtml(d.user_agent || '-')}</td>
                  <td class="small text-muted">${fmt(d.first_seen)}</td>
                  <td class="small text-muted">${fmt(d.last_seen)}</td>
                </tr>`).join('')}</tbody>
              </table></div>
              <div class="small text-muted mt-2">Hanya device ID &amp; user agent. IP dan lokasi tidak disimpan.</div>`;
          },
        });
      }));

      // --- Blokir / Buka Blokir ---
      listEl.querySelectorAll('button[data-ak-block]').forEach(b => b.addEventListener('click', async () => {
        if (await run('block', b.dataset.akBlock, {}, 'Akun diblokir. Pengguna tidak bisa login.',
          'Blokir akun ini? Pengguna tidak bisa login lagi (data lokalnya tetap ada).')) load();
      }));
      listEl.querySelectorAll('button[data-ak-unblock]').forEach(b => b.addEventListener('click', async () => {
        if (await run('unblock', b.dataset.akUnblock, {}, 'Blokir dibuka. Akun bisa login kembali.')) load();
      }));

      // --- Hapus Akun ---
      listEl.querySelectorAll('button[data-ak-del]').forEach(b => b.addEventListener('click', async () => {
        if (await run('delete', b.dataset.akDel, {},
          'Akun dihapus. Kode aktivasi bebas dipakai akun baru.',
          'HAPUS akun "' + (b.dataset.username || '') + '" dari server? Kode aktivasi menjadi bebas dipakai akun baru. Tindakan ini tidak bisa dibatalkan.')) load();
      }));
    }

    if (getKey()) load();
  };
})();
