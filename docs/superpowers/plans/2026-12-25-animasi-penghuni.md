# Animasi Penghuni Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Menambah animasi dari referensi tanpa menghambat penghuni.
**Architecture:** Komponen client kecil di `src/components/ui/`, sisanya CSS di `globals.css`.
**Tech Stack:** Next 16, React 19, `motion` 12, Tailwind 4, vitest.
**Spec:** `docs/superpowers/specs/2026-12-25-animasi-penghuni-design.md`

## Global Constraints
- Tanpa dependency baru. Impor dari `motion/react`.
- Reduced motion: angka langsung final, pil pindah tanpa luncur, garis cahaya diam.
- Hover hanya di perangkat ber-hover.

## Review Focus
- grand_total 0 atau null: batang tidak tampil, tidak membagi nol.
- sisa > grand_total atau negatif: persen dijepit 0..100.
- Durasi kalkulator diganti cepat: angka berakhir di nilai terbaru.
- Sidebar dan dock sama-sama terpasang: `layoutId` harus berbeda.
- Kartu memakai `overflow-hidden` atau pseudo-element lain: garis cahaya tidak merusaknya.

## Tasks
1. `ui/angka-naik.tsx`: `AngkaNaik({ nilai: number; dariNol?: boolean; durasi?: number })`, teks `formatRupiah`. Pakai di DetailTagihan (dariNol, 0.6) dan KalkulatorSewa.
2. `bottom-nav.tsx`: pil `layoutId="pil-dock"` dan `"pil-sidebar"`.
3. Dibatalkan: batang progres (keputusan Owner).
4. `stagger.tsx` scale 0.97; `globals.css` kelas `.kartu-hidup` (angkat 2px + garis cahaya) dan `.garis-sekali`.
5. `npm test`, `npm run typecheck`, `npm run lint`, cek browser.
