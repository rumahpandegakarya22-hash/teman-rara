import "server-only";
import { auth } from "@clerk/nextjs/server";
import { cache } from "react";
import { and, asc, desc, eq, gt, isNotNull, isNull, lt, lte, sql, type SQL, or } from "drizzle-orm";
import { db } from "@/db";
import {
  activeTenant,
  invoiceSewa,
  kamar,
  payment,
  trAccount,
  trKamarWifi,
  trPaymentProof,
  aktCicilan,
  aktTagihanSaldo,
} from "@/db/schema";
import { hariIniWIB, tambahHari } from "@/lib/waktu";
import { bukuBaru } from "@/lib/buku-baru";

type Tenant = typeof activeTenant.$inferSelect;
type Kamar = typeof kamar.$inferSelect;
type Wifi = typeof trKamarWifi.$inferSelect;

// Bentuk yang sama dengan hasil inner join active_tenant + kamar + left join wifi.
export type Penghuni = {
  id_penghuni: string;
  nama: Tenant["nama_lengkap"];
  no_hp: Tenant["no_hp"];
  email: Tenant["email"];
  tanggal_masuk: Tenant["tanggal_masuk"];
  id_kamar: Kamar["id_kamar"];
  no_kamar: Kamar["no_kamar"];
  tipe_kamar: Kamar["tipe_kamar"];
  harga_bulan: Kamar["harga_bulan"];
  harga_3bulan: Kamar["harga_3bulan"];
  harga_6bulan: Kamar["harga_6bulan"];
  harga_9bulan: Kamar["harga_9bulan"];
  harga_tahun: Kamar["harga_tahun"];
  fasilitas: Kamar["fasilitas"];
  wifi_ssid: Wifi["username"] | null;
  wifi_password: Wifi["password"] | null;
};

export type SesiPenghuni =
  | { status: "tamu" | "belum_klaim" | "berakhir"; penghuni: null }
  | { status: "aktif"; penghuni: Penghuni };

/**
 * Satu-satunya penentu status penghuni. Halaman tidak boleh punya kriteria
 * sendiri: dulu status dan data penghuni dihitung dua fungsi berbeda, yang satu
 * ikut join tabel kamar dan yang satu tidak, sehingga /kamar dan /onboarding
 * bisa saling melempar tanpa henti.
 *
 * "berakhir" mencakup penghuni yang sudah check-out (trigger existing menghapus
 * baris active_tenant) maupun data kamar yang tidak lagi lengkap.
 *
 * Akun dan data penghuni diambil dalam SATU query (round trip ke Turso mahal),
 * dan di-cache per request supaya pemanggilan berulang tidak query ulang.
 */
export const getSesiPenghuni = cache(async (): Promise<SesiPenghuni> => {
  // Bypass login KHUSUS dev lokal — butuh DUA syarat sekaligus, dan `NODE_ENV`
  // di Vercel selalu 'production' sehingga variabel yang tak sengaja terbawa ke
  // sana tetap mati. Akun yang dipakai diambil dari tr_account sungguhan supaya
  // yang tampil data asli, bukan penghuni karangan.
  if (process.env.NODE_ENV !== "production" && process.env.DEV_BYPASS_AUTH === "1") {
    return cariSesi(isNull(trAccount.revoked_at));
  }

  const { userId } = await auth();
  if (!userId) return { status: "tamu", penghuni: null };
  return cariSesi(eq(trAccount.clerk_user_id, userId));
});

