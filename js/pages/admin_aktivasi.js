// Admin > Kode Aktivasi — generate kode untuk NIP pengawas + import dari Excel + rotate secret.
(function () {
  // Label pemilik kode untuk tampilan admin (model 1 kode = 1 akun).
  // Fallback ke metadata ownerName/Nip/Email untuk kode milik akun di perangkat lain.
  function ownerLabel(c) {
    const raw = c && c.usedBy;
    if (!raw) return '';
    const u = (Auth.listUsers() || []).find(x => x.id === raw);
    if (u) return (u.nama || u.email || '') + (u.nip ? ' (' + u.nip + ')' : '');
    const s = String(raw);
    const nip = c.ownerNip || (/^\d{8,}$/.test(s) ? s : '');
    const em = c.ownerEmail || (s.indexOf('@') >= 0 && !s.toLowerCase().endsWith('@pengawas.local') ? s : '');
    const nm = c.ownerName || '';
    let out = nm || em || nip || s;
    if (nip && out !== nip) out += ' (' + nip + ')';
    return out;
  }

  // ==== Sinkron kode ke SERVER Pusat Lisensi (cross-device) ====
  // Kode yang dibuat panel lokal dulu hanya masuk gh-pages/localStorage,
  // sehingga TIDAK bisa dipakai login dari HP. Fungsi di bawah mendaftarkan
  // kode ke server (butuh Admin Key Pusat Lisensi). Sekali set, kode baru
  // otomatis terdaftar di server sehingga "1 kode = 1 akun" jalan lintas perangkat.
  const ADMIN_KEY_STORE = 'erhk2026_pusat_admin_key';
  function getAdminKey() {
    try { return localStorage.getItem(ADMIN_KEY_STORE) || ''; } catch (e) { return ''; }
  }
  // Daftarkan kode ke server (best-effort). Return { ok, reason }.
  async function registerCodeToServer(code, tier) {
    const key = getAdminKey();
    if (!key) return { ok: false, reason: 'no_admin_key' };
    if (!window.SupabaseSync || typeof SupabaseSync.adminRegisterCode !== 'function') {
      return { ok: false, reason: 'no_module' };
    }
    try {
      const r = await SupabaseSync.adminRegisterCode(key, code, SupabaseSync.APP_SLUG, tier || 'pro');
      if (r && r.success === true) return { ok: true, existed: !!r.existed, reason: r.reason };
      return { ok: false, reason: (r && r.reason) || 'error' };
    } catch (e) { return { ok: false, reason: e.message }; }
  }
  async function registerCodesToServer(codes, tier) {
    const key = getAdminKey();
    if (!key) return { ok: false, reason: 'no_admin_key' };
    if (!window.SupabaseSync || typeof SupabaseSync.adminRegisterCodes !== 'function') {
      return { ok: false, reason: 'no_module' };
    }
    try {
      const r = await SupabaseSync.adminRegisterCodes(key, codes, SupabaseSync.APP_SLUG, tier || 'pro');
      if (r && r.success === true) return { ok: true, count: r.count, reason: r.reason };
      return { ok: false, reason: (r && r.reason) || 'error' };
    } catch (e) { return { ok: false, reason: e.message }; }
  }
  // Pesan status sink untuk ditampilkan di toast/info.
  function syncReasonMsg(reason) {
    switch (reason) {
      case 'no_admin_key': return 'Admin Key belum diisi (isi di kartu "Terbitkan Kode ke Server").';
      case 'no_module': return 'Modul server belum termuat. Refresh halaman.';
      case 'network_error': return 'Server tidak terjangkau. Coba lagi.';
      case 'invalid_admin_key': return 'Admin Key salah.';
      case 'invalid_code': return 'Kode tidak valid.';
      default: return reason || 'gagal';
    }
  }

  Page.AdminAktivasi = function () {
    const akunView = /[?&]view=akun(?:&|$)/.test(location.hash);
    UI.shell('Administrasi', `
      ${UI.adminHeader(akunView ? 'akun' : 'kode', 'ringkasan')}
      <div class="alert alert-light border mb-3">
        <i class="bi bi-shield-check text-success"></i>
        ${akunView ? 'Kelola akun server, akun lokal, dan registry nama pengawas tanpa menggabungkan sumber datanya.' : 'Kelola <strong>kode aktivasi</strong> (TRIAL/FULL) untuk pengawas.'} <span${akunView ? ' hidden' : ''}>Kode dibuat random format <code>FULL-XXXX-XXXX-XXXX</code>, berlaku <strong>1 kode = 1 akun</strong>. Lisensi FULL berlaku <strong>1 tahun</strong> sejak aktivasi.</span>
      </div>

      <div class="tab-content">
        <div id="tabRandom"${akunView ? ' hidden' : ''}>
          <div class="card mb-3 border-success"><div class="card-body">
            <h5 class="card-title mb-2"><i class="bi bi-cloud-upload text-success"></i> Koneksi Server Aktivasi (cukup sekali)</h5>
            <p class="small text-muted mb-2">Isi <strong>Admin Key</strong> sekali di perangkat ini. Selanjutnya cukup <strong>Buat Kode → Salin → Bagikan</strong>. Kode baru hanya disimpan setelah server mengonfirmasi. Tidak perlu PAT, export bundled, atau push GitHub untuk menerbitkan kode.</p>
            <div class="row g-2 align-items-end">
              <div class="col-md-8">
                <label class="form-label small mb-1">Admin Key Pusat Lisensi</label>
                <input id="akServerKey" class="form-control form-control-sm" type="password" placeholder="PJWS-ADM-..." autocomplete="off" />
              </div>
              <div class="col-md-4 d-grid">
                <button class="btn btn-sm btn-success" id="btnSaveAkServer"><i class="bi bi-shield-check"></i> Simpan Key</button>
              </div>
            </div>
            <div id="akServerStatus" class="small mt-2"></div>
          </div></div>

          <div class="card mb-3"><div class="card-body">
            <h5 class="card-title mb-2"><i class="bi bi-shuffle"></i> Buat Kode Aktivasi</h5>
            <p class="small text-muted mb-3">Format <code>PREFIX-XXXX-XXXX-XXXX</code>. Terikat ke <strong>1 AKUN (NIP/email)</strong>, bukan 1 perangkat — akun yang sama bisa dipakai dari perangkat mana pun. Cocok untuk lisensi yang dijual via WhatsApp.</p>
            <div class="d-flex flex-wrap gap-2">
              <button class="btn btn-success btn-sm" id="btnGenFull"><i class="bi bi-plus-circle"></i> Buat 1 Kode FULL</button>
              <button class="btn btn-outline-success btn-sm" id="btnGen10Full"><i class="bi bi-collection"></i> 10 Kode FULL</button>
              <button class="btn btn-warning btn-sm" id="btnGenTrial"><i class="bi bi-plus-circle"></i> Buat 1 Kode TRIAL</button>
              <button class="btn btn-outline-warning btn-sm" id="btnGen10Trial"><i class="bi bi-collection"></i> 10 Kode TRIAL</button>
              <button class="btn btn-outline-secondary btn-sm ms-auto" id="btnClearUsed"><i class="bi bi-eraser"></i> Hapus Kode Terpakai/Cabut</button>
            </div>
            <div class="alert alert-light border mt-3 small mb-0">
              <strong>Alur sederhana:</strong> buat kode, tunggu konfirmasi server, lalu salin atau bagikan. Untuk kode lama berstatus <strong>Belum dikonfirmasi server</strong>, klik <strong>Terbitkan</strong> pada barisnya. Kode lama tidak dihapus atau diganti.
            </div>
            <div id="kodePublishStatus" class="mt-2" role="status" aria-live="polite"></div>
            <div class="alert alert-info mt-2 small mb-0">
              <i class="bi bi-key"></i> Kode <strong>master</strong> (selalu aktif, diverifikasi server):
              <span class="text-muted">hubungi pengelola untuk kodenya.</span>
              &mdash; kode master tidak lagi ditampilkan di sini demi keamanan.
            </div>
          </div></div>
          <div class="card"><div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
              <h6 class="mb-0"><i class="bi bi-list-check"></i> Daftar Kode Aktivasi</h6>
              <div class="d-flex flex-wrap gap-2">
                <button class="btn btn-sm btn-outline-success" id="btnRandomExportCsv"><i class="bi bi-filetype-csv"></i> Export CSV</button>
                <button class="btn btn-sm btn-outline-success" id="btnRandomExportXlsx"><i class="bi bi-file-earmark-excel"></i> Export Excel</button>
                <button class="btn btn-sm btn-outline-success" id="btnRandomPrint"><i class="bi bi-printer"></i> Cetak</button>
              </div>
            </div>
            <div class="row g-2 align-items-center mb-2">
              <div class="col-md-5">
                <input id="kodeFilter" class="form-control form-control-sm" placeholder="Cari kode / tier / status / pemilik / catatan…" autocomplete="off" />
              </div>
              <div class="col-md-3">
                <select id="kodeStatusFilter" class="form-select form-select-sm" aria-label="Filter status kode aktivasi">
                  <option value="">Semua Status</option>
                  <option value="unused">Belum Dipakai</option>
                  <option value="activated">Sudah Diaktivasi</option>
                  <option value="revoked">Dicabut</option>
                </select>
              </div>
              <div class="col-md-4 small text-muted" id="kodeFilterInfo"></div>
            </div>
            <div id="randomList"></div>
          </div></div>
        </div>

        <div id="tabAkun"${akunView ? '' : ' hidden'}>
          <div class="card mb-3"><div class="card-body">
            <h5 class="card-title mb-2"><i class="bi bi-people"></i> Akun Server — Server Baru &amp; Legacy (ringkasan)</h5>
            <p class="small text-muted mb-2">Akun pengawas di <strong>Pusat Lisensi</strong> (model <strong>1 kode = 1 akun</strong>). Akun di sini bisa <strong>login dari perangkat mana pun</strong>. Butuh <strong>Admin Key</strong> — isi sekali di tab <em>Kode Aktivasi</em>.</p>
            <div class="d-flex flex-wrap gap-2 align-items-end">
              <div class="flex-grow-1" style="min-width:240px;">
                <label class="form-label small mb-1">Admin Key Pusat Lisensi</label>
                <input id="akKeyInline" class="form-control form-control-sm" type="password" placeholder="PJWS-ADM-..." autocomplete="off" />
              </div>
              <button class="btn btn-sm btn-primary" id="btnAkunLoad"><i class="bi bi-arrow-clockwise"></i> Muat Data</button>
              <button class="btn btn-sm btn-outline-secondary" id="btnAkunOpenFull"><i class="bi bi-box-arrow-up-right"></i> Panel Lengkap</button>
            </div>
            <div class="form-text">Panel lengkap (statistik akun + daftar kode server) ada di bagian <strong>Akun Server — Server Baru &amp; Legacy</strong> di atas. Key disimpan lokal di perangkat admin Anda.</div>
          </div></div>

          <div id="akunStats" class="mb-2"></div>
          <div class="card"><div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
              <h6 class="mb-0"><i class="bi bi-person-lines-fill"></i> Akun Terdaftar <span id="akunCount" class="badge bg-secondary">0</span></h6>
              <input class="form-control form-control-sm" id="akunFilter" placeholder="Cari username / nama…" style="max-width:18rem;" />
            </div>
            <div id="akunList"><div class="text-muted small">Klik <strong>Muat Data</strong> untuk melihat daftar akun.</div></div>
          </div></div>

          <div class="card mt-3"><div class="card-body">
            <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
              <h6 class="mb-0"><i class="bi bi-journal-text"></i> Daftar Nama Pengawas (NIP → Nama) <span id="registryCount" class="badge bg-secondary">0</span></h6>
              <div class="d-flex flex-wrap gap-2">
                <button class="btn btn-sm btn-outline-success" id="btnRegistryAdd"><i class="bi bi-plus-circle"></i> Tambah Manual</button>
                <button class="btn btn-sm btn-outline-danger" id="btnRegistryClear"><i class="bi bi-trash"></i> Hapus Semua</button>
              </div>
            </div>
            <p class="small text-muted mb-2">Registry nama (bukan akun login), tersimpan di browser ini dan dipakai halaman <strong>Daftar / Register</strong> supaya nama otomatis muncul saat NIP diketik.</p>
            <input id="xlsIn" type="file" class="form-control form-control-sm" accept=".xlsx,.xls,.xlsm" />
            <div class="form-text">Upload Excel berisi kolom <strong>Nama Pengawas</strong> &amp; <strong>NIP Pengawas</strong> (opsional Wilayah/KKMA &amp; Telp).</div>
            <div id="importResult" class="mt-2"></div>
            <div id="registryList" class="mt-2"></div>
          </div></div>
        </div>
      </div>
    `);

    // ===== Status badge default secret (legacy, hidden) =====
    // tab Secret dihapus; secret tetap ada di KodeAktivasi.getSecret() untuk verifikasi kode legacy
    // milik pengawas lama yang sudah dibagikan sebelum migrasi.

    // ===== Tab Daftar Pengawas: Tambah Manual & Render =====
    function renderRegistry() {
      const list = (window.PengawasRegistry && PengawasRegistry.list()) || [];
      const wrap = document.getElementById('registryList');
      const cnt = document.getElementById('registryCount');
      if (cnt) cnt.textContent = String(list.length);
      if (!wrap) return;
      if (!list.length) {
        wrap.innerHTML = '<div class="text-center text-muted p-4"><div style="font-size:48px;opacity:.3">👥</div><div class="mt-2">Belum ada pengawas. Upload Excel di atas atau klik <strong>Tambah Manual</strong>.</div></div>';
        return;
      }
      const showWil = list.some(p => p.wilayah);
      const showTelp = list.some(p => p.telp);
      wrap.innerHTML = `
        <div class="table-responsive" style="max-height:480px;">
          <table class="table table-sm table-hover align-middle mb-0">
            <thead class="table-light position-sticky top-0"><tr>
              <th style="width:3rem;">#</th>
              <th>Nama</th>
              <th style="width:14rem;">NIP</th>
              ${showWil ? '<th>Wilayah/KKMA</th>' : ''}
              ${showTelp ? '<th style="width:9rem;">Telp/WA</th>' : ''}
              <th class="text-end" style="width:7rem;">Aksi</th>
            </tr></thead>
            <tbody>
              ${list.map((p, i) => `<tr>
                <td>${i + 1}</td>
                <td>${U.escapeHtml(p.nama || '-')}</td>
                <td style="font-family:'Courier New',monospace;font-size:.85em;">${U.escapeHtml(p.nip)}</td>
                ${showWil ? `<td>${U.escapeHtml(p.wilayah || '')}</td>` : ''}
                ${showTelp ? `<td>${U.escapeHtml(p.telp || '')}</td>` : ''}
                <td class="text-end text-nowrap">
                  <button class="btn btn-sm btn-outline-primary" data-reg-edit="${U.escapeHtml(p.nip)}" title="Edit"><i class="bi bi-pencil"></i></button>
                  <button class="btn btn-sm btn-outline-danger" data-reg-del="${U.escapeHtml(p.nip)}" title="Hapus"><i class="bi bi-trash"></i></button>
                </td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
      wrap.querySelectorAll('button[data-reg-edit]').forEach(b => b.addEventListener('click', async () => {
        const nip = b.dataset.regEdit;
        const p = (PengawasRegistry.list() || []).find(x => x.nip === nip);
        if (!p) return;
        const nama = prompt('Nama:', p.nama || '');
        if (nama == null) return;
        const wilayah = prompt('Wilayah/KKMA:', p.wilayah || '');
        if (wilayah == null) return;
        const telp = prompt('Telp/WA:', p.telp || '');
        if (telp == null) return;
        PengawasRegistry.updateByNip(nip, { nama: String(nama).trim(), wilayah: String(wilayah).trim(), telp: String(telp).trim() });
        renderRegistry();
        UI.toast('Data tersimpan.');
      }));
      wrap.querySelectorAll('button[data-reg-del]').forEach(b => b.addEventListener('click', async () => {
        const nip = b.dataset.regDel;
        const p = (PengawasRegistry.list() || []).find(x => x.nip === nip);
        if (!p) return;
        if (!await UI.confirmDialog('Hapus pengawas ' + (p.nama || nip) + ' dari registry?')) return;
        PengawasRegistry.removeByNip(nip);
        renderRegistry();
        UI.toast('Pengawas dihapus.');
      }));
    }

    const btnRegistryAdd = document.getElementById('btnRegistryAdd');
    if (btnRegistryAdd) btnRegistryAdd.addEventListener('click', async () => {
      const nipRaw = prompt('NIP (15-18 digit):');
      if (nipRaw == null) return;
      const nip = String(nipRaw).replace(/[^0-9]/g, '');
      if (nip.length < 15) return UI.toast('NIP minimal 15 digit.', 'danger');
      const exist = PengawasRegistry.findByNip(nip);
      if (exist) return UI.toast('NIP ini sudah terdaftar di registry: ' + (exist.nama || nip), 'warning');
      const nama = prompt('Nama lengkap:');
      if (nama == null) return;
      const wilayah = prompt('Wilayah/KKMA (opsional):', '') || '';
      const telp = prompt('Telp/WA (opsional):', '') || '';
      PengawasRegistry.upsertMany([{ nip, nama: String(nama).trim(), wilayah: String(wilayah).trim(), telp: String(telp).trim() }]);
      renderRegistry();
      UI.toast('Pengawas ditambahkan.');
    });

    const btnRegistryClear = document.getElementById('btnRegistryClear');
    if (btnRegistryClear) btnRegistryClear.addEventListener('click', async () => {
      const list = PengawasRegistry.list() || [];
      if (!list.length) return UI.toast('Registry sudah kosong.', 'info');
      if (!await UI.confirmDialog('Hapus SEMUA ' + list.length + ' pengawas dari registry? Akun pengawas yang sudah terdaftar tidak ikut terhapus.')) return;
      PengawasRegistry.clear();
      renderRegistry();
      UI.toast('Registry dikosongkan.');
    });

    // ===== Import Excel =====
    document.getElementById('xlsIn').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const buf = await U.readFileAsArrayBuffer(file);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(buf);
        const result = await extractFromWorkbook(wb);
        const out = document.getElementById('importResult');
        if (!result.rows.length) {
          out.innerHTML = '<div class="alert alert-warning">Tidak ada baris dengan kolom Nama+NIP yang terdeteksi. Pastikan file punya header "Nama Pengawas" atau "NAMA" dan "NIP Pengawas" atau "NIP".</div>';
          return;
        }
        out.innerHTML = `<div class="alert alert-success mb-0"><i class="bi bi-check-circle"></i> <strong>${result.added}</strong> pengawas baru ditambahkan, <strong>${result.updated}</strong> di-update. Total registry: <strong>${result.total}</strong>.</div>`;
        renderRegistry();
        UI.toast('Import berhasil: ' + (result.added + result.updated) + ' pengawas tersimpan.');
      } catch (err) {
        console.error(err);
        UI.toast('Gagal baca file: ' + err.message, 'danger');
      }
    });

    async function extractFromWorkbook(wb) {
      // Cari sheet pertama yang punya kolom NIP
      for (const ws of wb.worksheets) {
        // Find header row (cek 5 baris pertama)
        let headerRow = 0, namaCol = 0, nipCol = 0, wilayahCol = 0, telpCol = 0;
        for (let r = 1; r <= Math.min(5, ws.rowCount); r++) {
          const row = ws.getRow(r);
          let foundNama = 0, foundNip = 0, foundWil = 0, foundTelp = 0;
          for (let c = 1; c <= ws.columnCount; c++) {
            const v = String(row.getCell(c).value || '').toLowerCase();
            if (!v) continue;
            if (!foundNama && /(^|\s)nama\b/.test(v)) { foundNama = c; }
            if (!foundNip && /\bnip\b/.test(v)) { foundNip = c; }
            if (!foundWil && /(wilayah|kkm|jenjang tugas)/.test(v)) { foundWil = c; }
            if (!foundTelp && /(telp|telepon|wa|telpon|hp)/.test(v)) { foundTelp = c; }
          }
          if (foundNama && foundNip) { headerRow = r; namaCol = foundNama; nipCol = foundNip; wilayahCol = foundWil; telpCol = foundTelp; break; }
        }
        if (!headerRow) continue;
        const out = [];
        for (let r = headerRow + 1; r <= ws.rowCount; r++) {
          const row = ws.getRow(r);
          const nama = String(row.getCell(namaCol).value || '').trim();
          let nipRaw = row.getCell(nipCol).value;
          if (nipRaw && typeof nipRaw === 'object' && 'result' in nipRaw) nipRaw = nipRaw.result;
          const nip = String(nipRaw || '').replace(/[^0-9]/g, '');
          if (!nama || !nip || nip.length < 15) continue;
          const wilayah = wilayahCol ? String(row.getCell(wilayahCol).value || '').trim() : '';
          let telp = telpCol ? row.getCell(telpCol).value : '';
          if (telp && typeof telp === 'object' && 'result' in telp) telp = telp.result;
          telp = String(telp || '').trim();
          out.push({ nama, nip, wilayah, telp });
        }
        if (!out.length) return { rows: [], added: 0, updated: 0, total: 0 };
        // Simpan ke registry untuk lookup nama dari NIP saat register
        let stat = { added: 0, updated: 0, total: 0 };
        try {
          stat = window.PengawasRegistry?.upsertMany(out) || stat;
        } catch (e) { console.warn('registry upsert:', e); }
        return { rows: out, added: stat.added, updated: stat.updated, total: stat.total };
      }
      return { rows: [], added: 0, updated: 0, total: 0 };
    }

    // ===== Tab Kode Tier (Random) =====
    // Pencarian: cocokkan semua kata kunci pada kode/tier/status/pemilik/catatan.
    function matchAllTokens(hay, q) {
      const tokens = String(q || '').toUpperCase().split(/\s+/).filter(Boolean);
      if (!tokens.length) return true;
      const H = String(hay || '').toUpperCase();
      return tokens.every(t => H.indexOf(t) >= 0);
    }

    function kodeHaystack(c) {
      const status = c.revoked ? 'DICABUT REVOKED' : (c.usedBy ? 'SUDAH DIAKTIVASI TERPAKAI DIPAKAI USED' : 'BELUM DIPAKAI AKTIF TERSEDIA ACTIVE');
      return [c.code, c.tier === 'trial' ? 'TRIAL' : 'FULL', status, ownerLabel(c), c.note,
        c.ownerName, c.ownerNip, c.ownerEmail, c.usedBy].filter(Boolean).join(' ');
    }

    function renderRandomList() {
      const all = Codes.getCodes();
      const wrap = document.getElementById('randomList');
      const filterEl = document.getElementById('kodeFilter');
      const infoEl = document.getElementById('kodeFilterInfo');
      if (!wrap) return;
      const remoteAll = (typeof window !== 'undefined' && Array.isArray(window.REMOTE_CODES)) ? window.REMOTE_CODES : [];
      const localKeys = new Set(all.map(c => String(c.code || '').toUpperCase()));
      const remoteOnly = remoteAll.filter(c => c && c.code && !localKeys.has(String(c.code).toUpperCase()));
      if (!all.length) {
        if (infoEl) infoEl.textContent = '';
        if (remoteOnly.length) {
          wrap.innerHTML = '<div class="alert alert-warning mb-0"><i class="bi bi-cloud-download"></i> Daftar lokal kosong, tetapi gh-pages menyimpan <strong>' + remoteOnly.length + '</strong> kode. ' +
            '<button class="btn btn-sm btn-warning ms-2" id="btnImportRemote">Impor sekarang</button></div>';
          const b = document.getElementById('btnImportRemote');
          if (b) b.addEventListener('click', () => {
            Store.setGlobal(Codes.STORE_KEY, remoteAll.slice());
            UI.toast('Impor ' + remoteAll.length + ' kode dari gh-pages.', 'success');
            renderRandomList();
          });
          return;
        }
        wrap.innerHTML = '<div class="text-center text-muted p-4"><div style="font-size:48px;opacity:.3">🔑</div><div class="mt-2">Belum ada kode random. Klik tombol di atas untuk generate.</div></div>';
        return;
      }
      const q = String((filterEl && filterEl.value) || '').trim();
      const statusEl = document.getElementById('kodeStatusFilter');
      const status = String((statusEl && statusEl.value) || '');
      const list = all.filter(c => {
        const matchesStatus = status === 'unused' ? !c.usedBy && !c.revoked
          : status === 'activated' ? !!c.usedBy && !c.revoked
          : status === 'revoked' ? !!c.revoked : true;
        return matchesStatus && (!q || matchAllTokens(kodeHaystack(c), q));
      });
      if (infoEl) {
        infoEl.textContent = (q || status)
          ? ('Menampilkan ' + list.length + ' dari ' + all.length + ' kode.')
          : (all.length + ' kode tersimpan.');
      }
      if (!list.length) {
        wrap.innerHTML = '<div class="text-center text-muted p-4"><div style="font-size:40px;opacity:.3">🔍</div><div class="mt-2">Tidak ada kode yang cocok dengan filter status dan pencarian.</div></div>';
        return;
      }
      wrap.innerHTML = `
        ${remoteOnly.length ? '<div class="alert alert-warning py-2 small d-flex flex-wrap align-items-center gap-2 mb-2"><i class="bi bi-cloud-download"></i><span>Ada <strong>' + remoteOnly.length + '</strong> kode di gh-pages yang belum ada di perangkat ini.</span><button class="btn btn-sm btn-warning" id="btnImportRemote">Impor</button></div>' : ''}
        <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
          <div><strong>${list.length}</strong> kode ditampilkan${(q || status) ? ' (dari ' + all.length + ')' : ''}.</div>
          <div class="small text-muted">Belum Dipakai: ${all.filter(c=>!c.usedBy && !c.revoked).length} | Sudah Diaktivasi: ${all.filter(c=>c.usedBy && !c.revoked).length} | Dicabut: ${all.filter(c=>c.revoked).length}</div>
        </div>
        <div class="table-responsive" style="max-height:520px;">
          <table class="table table-sm table-hover align-middle mb-0">
            <thead class="table-light position-sticky top-0"><tr>
              <th style="width:3rem;">#</th>
              <th style="min-width:18rem;">Kode</th>
              <th>Tier</th>
              <th>Status</th>
              <th>Penerbitan</th>
              <th>Pemilik (Akun)</th>
              <th style="min-width:12rem;">Catatan / Pemilik</th>
              <th>Tanggal</th>
              <th class="text-end" style="width:16rem;">Aksi</th>
            </tr></thead>
            <tbody>
              ${list.map((c, i) => {
                const tier = c.tier === 'trial' ? 'TRIAL' : 'FULL';
                const tierBadge = c.tier === 'trial'
                  ? '<span class="badge bg-warning text-dark">TRIAL</span>'
                  : '<span class="badge bg-success">FULL</span>';
                let status;
                if (c.revoked) status = '<span class="badge bg-danger">Dicabut</span>';
                else if (c.usedBy) status = '<span class="badge bg-secondary">Sudah Diaktivasi</span>';
                else status = '<span class="badge bg-success-subtle text-success border border-success">Belum Dipakai</span>';
                const publication = c.serverPublishedAt
                  ? '<span class="badge bg-success-subtle text-success border border-success">Terbit di server</span>'
                  : '<span class="badge bg-warning text-dark">Belum dikonfirmasi server</span>';
                let usedBy = '-';
                if (c.usedBy) { usedBy = U.escapeHtml(ownerLabel(c)); }
                const noteText = c.note ? U.escapeHtml(c.note) : '<span class="text-muted fst-italic">— belum diisi —</span>';
                const tgl = c.usedAt
                  ? ('dipakai: ' + (U.fmtTanggalISO ? U.fmtTanggalISO(c.usedAt) : c.usedAt.slice(0,10)))
                  : (c.createdAt ? ('dibuat: ' + (U.fmtTanggalISO ? U.fmtTanggalISO(c.createdAt) : c.createdAt.slice(0,10))) : '-');
                const aksi = (c.usedBy || c.revoked)
                  ? `
                    <button class="btn btn-sm btn-outline-primary" data-note="${U.escapeHtml(c.code)}" title="Edit Catatan/Pemilik"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-danger" data-del="${U.escapeHtml(c.code)}" title="Hapus"><i class="bi bi-trash"></i></button>
                  `
                  : `
                    ${!c.serverPublishedAt ? `<button class="btn btn-sm btn-success" data-publish="${U.escapeHtml(c.code)}">Terbitkan</button>` : ''}
                    <button class="btn btn-sm btn-outline-secondary" data-copy="${U.escapeHtml(c.code)}" title="Salin Kode" ${!c.serverPublishedAt ? 'disabled' : ''}><i class="bi bi-clipboard"></i></button>
                    <button class="btn btn-sm btn-outline-success" data-wa="${U.escapeHtml(c.code)}" title="Kirim via WhatsApp" ${!c.serverPublishedAt ? 'disabled' : ''}><i class="bi bi-whatsapp"></i></button>
                    <button class="btn btn-sm btn-outline-primary" data-note="${U.escapeHtml(c.code)}" title="Edit Catatan/Pemilik"><i class="bi bi-pencil"></i></button>
                    <button class="btn btn-sm btn-outline-warning" data-revoke="${U.escapeHtml(c.code)}" title="Cabut"><i class="bi bi-slash-circle"></i></button>
                    <button class="btn btn-sm btn-outline-danger" data-del="${U.escapeHtml(c.code)}" title="Hapus"><i class="bi bi-trash"></i></button>
                  `;
                return `<tr>
                  <td>${i + 1}</td>
                  <td style="font-family:'Courier New',monospace;font-weight:600;letter-spacing:.05em;">${U.escapeHtml(c.code)}</td>
                  <td>${tierBadge}</td>
                  <td>${status}</td>
                  <td>${publication}</td>
                  <td class="small">${usedBy}</td>
                  <td class="small">${noteText}</td>
                  <td class="small text-muted">${tgl}</td>
                  <td class="text-end text-nowrap">${aksi}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;

      const btnImport = document.getElementById('btnImportRemote');
      if (btnImport) btnImport.addEventListener('click', () => {
        Store.setGlobal(Codes.STORE_KEY, remoteAll.slice());
        UI.toast('Impor ' + remoteAll.length + ' kode dari gh-pages.', 'success');
        renderRandomList();
      });

      wrap.querySelectorAll('button[data-publish]').forEach(b => b.addEventListener('click', () => publishExisting(b.dataset.publish, b)));
      wrap.querySelectorAll('button[data-copy]').forEach(b => b.addEventListener('click', async () => {
        const c = b.dataset.copy;
        try { await navigator.clipboard.writeText(c); UI.toast('Kode tersalin: ' + c); }
        catch (_) {
          const ta = document.createElement('textarea');
          ta.value = c;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          UI.toast('Kode tersalin: ' + c);
        }
      }));
      wrap.querySelectorAll('button[data-wa]').forEach(b => b.addEventListener('click', () => sendCodeViaWa(b.dataset.wa)));
      wrap.querySelectorAll('button[data-note]').forEach(b => b.addEventListener('click', () => editNote(b.dataset.note)));
      wrap.querySelectorAll('button[data-revoke]').forEach(b => b.addEventListener('click', async () => {
        if (!await UI.confirmDialog('Cabut kode ' + b.dataset.revoke + '? Tidak bisa dipakai lagi.')) return;
        Codes.revokeCode(b.dataset.revoke);
        renderRandomList();
        const key = getAdminKey();
        if (key && window.SupabaseSync && SupabaseSync.adminRevokeCodeByCode) {
          try {
            const r = await SupabaseSync.adminRevokeCodeByCode(key, b.dataset.revoke, SupabaseSync.APP_SLUG);
            if (r && r.success) UI.toast('Kode dicabut (server juga).', 'success');
            else if (r && r.reason === 'not_found') UI.toast('Dicabut lokal (kode tidak ada di server).', 'info');
            else UI.toast('Dicabut lokal — server: ' + syncReasonMsg(r && r.reason), 'warning');
          } catch (e) { UI.toast('Dicabut lokal — server error: ' + e.message, 'warning'); }
        }
      }));
      wrap.querySelectorAll('button[data-del]').forEach(b => b.addEventListener('click', async () => {
        if (!await UI.confirmDialog('Hapus kode ' + b.dataset.del + ' dari daftar?')) return;
        Codes.deleteCode(b.dataset.del);
        renderRandomList();
        const key = getAdminKey();
        if (key && window.SupabaseSync && SupabaseSync.adminDeleteCodeByCode) {
          try {
            const r = await SupabaseSync.adminDeleteCodeByCode(key, b.dataset.del, SupabaseSync.APP_SLUG);
            if (r && r.success) UI.toast('Kode dihapus (server juga).', 'success');
            else if (r && r.reason === 'has_account') UI.toast('Dihapus lokal — kode di server masih terpakai akun.', 'info');
            else if (r && r.reason === 'not_found') UI.toast('Dihapus lokal (kode tidak ada di server).', 'info');
            else UI.toast('Dihapus lokal — server: ' + syncReasonMsg(r && r.reason), 'warning');
          } catch (e) { UI.toast('Dihapus lokal — server error: ' + e.message, 'warning'); }
        }
      }));
    }

    async function sendCodeViaWa(code) {
      const s = Codes.getPurchaseSettings();
      const nomor = prompt('Nomor WA penerima (mis 0812xxxx atau 62812xxxx):');
      if (nomor == null) return;
      const trimmed = String(nomor).trim();
      if (!trimmed) return UI.toast('Nomor kosong.', 'danger');
      const text = Codes.fillTemplate(s.sendTemplate || '', {
        KODE: code,
        APP: s.appName,
        URL: s.appUrl,
        NAMA: '',
        NIP: '',
      });
      const url = Codes.buildWaLink(trimmed, text);
      if (!url) return UI.toast('Nomor WA tidak valid.', 'danger');
      window.open(url, '_blank');
    }

    async function editNote(code) {
      const list = Codes.getCodes();
      const item = list.find(x => x.code === code);
      if (!item) return UI.toast('Kode tidak ditemukan.', 'danger');
      const cur = item.note || '';
      const v = prompt('Catatan / Pemilik untuk kode ' + code + '\n\nContoh: "Pak Fulan - MA Sukowono" atau "Bu Aminah - WA 0812xxxx".', cur);
      if (v == null) return; // cancel
      Codes.setNote(code, String(v).trim());
      renderRandomList();
      UI.toast('Catatan tersimpan.');
    }

    // ==== Panel Admin Key untuk sink kode ke server ====
    const akInput = document.getElementById('akServerKey');
    const akStatus = document.getElementById('akServerStatus');
    function renderAkStatus() {
      if (!akStatus) return;
      const k = getAdminKey();
      akStatus.innerHTML = k
        ? '<span class="text-success"><i class="bi bi-check-circle"></i> Admin Key tersimpan. Kode hanya siap dibagikan setelah server mengonfirmasi penerbitan.</span>'
        : '<span class="text-warning"><i class="bi bi-exclamation-triangle"></i> Admin Key belum diisi — kode baru BELUM terdaftar di server (login lintas perangkat belum jalan).</span>';
    }
    if (akInput) akInput.value = getAdminKey();
    renderAkStatus();
    const btnSaveAk = document.getElementById('btnSaveAkServer');
    if (btnSaveAk) btnSaveAk.addEventListener('click', () => {
      const v = String(akInput.value || '').trim();
      if (!v) { try { localStorage.removeItem(ADMIN_KEY_STORE); } catch (e) {} renderAkStatus(); return UI.toast('Admin Key dihapus dari perangkat ini.', 'info'); }
      try { localStorage.setItem(ADMIN_KEY_STORE, v); } catch (e) {}
      renderAkStatus();
      UI.toast('Admin Key disimpan. Klik Buat Kode untuk menerbitkan ke server.', 'success');
    });

    // Server-first: no local active code, public sync, or success message before acknowledgement.
    let publishing = false;
    function publishStatus(message, ok) {
      const el = document.getElementById('kodePublishStatus');
      if (el) el.innerHTML = '<div class="alert alert-' + (ok ? 'success' : 'warning') + ' mb-0">' + U.escapeHtml(message) + '</div>';
      UI.toast(message, ok ? 'success' : 'warning');
    }
    async function publishExisting(code, button) {
      if (publishing) return;
      const item = Codes.getCodes().find(c => c.code === code);
      if (!item || item.revoked || item.usedBy) return;
      if (!getAdminKey()) return publishStatus(syncReasonMsg('no_admin_key'), false);
      publishing = true;
      if (button) button.disabled = true;
      try {
        const r = await registerCodeToServer(code, item.tier === 'trial' ? 'trial' : 'pro');
        if (!r.ok) return publishStatus('Belum berhasil diterbitkan: ' + syncReasonMsg(r.reason) + ' Kode tetap disimpan; silakan coba lagi.', false);
        Codes.saveCodes(Codes.getCodes().map(c => c.code === code ? { ...c, serverPublishedAt: new Date().toISOString() } : c));
        renderRandomList();
        publishStatus('Kode berhasil diterbitkan di server: ' + code + '. Silakan salin dan bagikan.', true);
      } finally { publishing = false; if (button) button.disabled = false; }
    }
    async function createPublishedCodes(tier, count) {
      if (publishing) return;
      if (!getAdminKey()) return publishStatus(syncReasonMsg('no_admin_key'), false);
      if (count > 1 && !await UI.confirmDialog('Buat dan terbitkan ' + count + ' kode ' + tier.toUpperCase() + ' ke server?')) return;
      // Reserve in memory only. Failure must never leave a misleading local active row.
      const seen = new Set(Codes.getCodes().map(c => c.code));
      const arr = [];
      for (let i = 0; i < count; i++) {
        let code, tries = 0;
        do { code = Codes.genCode(tier === 'trial' ? 'TRIAL' : 'FULL'); tries++; }
        while (seen.has(code) && tries < 50);
        if (seen.has(code)) return publishStatus('Gagal membuat kode unik. Coba lagi.', false);
        seen.add(code);
        arr.push({ code, tier, createdAt: new Date().toISOString(), usedBy: null, usedAt: null, revoked: false });
      }
      publishing = true;
      const ids = ['btnGenFull', 'btnGenTrial', 'btnGen10Full', 'btnGen10Trial'];
      ids.forEach(id => { const b = document.getElementById(id); if (b) b.disabled = true; });
      try {
        const r = count === 1
          ? await registerCodeToServer(arr[0].code, tier === 'trial' ? 'trial' : 'pro')
          : await registerCodesToServer(arr.map(c => c.code), tier === 'trial' ? 'trial' : 'pro');
        if (!r.ok) return publishStatus('Kode belum diterbitkan: ' + syncReasonMsg(r.reason) + ' Tidak ada kode baru yang ditandai aktif.', false);
        const now = new Date().toISOString();
        Codes.saveCodes(arr.map(c => ({ ...c, serverPublishedAt: now })).concat(Codes.getCodes()));
        renderRandomList();
        publishStatus(count === 1 ? 'Kode berhasil diterbitkan di server: ' + arr[0].code + '. Silakan salin dan bagikan.' : count + ' kode berhasil diterbitkan di server. Silakan salin dan bagikan.', true);
      } finally {
        publishing = false;
        ids.forEach(id => { const b = document.getElementById(id); if (b) b.disabled = false; });
      }
    }
    [['btnGenFull', 'full', 1], ['btnGenTrial', 'trial', 1], ['btnGen10Full', 'full', 10], ['btnGen10Trial', 'trial', 10]].forEach(([id, tier, count]) => {
      const b = document.getElementById(id);
      if (b) b.addEventListener('click', () => createPublishedCodes(tier, count));
    });
    const btnClearUsed = document.getElementById('btnClearUsed');
    if (btnClearUsed) btnClearUsed.addEventListener('click', async () => {
      if (!await UI.confirmDialog('Hapus semua kode yang sudah dipakai atau dicabut?')) return;
      Codes.clearUsedAndRevoked();
      renderRandomList();
      UI.toast('Kode terpakai/dicabut dihapus.');
    });

    function exportRandomCsv() {
      const list = Codes.getCodes();
      if (!list.length) return UI.toast('Tidak ada kode untuk di-export.', 'warning');
      const head = ['No', 'Kode', 'Tier', 'Status', 'Pemilik (Akun)', 'Catatan / Pemilik', 'Tanggal Dibuat', 'Tanggal Dipakai'];
      const lines = [head.join(',')];
      list.forEach((c, i) => {
        const tier = (c.tier || 'full').toUpperCase();
        let status = 'Belum Dipakai';
        if (c.revoked) status = 'Dicabut';
        else if (c.usedBy) status = 'Sudah Diaktivasi';
        let usedBy = '';
        if (c.usedBy) { usedBy = ownerLabel(c); }
        const cols = [
          i + 1,
          c.code,
          tier,
          status,
          '"' + String(usedBy).replace(/"/g, '""') + '"',
          '"' + String(c.note || '').replace(/"/g, '""') + '"',
          c.createdAt ? c.createdAt.slice(0, 10) : '',
          c.usedAt ? c.usedAt.slice(0, 10) : '',
        ];
        lines.push(cols.join(','));
      });
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const fname = 'kode-aktivasi-random-' + (U.fmtTanggalISO ? U.fmtTanggalISO(new Date()) : new Date().toISOString().slice(0, 10)) + '.csv';
      U.downloadBlob(blob, fname);
      UI.toast(list.length + ' kode di-export ke CSV.');
    }

    async function exportRandomXlsx() {
      const list = Codes.getCodes();
      if (!list.length) return UI.toast('Tidak ada kode untuk di-export.', 'warning');
      const wb = new ExcelJS.Workbook();
      wb.creator = 'Pokjawas Madrasah Kab. Jember';
      const ws = wb.addWorksheet('Kode Aktivasi');
      const head = ['No', 'Kode Aktivasi', 'Tier', 'Status', 'Pemilik (Akun)', 'Catatan / Pemilik', 'Tanggal Dibuat', 'Tanggal Dipakai'];
      ws.addRow(head);
      const headerRow = ws.getRow(1);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E2A5A' } };
      headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
      headerRow.height = 22;
      list.forEach((c, i) => {
        const tier = (c.tier || 'full').toUpperCase();
        let status = 'Belum Dipakai';
        if (c.revoked) status = 'Dicabut';
        else if (c.usedBy) status = 'Sudah Diaktivasi';
        let usedBy = '';
        if (c.usedBy) { usedBy = ownerLabel(c); }
        ws.addRow([
          i + 1,
          c.code,
          tier,
          status,
          usedBy,
          c.note || '',
          c.createdAt ? c.createdAt.slice(0, 10) : '',
          c.usedAt ? c.usedAt.slice(0, 10) : '',
        ]);
      });
      // Style data rows + warna per status
      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const statusCell = row.getCell(4);
        const status = String(statusCell.value || '').toLowerCase();
        let bgColor = null;
        if (status === 'belum dipakai') bgColor = 'FFE8F5E9';
        else if (status === 'sudah diaktivasi') bgColor = 'FFF1F3F5';
        else if (status === 'dicabut') bgColor = 'FFFFEBEE';
        if (bgColor) {
          row.eachCell((cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgColor } };
          });
        }
        row.getCell(2).font = { name: 'Courier New', bold: true };
        row.eachCell((cell) => {
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFB0B0B0' } },
            left: { style: 'thin', color: { argb: 'FFB0B0B0' } },
            right: { style: 'thin', color: { argb: 'FFB0B0B0' } },
            bottom: { style: 'thin', color: { argb: 'FFB0B0B0' } },
          };
        });
      });
      ws.columns = [
        { width: 5 },
        { width: 26 },
        { width: 10 },
        { width: 12 },
        { width: 38 },
        { width: 30 },
        { width: 16 },
        { width: 16 },
      ];
      ws.getColumn(1).alignment = { horizontal: 'center' };
      ws.getColumn(2).alignment = { horizontal: 'center' };
      ws.getColumn(3).alignment = { horizontal: 'center' };
      ws.getColumn(4).alignment = { horizontal: 'center' };
      ws.getColumn(7).alignment = { horizontal: 'center' };
      ws.getColumn(8).alignment = { horizontal: 'center' };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      ws.autoFilter = { from: 'A1', to: 'H1' };
      // Sheet ringkasan
      const ws2 = wb.addWorksheet('Ringkasan');
      ws2.addRow(['Total kode', list.length]);
      ws2.addRow(['Belum Dipakai', list.filter(c => !c.usedBy && !c.revoked).length]);
      ws2.addRow(['Sudah Diaktivasi', list.filter(c => c.usedBy && !c.revoked).length]);
      ws2.addRow(['Dicabut', list.filter(c => c.revoked).length]);
      ws2.addRow(['FULL', list.filter(c => (c.tier || 'full') === 'full').length]);
      ws2.addRow(['TRIAL', list.filter(c => c.tier === 'trial').length]);
      ws2.addRow(['Generated at', new Date().toISOString().slice(0, 19).replace('T', ' ')]);
      ws2.getColumn(1).width = 22; ws2.getColumn(1).font = { bold: true };
      ws2.getColumn(2).width = 30;
      const buf = await wb.xlsx.writeBuffer();
      const fname = 'kode-aktivasi-random-' + (U.fmtTanggalISO ? U.fmtTanggalISO(new Date()) : new Date().toISOString().slice(0, 10)) + '.xlsx';
      U.downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fname);
      UI.toast(list.length + ' kode di-export ke Excel.');
    }

    function printRandom() {
      const list = Codes.getCodes();
      if (!list.length) return UI.toast('Tidak ada kode untuk dicetak.', 'warning');
      const w = window.open('', '_blank');
      const rowsHtml = list.map((c, i) => {
        const tier = (c.tier || 'full').toUpperCase();
        let status = 'Belum Dipakai';
        if (c.revoked) status = 'Dicabut';
        else if (c.usedBy) status = 'Sudah Diaktivasi';
        let usedBy = '-';
        if (c.usedBy) { usedBy = U.escapeHtml(ownerLabel(c)); }
        return `<tr><td>${i + 1}</td><td class="kode">${U.escapeHtml(c.code)}</td><td>${tier}</td><td>${status}</td><td>${usedBy}</td><td>${U.escapeHtml(c.note || '')}</td><td>${c.createdAt ? c.createdAt.slice(0, 10) : ''}</td><td>${c.usedAt ? c.usedAt.slice(0, 10) : ''}</td></tr>`;
      }).join('');
      const aktif = list.filter(c => !c.usedBy && !c.revoked).length;
      const dipakai = list.filter(c => c.usedBy && !c.revoked).length;
      const dicabut = list.filter(c => c.revoked).length;
      w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Daftar Kode Aktivasi Random</title>
        <style>
          body{font-family:Arial,sans-serif;padding:18px;}
          h2{margin:0 0 4px 0;color:#1E2A5A;}
          .sub{color:#555;margin-bottom:12px;font-size:.9em;}
          table{border-collapse:collapse;width:100%;font-size:.85em;}
          th,td{border:1px solid #444;padding:4px 8px;}
          th{background:#1E2A5A;color:#fff;}
          .kode{font-family:'Courier New',monospace;letter-spacing:.05em;font-weight:bold;}
          @media print{ .noprint{display:none;} body{padding:8px;} }
        </style></head><body>
        <h2>Daftar Kode Aktivasi Random e-RHK Pengawas Madrasah 2026</h2>
        <div class="sub">Pokjawas Kab. Jember &mdash; ${U.fmtTanggal ? U.fmtTanggal(new Date()) : new Date().toLocaleDateString('id-ID')} &mdash; Total: ${list.length} (Belum Dipakai: ${aktif}, Sudah Diaktivasi: ${dipakai}, Dicabut: ${dicabut})</div>
        <table><thead><tr>
          <th>No</th><th>Kode</th><th>Tier</th><th>Status</th><th>Pemilik (Akun)</th><th>Catatan / Pemilik</th><th>Dibuat</th><th>Dipakai</th>
        </tr></thead><tbody>${rowsHtml}</tbody></table>
        <p class="noprint"><button onclick="window.print()">Cetak</button></p>
      </body></html>`);
      w.document.close();
    }

    const btnRandomCsv = document.getElementById('btnRandomExportCsv');
    if (btnRandomCsv) btnRandomCsv.addEventListener('click', exportRandomCsv);
    const btnRandomXlsx = document.getElementById('btnRandomExportXlsx');
    if (btnRandomXlsx) btnRandomXlsx.addEventListener('click', exportRandomXlsx);
    const btnRandomPrint = document.getElementById('btnRandomPrint');
    if (btnRandomPrint) btnRandomPrint.addEventListener('click', printRandom);

    // Pencarian di tab Kode Tier (live filter saat mengetik).
    const kodeFilterEl = document.getElementById('kodeFilter');
    if (kodeFilterEl) {
      kodeFilterEl.addEventListener('input', renderRandomList);
      kodeFilterEl.addEventListener('search', renderRandomList);
      kodeFilterEl.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { kodeFilterEl.value = ''; renderRandomList(); }
      });
    }

    const kodeStatusEl = document.getElementById('kodeStatusFilter');
    if (kodeStatusEl) kodeStatusEl.addEventListener('change', renderRandomList);

    window.__refreshKodeList = renderRandomList;

    renderRandomList();
    renderRegistry();
    initTabAkun();

    // ===== Tab Kelola Akun Server (Pusat Lisensi) =====
    function initTabAkun() {
      const keyIn = document.getElementById('akKeyInline');
      const listWrap = document.getElementById('akunList');
      const statsWrap = document.getElementById('akunStats');
      const cntEl = document.getElementById('akunCount');
      const filterEl = document.getElementById('akunFilter');
      if (!keyIn || !listWrap) return;

      keyIn.value = getAdminKey();
      let accounts = [];

      function reasonMsgAk(r) {
        const m = {
          no_admin_key: 'Admin Key belum diisi.',
          invalid_admin_key: 'Admin Key salah.',
          network_error: 'Server tidak terjangkau.',
          not_found: 'Akun tidak ditemukan.',
        };
        return m[(r && r.reason)] || ((r && r.reason) || 'gagal');
      }

      function fmtWaktu(iso) {
        if (!iso) return '-';
        try { return new Date(iso).toLocaleString('id-ID'); } catch (e) { return iso; }
      }

      function renderAkun() {
        const q = String(filterEl && filterEl.value || '').toUpperCase();
        let rows = accounts.slice();
        if (q) rows = rows.filter(a =>
          String(a.username || '').toUpperCase().includes(q) ||
          String(a.fullname || '').toUpperCase().includes(q) ||
          String(a.madrasah || '').toUpperCase().includes(q) ||
          String(a.kabupaten || '').toUpperCase().includes(q));
        if (cntEl) cntEl.textContent = String(accounts.length);
        if (!rows.length) {
          listWrap.innerHTML = '<div class="text-muted small p-3 text-center">' + (accounts.length ? 'Tidak ada akun yang cocok dengan pencarian.' : 'Belum ada akun. Akun terbentuk saat pengguna melakukan aktivasi dengan kode.') + '</div>';
          return;
        }
        listWrap.innerHTML = `
          <div class="table-responsive" style="max-height:520px;">
            <table class="table table-sm table-hover align-middle mb-0">
              <thead class="table-light position-sticky top-0"><tr>
                <th>Username</th><th>Nama</th><th>Madrasah</th><th>Kabupaten</th><th>Role</th>
                <th>Status</th><th>Login Terakhir</th><th class="text-end" style="width:11.5rem;">Aksi</th>
              </tr></thead>
              <tbody>
                ${rows.map(a => {
                  const blocked = a.status !== 'active';
                  return `<tr>
                  <td style="font-family:'Courier New',monospace;font-size:.82em;">${U.escapeHtml(a.username)}</td>
                  <td>${U.escapeHtml(a.fullname || '-')}</td>
                  <td class="small">${U.escapeHtml(a.madrasah || '-')}</td>
                  <td class="small">${U.escapeHtml(a.kabupaten || '-')}</td>
                  <td><span class="badge ${a.role === 'admin' ? 'bg-success' : 'bg-secondary'}">${U.escapeHtml(a.role || 'user')}</span></td>
                  <td><span class="badge ${blocked ? 'bg-danger' : 'bg-success'}">${blocked ? 'Diblokir' : 'Aktif'}</span></td>
                  <td class="small text-muted">${fmtWaktu(a.last_login_at)}</td>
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
            </table>
          </div>
          <div class="small text-muted mt-2">Blokir = akun tidak bisa login, data lokal di perangkat pengguna tidak dihapus. Hapus = kode aktivasi bebas dipakai akun baru.</div>
        `;

        function findAccount(id) { return accounts.find(x => String(x.id) === String(id)) || null; }

        async function act(action, id, payload, okMsg, confirmMsg) {
          if (confirmMsg && !await UI.confirmDialog(confirmMsg)) return false;
          const r = await SupabaseSync.adminAccountAction(getAdminKey(), action, id, payload);
          const ok = r && r.success === true;
          if (!ok && action !== 'devices') UI.toast('Gagal: ' + reasonMsgAk(r), 'danger');
          if (ok && okMsg) UI.toast(okMsg, 'success');
          return ok ? r : false;
        }

        // --- Edit Identitas ---
        listWrap.querySelectorAll('button[data-ak-edit]').forEach(b => b.addEventListener('click', async () => {
          const a = findAccount(b.dataset.akEdit);
          if (!a) return;
          const body = `
            <div class="alert alert-info small py-2"><i class="bi bi-info-circle"></i> Identitas diisi pengguna saat aktivasi. Admin bisa memperbaiki/melengkapi di sini.</div>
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
            <button class="btn btn-warning w-100" id="ea-save"><i class="bi bi-check-circle"></i> Simpan</button>`;
          UI.showModal('Edit Identitas Akun', body, {
            onMount: (wrap, close) => {
              wrap.querySelector('#ea-save').addEventListener('click', async () => {
                const username = String(wrap.querySelector('#ea-username').value || '').trim().toLowerCase();
                if (!username) return UI.toast('Username wajib diisi.', 'danger');
                const btn = wrap.querySelector('#ea-save');
                btn.disabled = true;
                const r = await act('edit', a.id, {
                  username,
                  fullname: wrap.querySelector('#ea-nama').value.trim(),
                  madrasah: wrap.querySelector('#ea-madrasah').value.trim(),
                  kabupaten: wrap.querySelector('#ea-kabupaten').value.trim(),
                  role: wrap.querySelector('#ea-role').value,
                }, 'Identitas akun diperbarui.');
                btn.disabled = false;
                if (r) { close(); loadAkun(); }
              });
            },
          });
        }));

        // --- Reset Password ---
        listWrap.querySelectorAll('button[data-ak-reset]').forEach(b => b.addEventListener('click', async () => {
          const a = findAccount(b.dataset.akReset);
          if (!a) return;
          const body = `
            <p class="small text-muted">Akun: <code>${U.escapeHtml(a.username)}</code></p>
            <div class="mb-2"><label class="form-label small fw-bold">Password Baru</label><input class="form-control" id="rp-pass" placeholder="Minimal 6 karakter"></div>
            <div class="form-text mb-2">Gunakan kombinasi huruf &amp; angka, lalu bagikan ke pemilik akun.</div>
            <button class="btn btn-primary w-100" id="rp-save"><i class="bi bi-check-circle"></i> Reset Password</button>`;
          UI.showModal('Reset Password', body, {
            onMount: (wrap, close) => {
              wrap.querySelector('#rp-save').addEventListener('click', async () => {
                const pw = String(wrap.querySelector('#rp-pass').value || '');
                if (pw.length < 6) return UI.toast('Password minimal 6 karakter.', 'danger');
                const btn = wrap.querySelector('#rp-save');
                btn.disabled = true;
                const r = await act('reset-password', a.id, { password: pw }, 'Password direset. Beri tahu pengguna password barunya.');
                btn.disabled = false;
                if (r) close();
              });
            },
          });
        }));

        // --- Perangkat ---
        listWrap.querySelectorAll('button[data-ak-devices]').forEach(b => b.addEventListener('click', async () => {
          const a = findAccount(b.dataset.akDevices);
          if (!a) return;
          UI.showModal('Perangkat Akun: ' + a.username,
            '<div class="text-center py-3"><span class="spinner-border spinner-border-sm"></span> Memuat…</div>', {
            size: 'lg',
            onMount: async (wrap) => {
              const r = await SupabaseSync.adminAccountAction(getAdminKey(), 'devices', a.id, {});
              if (!r || r.success !== true) {
                wrap.innerHTML = `<div class="alert alert-danger mb-0">Gagal memuat perangkat. ${U.escapeHtml(reasonMsgAk(r))}</div>`;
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
                    <td class="small text-muted">${fmtWaktu(d.first_seen)}</td>
                    <td class="small text-muted">${fmtWaktu(d.last_seen)}</td>
                  </tr>`).join('')}</tbody>
                </table></div>
                <div class="small text-muted mt-2">Hanya device ID &amp; user agent. IP dan lokasi tidak disimpan.</div>`;
            },
          });
        }));

        // --- Blokir / Buka Blokir ---
        listWrap.querySelectorAll('button[data-ak-block]').forEach(b => b.addEventListener('click', async () => {
          const ok = await act('block', b.dataset.akBlock, {},
            'Akun diblokir. Pengguna tidak bisa login.',
            'Blokir akun ini? Pengguna tidak bisa login lagi (data lokalnya tetap ada).');
          if (ok) loadAkun();
        }));
        listWrap.querySelectorAll('button[data-ak-unblock]').forEach(b => b.addEventListener('click', async () => {
          const ok = await act('unblock', b.dataset.akUnblock, {}, 'Blokir dibuka. Akun bisa login kembali.');
          if (ok) loadAkun();
        }));

        // --- Hapus Akun ---
        listWrap.querySelectorAll('button[data-ak-del]').forEach(b => b.addEventListener('click', async () => {
          const ok = await act('delete', b.dataset.akDel, {},
            'Akun dihapus. Kode aktivasi bebas dipakai akun baru.',
            'HAPUS akun "' + (b.dataset.username || '') + '" dari server? Kode aktivasi menjadi bebas dipakai akun baru. Tindakan ini tidak bisa dibatalkan.');
          if (ok) loadAkun();
        }));
      }

      async function loadAkun() {
        const key = getAdminKey();
        if (!key) {
          listWrap.innerHTML = '<div class="alert alert-warning mb-0 small"><i class="bi bi-exclamation-triangle"></i> Admin Key belum diisi. Isi di kolom atas (atau tab <em>Kode Aktivasi</em>), lalu klik <strong>Muat Data</strong>.</div>';
          return;
        }
        listWrap.innerHTML = '<div class="text-muted small"><span class="spinner-border spinner-border-sm"></span> Memuat akun…</div>';
        if (statsWrap) statsWrap.innerHTML = '';
        const [res, stats] = await Promise.all([
          SupabaseSync.adminListAccounts(key, SupabaseSync.APP_SLUG),
          SupabaseSync.adminGetAccountStats ? SupabaseSync.adminGetAccountStats(key, SupabaseSync.APP_SLUG) : Promise.resolve(null),
        ]);
        if (!res || res.success !== true) {
          listWrap.innerHTML = `<div class="alert alert-danger mb-0 small"><i class="bi bi-x-circle"></i> Gagal memuat akun. ${U.escapeHtml(reasonMsgAk(res))}</div>`;
          return;
        }
        accounts = res.accounts || [];
        if (res.legacyUnavailable) UI.toast('Akun server baru dimuat; server lama belum terjangkau.', 'warning');
        if (stats && stats.success && statsWrap) {
          statsWrap.innerHTML = `
            <div class="row g-2">
              <div class="col-12 col-md-4"><div class="border rounded p-2 text-center"><div class="h4 mb-0 text-info">${stats.total_accounts || 0}</div><div class="small text-muted">Akun Terdaftar</div></div></div>
              <div class="col-6 col-md-4"><div class="border rounded p-2 text-center"><div class="h4 mb-0 text-success">${stats.active_accounts || 0}</div><div class="small text-muted">Akun Aktif</div></div></div>
              <div class="col-6 col-md-4"><div class="border rounded p-2 text-center"><div class="h4 mb-0 text-danger">${stats.revoked_accounts || 0}</div><div class="small text-muted">Akun Diblokir</div></div></div>
            </div>`;
        }
        renderAkun();
      }

      const btnLoad = document.getElementById('btnAkunLoad');
      if (btnLoad) btnLoad.addEventListener('click', () => {
        const v = String(keyIn.value || '').trim();
        if (!v) return UI.toast('Admin Key kosong.', 'danger');
        try { localStorage.setItem(ADMIN_KEY_STORE, v); } catch (e) {}
        renderAkStatus();
        loadAkun();
      });
      if (filterEl) filterEl.addEventListener('input', renderAkun);
      const btnFull = document.getElementById('btnAkunOpenFull');
      if (btnFull) btnFull.addEventListener('click', () => { location.hash = '#/admin/akun-server'; });
    }
  };
})();
