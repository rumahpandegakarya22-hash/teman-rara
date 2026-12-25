# Animasi dari dashboard-mini-integration untuk Teman Rara

Disetujui 2026-12-25.

## Tujuan
Membawa animasi referensi yang belum ada di Teman Rara, dengan syarat tidak menghambat penghuni (mayoritas lewat HP) membaca atau mengetuk.

## Bukan tujuan
- Sparkline dan donat: tidak ada data deret.
- Dependency baru, atau menyalin file referensi (framer-motion + Tailwind 3).

## Pendekatan
Dipilih: tanam ke komponen yang ada dengan `motion` 12 dan Tailwind 4.
Ditolak: salin komponen referensi (dependency ganda, warna dan versi Tailwind berbeda, grafiknya tanpa data).

## Desain
| Animasi | Tempat | Perilaku |
|---|---|---|
| Angka naik | Total di DetailTagihan | 0 ke nilai, 0,6 dtk, sekali |
| Angka naik | Perkiraan total KalkulatorSewa | nilai lama ke baru saat input berubah |
| Pil aktif | BottomNav, SidebarNav | `layoutId`, spring |
| Muncul membesar | StaggerItem | scale 0,97 ke 1 |
| Terangkat | kartu yang bisa diketuk | hover 2px, hanya perangkat ber-hover |
| Garis cahaya | kartu yang bisa diketuk, DetailTagihan | hover/fokus; di perangkat sentuh satu putaran pada DetailTagihan |

Reduced motion: angka langsung final, pil pindah tanpa luncur, garis cahaya diam.

Revisi: batang progres dibatalkan dan label "Bayar Sebagian" disembunyikan (keputusan Owner).

Tambahan: logo pembuka sekali per sesi (0,8 dtk) dan teks kartu muncul beruntun (TeksKartu/Baris); keduanya dilewati saat reduced motion.