async function cariSesi(kondisi: SQL | undefined): Promise<SesiPenghuni> {
  const [row] = await db
    .select({
      revoked_at: trAccount.revoked_at,
      id_penghuni: activeTenant.id_penghuni,
      nama: activeTenant.nama_lengkap,
      no_hp: activeTenant.no_hp,
      email: activeTenant.email,
      tanggal_masuk: activeTenant.tanggal_masuk,
      id_kamar: kamar.id_kamar,
      no_kamar: kamar.no_kamar,
      tipe_kamar: kamar.tipe_kamar,
      harga_bulan: kamar.harga_bulan,
      harga_3bulan: kamar.harga_3bulan,
      harga_6bulan: kamar.harga_6bulan,
      harga_9bulan: kamar.harga_9bulan,
      harga_tahun: kamar.harga_tahun,
      fasilitas: kamar.fasilitas,
      wifi_ssid: trKamarWifi.username,
      wifi_password: trKamarWifi.password,
    })
    .from(trAccount)
    .leftJoin(activeTenant, eq(activeTenant.id_penghuni, trAccount.id_penghuni))
    .leftJoin(kamar, eq(kamar.id_kamar, activeTenant.kamar_id))
    .leftJoin(trKamarWifi, eq(trKamarWifi.id_kamar, kamar.id_kamar))
    .where(kondisi)
    .limit(1);

  if (!row) return { status: "belum_klaim", penghuni: null };
  const { revoked_at, ...penghuni } = row;
  if (revoked_at || !penghuni.id_penghuni || !penghuni.id_kamar) return { status: "berakhir", penghuni: null };

  // Join kiri membuat tipe kolom nullable; guard di atas menjamin tenant dan kamar ada.
  return { status: "aktif", penghuni: penghuni as Penghuni };
}

/** Dipakai route API dan server action yang hanya butuh datanya. */
export async function getPenghuniAktif() {
  const sesi = await getSesiPenghuni();
  return sesi.penghuni;
}

// Total payment berstatus Paid untuk invoice di baris yang sedang dibaca.
// Subquery berkorelasi, jadi tagihan + dibayar didapat dalam satu round trip.
const dibayarSql = sql<number>`COALESCE((SELECT SUM(${payment.amount}) FROM ${payment}
  WHERE ${payment.invoice_sewa_id} = ${invoiceSewa.id} AND ${payment.status} = 'Paid'), 0)`;

// Buku baru (BUKU_BARU): total dan dibayar dari view akt_tagihan_saldo. NULL bila invoice belum
// tersalin ke buku baru atau modenya mati; pemanggil lalu memakai aturan lama.
const dariView = (kolom: "total" | "dibayar") =>
  bukuBaru()
    ? sql<number | null>`(SELECT v.${sql.raw(kolom)} FROM akt_tagihan_saldo v
        WHERE v.invoice_sewa_id = ${invoiceSewa.id} AND v.void_pada IS NULL LIMIT 1)`
    : sql<number | null>`NULL`;

const jatuhTempoCicilan = () =>
  bukuBaru()
    ? sql<string | null>`(SELECT v.jatuh_tempo_cicilan FROM akt_tagihan_saldo v
        WHERE v.invoice_sewa_id = ${invoiceSewa.id} AND v.void_pada IS NULL AND v.sisa > 0 LIMIT 1)`
    : sql<string | null>`NULL`;

const nominalCicilan = () =>
  bukuBaru()
    ? sql<number | null>`(SELECT v.nominal_cicilan FROM akt_tagihan_saldo v
        WHERE v.invoice_sewa_id = ${invoiceSewa.id} AND v.void_pada IS NULL LIMIT 1)`
    : sql<number | null>`NULL`;

const voidDiBuku = () =>
  bukuBaru()
    ? sql`NOT EXISTS (SELECT 1 FROM akt_tagihan_saldo v WHERE v.invoice_sewa_id = ${invoiceSewa.id} AND v.void_pada IS NOT NULL)`
    : undefined;

/**
 * Tagihan sewa terbaru. Jatuh tempo memakai `periode_akhir` sesuai keputusan
 * Owner. Status dihitung, bukan disimpan: sistem existing menandai lunas lewat
 * `tanggal_pembayaran`, dan cicilan tercatat sebagai baris `payment` terpisah.
 */
