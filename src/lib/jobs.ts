import "server-only";
import { and, eq, gt, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aktTagihanSaldo,
  invoiceSewa,
  pelanggaranPeraturan,
  tenantComplain,
  trCicilanReminderSync,
  trComplainSync,
  trInvoiceReminderSync,
  trPelanggaranSync,
} from "@/db/schema";
import { bukuBaru } from "@/lib/buku-baru";
import { formatTanggal } from "@/lib/format";
import { normalisasiStatus } from "@/lib/kategori";
import { bacaParameter, tambahJam, tampilSemua, waktuWIB } from "@/lib/poin/penghuni";
import { kirimKePenghuniBanyak, type IsiNotifikasi } from "@/lib/push";
import { hariIniWIB, selisihHari, tambahHari } from "@/lib/waktu";
import { bersihkanRateLimit } from "@/lib/rate-limit";

// Titik pengingat relatif ke periode_akhir: 7/3/1 hari sebelum jatuh tempo,
// 0 = hari-H, -3/-7 = 3/7 hari setelah (telat). Cron boleh jalan sesering apa
// pun (tiap 15 menit) — guard di tr_invoice_reminder_sync yang mencegah kirim
// dobel di hari yang sama.
const OFFSET_PENGINGAT = [7, 3, 1, 0, -3, -7] as const;

// Batas per putaran cron: menjaga CPU dan jumlah kueri satu proses di Workers Free.
// Yang belum tercatat pada tabel penjaga diambil putaran 15 menit berikutnya.
const MAKS_PER_PUTARAN = 10;

type PesanPenghuni = { id_penghuni: string; isi: IsiNotifikasi };

const labelJarak = (offset: number) => (offset > 0 ? `H-${offset}` : offset === 0 ? "hari ini" : `telat ${-offset} hari`);
const adaTitik = (offset: number) => OFFSET_PENGINGAT.includes(offset as (typeof OFFSET_PENGINGAT)[number]);

/** Tagihan yang dicicil (sewa maupun lainnya) punya jatuh temponya sendiri; hanya ada di buku baru. */
function cicilanBerjalan() {
  if (!bukuBaru()) return Promise.resolve([]);
  return db
    .select()
    .from(aktTagihanSaldo)
    .where(and(isNull(aktTagihanSaldo.void_pada), gt(aktTagihanSaldo.sisa, 0), isNotNull(aktTagihanSaldo.jatuh_tempo_cicilan)));
}

/**
 * Pengingat berakhirnya sewa di titik H-7/H-3/H-1/H/H+3/H+7.
 * Tanggalnya adalah `periode_akhir` invoice LUNAS yang paling akhir per penghuni
 * (lunas = `tanggal_pembayaran` terisi; buku baru ikut mengisinya saat tagihan lunas).
 * Tagihan berikutnya yang belum dibayar bukan jatuh tempo, jadi tidak dipakai.
 * Cicilan diingatkan di titik yang sama terhadap jatuh tempo cicilannya.
 */
