# Pulau Angin — Saptarasa Attunement

Lore: Dalam dunia **Eka-Rasa**, **Cakra Agung** retak. **Aetheris** dan **Vespera** memulai perjalanan dari **Kota Angin** (wilayah **Bayu**) untuk menyelaraskan tujuh rasa: **Agni, Tirta, Vajra, Hima, Bayu, Bhumi, Vana**. Sistem **Saptarasa Attunement** memakai 7 Cakra Shard, Gema Selaras (0,6s), dan Retak Harmoni (Burst A → Skill B dalam 4 detik).

Game 3D dunia terbuka. Dibuat dengan Three.js, Vite, dan TypeScript. Semua model dibuat dari kode (low-poly), tanpa file gambar atau suara.

## Arsitektur singkat

- `src/systems/saptarasa/` — mini-engine murni (tanpa Three.js/DOM): types, EventBus, SeededRng, AttunementEngine, ReactionResolver, protocol, elements.
- `src/entities/player/saptarasaBridge.ts` — adapter tipis ke karakter.
- `src/network/saptarasaNetAdapter.ts` — adapter protokol ke transport WebSocket.
- `src/ui/pranaMenu/` — menu ESC bergaya SAO (DOM/CSS).
- `src/ui/loreCopy.ts` — kamus teks selaras lore.
- `src/world/cities/kotaAngin.ts` — konfigurasi Kota Angin (Bayu).

## Feature flag

- `ENABLE_SAPTARASA_ENGINE` (default true) di `src/systems/saptarasa/featureFlag.ts`. Ubah ke false untuk rollback instan.

## Cara menjalankan

```bash
npm install
npm run dev
```