export async function getTagihanTerbaru(idPenghuni: string) {
  const [inv] = await db
    .select({
      id: invoiceSewa.id,
      no_inv: invoiceSewa.no_inv,
      periode_awal: invoiceSewa.periode_awal,
      periode_akhir: invoiceSewa.periode_akhir,
      jumlah_bulan: invoiceSewa.jumlah_bulan,
      harga_sewa: invoiceSewa.harga_sewa,
      tambahan_listrik: invoiceSewa.tambahan_listrik,
      total_sewa: invoiceSewa.total_sewa,
      total_listrik: invoiceSewa.total_listrik,
      subtotal: invoiceSewa.subtotal,
      diskon: invoiceSewa.diskon,
      pajak: invoiceSewa.pajak,
      grand_total: invoiceSewa.grand_total,
      tanggal_pembayaran: invoiceSewa.tanggal_pembayaran,
      dibayar: dibayarSql,
      total_buku: dariView("total"),
      dibayar_buku: dariView("dibayar"),
      jatuh_tempo_cicilan: jatuhTempoCicilan(),
      nominal_cicilan: nominalCicilan(),
    })
    .from(invoiceSewa)
    .where(and(eq(invoiceSewa.id_penghuni, idPenghuni), isNull(invoiceSewa.void_pada), voidDiBuku()))
    .orderBy(desc(invoiceSewa.periode_akhir))
    .limit(1);

  if (!inv) return null;

  const { total_buku, dibayar_buku, ...tagihan } = inv;
  const dibukukan = total_buku != null && dibayar_buku != null;
  const total = dibukukan ? total_buku : (inv.grand_total ?? 0);
  const dibayar = Math.round(dibukukan ? dibayar_buku : inv.dibayar);
  const hariIni = hariIniWIB();

  const lunas = dibukukan ? dibayar >= total : !!inv.tanggal_pembayaran;
  const status: "lunas" | "sebagian" | "nunggak" | "belum" = lunas
    ? "lunas"
    : dibayar > 0 && dibayar < total
      ? "sebagian"
      : inv.periode_akhir && inv.periode_akhir < hariIni
        ? "nunggak"
        : "belum";

  // Jadwal cicilan hanya berarti selama tagihan sedang dicicil.
  const jatuh_tempo_cicilan = status === "sebagian" ? tagihan.jatuh_tempo_cicilan : null;

  // Tiap pembayaran yang sudah masuk adalah satu cicilan yang lunas.
  const cicilan =
    status === "sebagian" && bukuBaru()
      ? await db
          .select({ jenis: aktCicilan.jenis, tanggal: aktCicilan.tanggal, nominal: aktCicilan.nominal })
          .from(aktCicilan)
          .where(eq(aktCicilan.invoice_sewa_id, inv.id))
          .orderBy(asc(aktCicilan.id))
      : [];

  const nominal_cicilan = jatuh_tempo_cicilan ? tagihan.nominal_cicilan : null;

  return { ...tagihan, jatuh_tempo_cicilan, nominal_cicilan, cicilan, dibayar, sisa: Math.max(total - dibayar, 0), status };
}

/** Cicilan di luar sewa (listrik, selisih kamar, dll.) yang jatuh temponya tinggal <= `hari` atau sudah lewat. */
export async function getCicilanLain(idPenghuni: string, hari = 7) {
  if (!bukuBaru()) return [];
  return db
    .select({ nomor: aktTagihanSaldo.nomor, jatuh_tempo: aktTagihanSaldo.jatuh_tempo_cicilan, sisa: aktTagihanSaldo.sisa, dibayar: aktTagihanSaldo.dibayar, nominal: aktTagihanSaldo.nominal_cicilan })
    .from(aktTagihanSaldo)
    .where(
      and(
        eq(aktTagihanSaldo.id_penghuni, idPenghuni),
        isNull(aktTagihanSaldo.invoice_sewa_id),
        isNull(aktTagihanSaldo.void_pada),
        gt(aktTagihanSaldo.sisa, 0),
        isNotNull(aktTagihanSaldo.jatuh_tempo_cicilan),
        lte(aktTagihanSaldo.jatuh_tempo_cicilan, tambahHari(hariIniWIB(), hari)),
      ),
    )
    .orderBy(asc(aktTagihanSaldo.jatuh_tempo_cicilan));
}