export async function jalankanPengingatJatuhTempo() {
  const hariIni = hariIniWIB();
  const batasAwal = tambahHari(hariIni, -7);
  const batasAkhir = tambahHari(hariIni, 7);

  const kandidat = await db
    .select({
      id: invoiceSewa.id,
      id_penghuni: invoiceSewa.id_penghuni,
      periode_akhir: invoiceSewa.periode_akhir,
    })
    .from(invoiceSewa)
    .where(
      and(
        isNull(invoiceSewa.void_pada),
        isNotNull(invoiceSewa.tanggal_pembayaran),
        gte(invoiceSewa.periode_akhir, batasAwal),
        lte(invoiceSewa.periode_akhir, batasAkhir),
        sql`${invoiceSewa.periode_akhir} = (SELECT MAX(t.periode_akhir) FROM invoice_sewa t
          WHERE t.id_penghuni = ${invoiceSewa.id_penghuni} AND t.void_pada IS NULL AND t.tanggal_pembayaran IS NOT NULL)`,
      ),
    )
    .orderBy(invoiceSewa.id);

  // Dua invoice lunas bisa berakhir di tanggal yang sama; satu penghuni cukup satu pengingat.
  const perPenghuni = new Map<string, (typeof kandidat)[number]>();
  for (const k of kandidat) if (k.id_penghuni) perPenghuni.set(k.id_penghuni, k);

  const pesan: PesanPenghuni[] = [];
  let dicek = 0;
  const cicilan = await cicilanBerjalan();

  // Yang sudah tercatat dibaca sekali di sini, bukan dicoba disisipkan satu per satu tiap putaran:
  // kueri satu proses tetap terbatas (Workers Free: 50 permintaan keluar per proses).
  const idSewa = [...perPenghuni.values()].map((t) => t.id);
  const sudahSewa = new Set(
    idSewa.length === 0
      ? []
      : (
          await db
            .select({ id: trInvoiceReminderSync.invoiceSewaId, offset: trInvoiceReminderSync.offsetHari })
            .from(trInvoiceReminderSync)
            .where(inArray(trInvoiceReminderSync.invoiceSewaId, idSewa))
        ).map((r) => `${r.id}:${r.offset}`),
  );
  const idCicilan = cicilan.map((c) => c.tagihan_id).filter((id): id is number => id != null);
  const sudahCicilan = new Set(
    idCicilan.length === 0
      ? []
      : (
          await db
            .select({ id: trCicilanReminderSync.tagihanId, tempo: trCicilanReminderSync.jatuhTempo, offset: trCicilanReminderSync.offsetHari })
            .from(trCicilanReminderSync)
            .where(inArray(trCicilanReminderSync.tagihanId, idCicilan))
        ).map((r) => `${r.id}|${r.tempo}|${r.offset}`),
  );

  for (const t of perPenghuni.values()) {
    if (!t.id_penghuni || !t.periode_akhir) continue;

    // Periode berikutnya sedang dicicil: diingatkan lewat jadwal cicilannya, bukan sebagai sewa yang habis.
    if (cicilan.some((c) => c.jenis === "sewa" && c.id_penghuni === t.id_penghuni && c.periode_akhir! > t.periode_akhir!)) continue;

    const offset = selisihHari(hariIni, t.periode_akhir);
    if (!adaTitik(offset)) continue;
    dicek++;
    if (sudahSewa.has(`${t.id}:${offset}`)) continue;
    if (pesan.length >= MAKS_PER_PUTARAN) break;

    // Insert cuma sukses kalau (invoice, offset) ini belum pernah dicatat —
    // itulah guard-nya. Kalau sudah ada, skip (sudah dikirim sebelumnya).
    const berhasilDicatat = await db
      .insert(trInvoiceReminderSync)
      .values({ invoiceSewaId: t.id, offsetHari: offset })
      .onConflictDoNothing()
      .returning({ id: trInvoiceReminderSync.invoiceSewaId });

    if (berhasilDicatat.length === 0) continue;

    const label = labelJarak(offset);
    pesan.push({
      id_penghuni: t.id_penghuni,
      isi: {
        title: "Pengingat pembayaran sewa",
        body: `Masa sewa kamu berakhir ${formatTanggal(t.periode_akhir)} (${label}). Hubungi pengelola untuk perpanjangan.`,
        url: "/kamar",
      },
    });
  }

  for (const c of cicilan) {
    if (!c.tagihan_id || !c.id_penghuni || !c.jatuh_tempo_cicilan) continue;
    const offset = selisihHari(hariIni, c.jatuh_tempo_cicilan);
    if (!adaTitik(offset)) continue;
    dicek++;
    if (sudahCicilan.has(`${c.tagihan_id}|${c.jatuh_tempo_cicilan}|${offset}`)) continue;
    if (pesan.length >= MAKS_PER_PUTARAN) break;

    const baru = await db
      .insert(trCicilanReminderSync)
      .values({ tagihanId: c.tagihan_id, jatuhTempo: c.jatuh_tempo_cicilan, offsetHari: offset })
      .onConflictDoNothing()
      .returning({ id: trCicilanReminderSync.tagihanId });
    if (baru.length === 0) continue;

    pesan.push({
      id_penghuni: c.id_penghuni,
      isi: {
        title: "Pengingat cicilan",
        body: `Cicilan ${c.jenis === "sewa" ? "sewa" : "tagihan"} kamu jatuh tempo ${formatTanggal(c.jatuh_tempo_cicilan)} (${labelJarak(offset)}). Buka aplikasi untuk melihat sisanya.`,
        url: "/kamar",
      },
    });
  }

  // Satu kali kirim untuk semua pengingat putaran ini (terbagi per kelompok di lib/push).
  const { terkirim } = pesan.length > 0 ? await kirimKePenghuniBanyak(pesan) : { terkirim: 0 };

  // Kebersihan tabel rate limit ikut di job rutin ini; kegagalannya tidak penting.
  await bersihkanRateLimit().catch(() => {});

  return { tagihan_diperiksa: dicek, notifikasi_terkirim: terkirim };
}

/**
 * Deteksi perubahan status pengaduan yang dilakukan pengelola di dashboard
 * existing. `tenant_complain` tidak punya kolom updated_at dan strukturnya tidak
 * boleh diubah, jadi perubahan dikenali dengan membandingkan status sekarang
 * terhadap catatan terakhir di `tr_complain_sync`.
 *
 * Catatan: status yang DITAMPILKAN ke penghuni selalu dibaca langsung dari
 * tenant_complain, jadi tetap akurat walau job ini baru jalan sekali sehari.
 * Job ini hanya menentukan kapan push dikirim.
 */