Buka alamat yang muncul di terminal (biasanya http://localhost:5173). Klik layar untuk mengunci mouse.

Build produksi: `npm run build`, lalu `npm run preview`.

## Multiplayer lewat WiFi (LAN)

1. Di laptop host, jalankan:

   ```bash
   npm run host
   ```

   Perintah ini membangun game lalu menjalankan server di port 5173. Terminal menampilkan alamat laptop dan alamat WiFi, misalnya `http://192.168.1.10:5173`.
2. Di laptop atau ponsel lain yang tersambung ke WiFi yang sama, buka alamat WiFi itu di browser.
3. Isi nama pemain di layar judul, lalu klik **Mulai Baru**.

Pemain lain akan tampak sebagai karakter chibi dengan nama di atas kepalanya. Gerak, lari, lompat, meluncur, panjat, ganti elemen, serangan, dan skill ikut tersinkron. Label di kiri atas menunjukkan status koneksi dan jumlah pemain lain.

Catatan:
- Jika perangkat lain tidak bisa membuka alamat LAN, izinkan Node.js di firewall Windows (jaringan privat) atau buka port 5173.
- Port bisa diganti: `PORT=8080 node server.mjs` (Git Bash) atau `$env:PORT=8080; node server.mjs` (PowerShell).
- Mode pengembangan: jalankan `npm run dev` di port 5173 dan `PORT=8787 node server.mjs` di terminal lain. Game dev otomatis memakai WebSocket port 8787. Alamat server lain bisa dipaksa dengan `?server=ws://192.168.1.10:8080`.
- Yang disinkronkan hanya pemain. Musuh, peti, obor, bos, dan simpanan tetap milik masing-masing perangkat (belum ada dunia bersama).
- Tanpa server, game tetap jalan sendiri dan label menunjukkan `Multiplayer: offline`.

## Kontrol

| Tombol | Aksi |
| --- | --- |
| WASD | jalan |
| Mouse | lihat sekeliling |
| Shift | lari (pakai stamina) |
| Space | lompat; tekan lagi di udara untuk meluncur |
| W di tebing curam | memanjat (pakai stamina) |
| Klik kiri | serangan pedang kombo 3 tebasan |
| E | skill elemen |
| Q | burst (butuh energi penuh) |
| Klik kanan | dash singkat (kebal saat dash) |
| F | bicara dengan penduduk / buka kios Pedagang Sari / teleport di titik teleport |
| H | minum Ramuan Prana (+400 HP) |
| 1–7 atau klik ikon kanan atas | ganti elemen (jeda 3,5 detik) |
| Esc | buka/tutup menu Saptarasa (SAO-style); jeda game |

## Isi pulau

- Desa Angin (titik awal): 4 rumah, penduduk desa, 1 titik teleport.
- Danau di barat, Pantai Selatan, Puncak Gunung dengan patung dan titik teleport, Reruntuhan dengan Golem Batu.
- 14 peti harta dan 2 teka-teki obor. Nyalakan 3 obor dengan elemen Api untuk membuka peti besar.
- 10 slime, 6 goblin, 1 bos. Musuh kecil muncul lagi setelah 60 detik; bos setelah 5 menit.

## Pedang, rupie, dan teks damage

- Karakter memakai pedang baja di tangan kanan. Kombo 3 tebasan: kanan ke kiri, balas kiri ke kanan, lalu tebasan atas ke bawah.
- Rupie (mata uang) didapat dari membuka peti (25–40, peti besar 160) dan mengalahkan monster (slime 6, goblin 14, Golem Batu 180). Jumlah rupie tampil di kiri atas dan ikut tersimpan.
- Saat memberi atau menerima damage, angka melayang muncul: warna sesuai elemen, angka lebih besar untuk burst dan reaksi, serta teks khusus untuk reaksi, tameng, heal, dan rupie.

## Elemen

Angin, Tanah, Petir, Tumbuhan, Air, Api, Es. Tiap elemen punya skill (E) dan burst (Q) sendiri.

Reaksi elemen (musuh kena elemen kedua saat masih kena elemen pertama):

| Pasangan | Reaksi | Efek |
| --- | --- | --- |
| Air + Es | Beku | musuh membeku |
| Api + Tumbuhan | Bakar | musuh terbakar |
| Petir + Air | Sengatan | petir melompat ke musuh lain |
| Angin + Api | Kobar | ledakan kecil di sekitar musuh |
| Api + Es | Leleh | kerusakan bonus besar |

## Simpanan

Progres disimpan di localStorage browser: posisi, elemen aktif, HP, energi, rupie, peti, titik teleport, obor, status bos, dan waktu hari. Hapus lewat tombol "Hapus Simpanan" di menu jeda. Nama pemain disimpan terpisah di `localStorage` kunci `pulau-angin-name`.

## Struktur kode

- `src/terrain/terrain.ts` — bentuk pulau (rumus tinggi tanah)
- `src/world/world.ts` — langit, hari-malam, tumbuhan, desa, reruntuhan, patung, peti, obor, titik teleport
- `src/world/nusantaraLandmarks.ts` — landmark prosedural PBR Nusantara (Gapura Candi Bentar, Bale Bengong, Beringin Keramat, Umbul-Umbul)
- `src/world/externalProps.ts` — pemuat asinkron properti 3D GLB/glTF (atribusi CC-BY-4.0 & CC0 di `public/assets/models/ATTRIBUTION.md`)
- `src/textures/textures.ts` — tekstur prosedural dari canvas (tanah, batu, kayu, atap, air)
- `src/entities/character.ts` — model chibi, pedang, dan animasi karakter
- `src/entities/player.ts` — gerak, panjat, meluncur, serangan, 7 skill, 7 burst, rupie
- `src/network/net.ts` — klien WebSocket multiplayer
- `src/network/remote.ts` — karakter pemain lain dan label namanya
- `server.mjs` — server LAN: berkas statis `dist/` dan relay WebSocket `/ws`
- `src/entities/enemies.ts` — slime, goblin, bos, reaksi elemen
- `src/systems/fx.ts` — efek visual
- `src/systems/audio.ts` — efek suara WebAudio
- `src/ui/ui.ts` — HUD, minimap, dialog, panel teleport
- `src/main.ts` — kamera, input, loop utama, simpan-muat, rupie, multiplayer
- `src/core/config.ts` — konfigurasi dan elemen
- `src/systems/music.ts` — musik klasik
- `src/systems/touch.ts` — kontrol sentuh
- `src/systems/quests.ts` — sistem quest NPC dan progres misi
- `src/systems/progression.ts` — level, XP, ramuan, tempa senjata, dan kosmetik jubah
- `src/ui/shop/` — antarmuka kios Pedagang Sari (toko Rupie)
- `src/save/save.ts` — simpanan localStorage
- `vite.config.ts` — pemisahan chunk vendor (`three`)

## Pengujian

```bash
npm test
npm run build
```