/**
 * Invoice SELAIN yang terbaru yang belum lunas dan sudah lewat jatuh tempo.
 * getTagihanTerbaru hanya mengambil satu invoice, jadi tunggakan lama akan
 * tak terlihat begitu invoice berikutnya terbit.
 */
export async function getTunggakanLama(idPenghuni: string) {
  const rows = await db
    .select({
      id: invoiceSewa.id,
      no_inv: invoiceSewa.no_inv,
      periode_akhir: invoiceSewa.periode_akhir,
      grand_total: invoiceSewa.grand_total,
      dibayar: dibayarSql,
      total_buku: dariView("total"),
      dibayar_buku: dariView("dibayar"),
      jatuh_tempo_cicilan: jatuhTempoCicilan(),
    })
    .from(invoiceSewa)
    .where(
      and(
        eq(invoiceSewa.id_penghuni, idPenghuni),
        isNull(invoiceSewa.void_pada),
        voidDiBuku(),
        isNull(invoiceSewa.tanggal_pembayaran),
        bukuBaru()
          ? or(lt(invoiceSewa.periode_akhir, hariIniWIB()), sql`${jatuhTempoCicilan()} <= ${hariIniWIB()}`)
          : lt(invoiceSewa.periode_akhir, hariIniWIB()),
        sql`${invoiceSewa.id} <> (SELECT t.id FROM invoice_sewa t WHERE t.id_penghuni = ${idPenghuni}
          AND t.void_pada IS NULL ORDER BY t.periode_akhir DESC LIMIT 1)`,
      ),
    )
    .orderBy(desc(invoiceSewa.periode_akhir));

  return rows
    .map((r) => ({
      id: r.id,
      no_inv: r.no_inv,
      // Untuk invoice yang dicicil, yang jatuh tempo adalah cicilannya.
      periode_akhir: (r.jatuh_tempo_cicilan ?? r.periode_akhir) as string,
      sisa:
        r.total_buku != null && r.dibayar_buku != null
          ? Math.max(r.total_buku - r.dibayar_buku, 0)
          : Math.max((r.grand_total ?? 0) - Math.round(r.dibayar), 0),
    }))
    .filter((r) => r.sisa > 0);
}

/** Semua tagihan penghuni, terbaru dulu; yang di-void tetap tampil (bertanda Dibatalkan). Dipakai halaman Riwayat Pembayaran. */
export function getRiwayatTagihan(idPenghuni: string, limit = 50) {
  return db
    .select({
      id: invoiceSewa.id,
      no_inv: invoiceSewa.no_inv,
      periode_awal: invoiceSewa.periode_awal,
      periode_akhir: invoiceSewa.periode_akhir,
      grand_total: invoiceSewa.grand_total,
      tanggal_pembayaran: invoiceSewa.tanggal_pembayaran,
      void_pada: invoiceSewa.void_pada,
      void_alasan: invoiceSewa.void_alasan,
    })
    .from(invoiceSewa)
    .where(eq(invoiceSewa.id_penghuni, idPenghuni))
    .orderBy(desc(invoiceSewa.periode_akhir), desc(invoiceSewa.id))
    .limit(limit);
}

/** Riwayat bukti bayar. Selalu difilter per penghuni. */
export function getRiwayatBukti(idPenghuni: string, limit = 10) {
  return db
    .select({
      id: trPaymentProof.id,
      file_url: trPaymentProof.file_url,
      created_at: trPaymentProof.created_at,
      verified_at: trPaymentProof.verified_at,
      rejected_at: trPaymentProof.rejected_at,
      rejected_reason: trPaymentProof.rejected_reason,
      catatan: trPaymentProof.catatan,
    })
    .from(trPaymentProof)
    .where(eq(trPaymentProof.id_penghuni, idPenghuni))
    .orderBy(desc(trPaymentProof.created_at))
    .limit(limit);
}