export async function sinkronStatusPengaduan() {
  const semuaBerubah = await db
    .select({
      id_complain: tenantComplain.id_complain,
      id_penghuni: tenantComplain.id_penghuni,
      title: tenantComplain.title,
      status: tenantComplain.status,
      last_status: trComplainSync.last_status,
    })
    .from(tenantComplain)
    .leftJoin(trComplainSync, eq(trComplainSync.id_complain, tenantComplain.id_complain))
    .where(or(isNull(trComplainSync.id_complain), ne(trComplainSync.last_status, tenantComplain.status)));

  // Sisanya belum tercatat di tr_complain_sync, jadi diambil putaran berikutnya.
  const berubah = semuaBerubah.slice(0, MAKS_PER_PUTARAN);

  const pesan: PesanPenghuni[] = [];
  for (const row of berubah) {
    const statusBaku = normalisasiStatus(row.status);
    if (row.last_status !== null && normalisasiStatus(row.last_status) !== statusBaku) {
      pesan.push({
        id_penghuni: row.id_penghuni,
        isi: { title: `Pengaduan ${statusBaku}`, body: row.title, url: `/pengaduan/${row.id_complain}` },
      });
    }
  }
  // Kirim dulu, baru catat (urutan lama dipertahankan).
  const { terkirim: notifikasi } = pesan.length > 0 ? await kirimKePenghuniBanyak(pesan) : { terkirim: 0 };

  let baru = 0;
  const sekarang = new Date().toISOString();

  for (const row of berubah) {
    const pertamaKali = row.last_status === null;
    if (pertamaKali) baru++;

    await db
      .insert(trComplainSync)
      .values({
        id_complain: row.id_complain,
        last_status: row.status,
        last_notified_at: pertamaKali ? null : sekarang,
      })
      .onConflictDoUpdate({
        target: trComplainSync.id_complain,
        set: { last_status: row.status, last_notified_at: sekarang, updated_at: sekarang },
      });
  }

  return { diperiksa: berubah.length, pertama_kali_dicatat: baru, notifikasi_terkirim: notifikasi };
}

/**
 * Push pelanggaran baru (selama masih bisa dibanding) dan hasil banding (7 hari
 * terakhir). Teks notifikasi hanya kode dan nama aturan: saksi dan pelapor tidak ikut.
 */
export async function sinkronPelanggaran(sekarang: Date = new Date()) {
  const { berlakuSejak, jamKeberatan } = await bacaParameter();
  if (!berlakuSejak) return { diperiksa: 0, notifikasi_terkirim: 0 };

  const kini = waktuWIB(sekarang);
  const p = pelanggaranPeraturan;
  const g = trPelanggaranSync;
  // Satu catatan hanya bisa cocok dengan satu peristiwa: ada atau tidaknya banding.
  const peristiwa = sql<"baru" | "putusan">`CASE WHEN ${p.keberatan_pada} IS NULL THEN 'baru' ELSE 'putusan' END`;

  const kandidat = await db
    .select({
      id: p.id,
      id_penghuni: p.id_penghuni,
      kode: p.kode,
      nama: p.jenis,
      status: p.status,
      diberitahuPada: p.diberitahu_pada,
      peristiwa,
    })
    .from(p)
    .leftJoin(g, and(eq(g.pelanggaranId, p.id), eq(g.peristiwa, peristiwa)))
    .where(
      and(
        tampilSemua(berlakuSejak),
        isNull(p.void_pada),
        isNull(g.pelanggaranId),
        or(
          and(isNull(p.keberatan_pada), eq(p.status, "dicatat"), gt(p.diberitahu_pada, tambahJam(kini, -jamKeberatan))),
          and(
            isNotNull(p.keberatan_pada),
            inArray(p.status, ["berlaku", "dibatalkan"]),
            gte(p.diputus_pada, tambahJam(kini, -168)),
          ),
        ),
      ),
    )
    .orderBy(p.id)
    .limit(MAKS_PER_PUTARAN);

  if (kandidat.length === 0) return { diperiksa: 0, notifikasi_terkirim: 0 };

  // Sisip penjaga dulu: yang dikirim hanya baris yang benar-benar baru tercatat.
  const dicatat = await db
    .insert(g)
    .values(kandidat.map((k) => ({ pelanggaranId: k.id, peristiwa: k.peristiwa })))
    .onConflictDoNothing()
    .returning({ id: g.pelanggaranId });
  const milikKita = new Set(dicatat.map((d) => d.id));

  const pesan: PesanPenghuni[] = kandidat
    .filter((k) => milikKita.has(k.id))
    .map((k) => {
      const aturan = `${k.kode ?? ""} ${k.nama}`.trim();
      let title = "Pelanggaran tercatat";
      let body: string;
      if (k.peristiwa === "baru") {
        const batas = tambahJam(k.diberitahuPada!, jamKeberatan);
        body = `${aturan}. Banding bisa diajukan sampai ${formatTanggal(batas.slice(0, 10))} ${batas.slice(11)} WIB.`;
      } else if (k.status === "dibatalkan") {
        title = "Banding diterima";
        body = `${aturan} dibatalkan.`;
      } else {
        title = "Banding ditolak";
        body = `${aturan} tetap berlaku.`;
      }
      return { id_penghuni: k.id_penghuni, isi: { title, body, url: "/kamar/poin" } };
    });

  const { terkirim } = pesan.length > 0 ? await kirimKePenghuniBanyak(pesan) : { terkirim: 0 };
  return { diperiksa: kandidat.length, notifikasi_terkirim: terkirim };
}
