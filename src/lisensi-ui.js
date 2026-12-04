// Tampilan jendela aktivasi lisensi MineGeo
(() => {
  const inp = document.getElementById('key');
  const go = document.getElementById('go');
  const msg = document.getElementById('msg');
  const pesan = (t, cls) => { msg.textContent = t || ''; msg.className = 'msg ' + (cls || ''); };

  window.lisensi.awal().then((a) => { if (a && a.pesan) pesan(a.pesan, 'err'); });

  inp.addEventListener('input', () => {
    const raw = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
    inp.value = (raw.match(/.{1,4}/g) || []).join('-');
    pesan('');
  });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });

  go.addEventListener('click', async () => {
    const kode = inp.value.trim();
    if (!/^[A-Z0-9]{4}(-[A-Z0-9]{4}){3}$/.test(kode)) { pesan('Format kode: XXXX-XXXX-XXXX-XXXX (16 huruf/angka).', 'err'); inp.focus(); return; }
    go.disabled = true; go.textContent = 'Memeriksa…'; pesan('');
    const r = await window.lisensi.aktifkan(kode);
    if (r && r.ok) {
      pesan('Berhasil! MineGeo aktif' + (r.name ? ' atas nama ' + r.name : '') + '. Membuka aplikasi…', 'ok');
    } else {
      pesan((r && r.error) || 'Kode tidak dapat diaktifkan.', 'err');
      go.disabled = false; go.textContent = 'Aktifkan';
    }
  });

  document.getElementById('beli').addEventListener('click', () => window.lisensi.buka('beli'));
  document.getElementById('wa').addEventListener('click', () => window.lisensi.buka('wa'));
  document.getElementById('keluar').addEventListener('click', () => window.lisensi.keluar());
  inp.focus();
})();
