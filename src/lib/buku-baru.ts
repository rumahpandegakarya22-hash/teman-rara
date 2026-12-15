/** Sama dengan BUKU_BARU di Ops: tagihan dan pembayaran dibaca dari buku akuntansi baru. Setel keduanya bersamaan. */
export const bukuBaru = (): boolean => process.env.BUKU_BARU === "1";
