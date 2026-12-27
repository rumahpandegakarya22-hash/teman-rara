import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, sqliteView, text } from "drizzle-orm/sqlite-core";

const now = sql`(CURRENT_TIMESTAMP)`;

/* ==========================================================================
 * TABEL EXISTING (milik aplikasi Kost Tiga Dara)
 *
 * Definisi di bawah hanya memetakan tabel yang sudah ada di Turso. Strukturnya
 * TIDAK dikelola dari sini: jangan pernah membuat migrasi yang mengubahnya.
 * Sumber kebenaran skema ada di kost-tiga-dara/db/schema/.
 *
 * Hak tulis Teman Rara terbatas pada:
 *   - INSERT ke tenant_complain (pengaduan dari penghuni)
 *   - UPDATE active_tenant.email dan active_tenant.no_hp (edit profil)
 *   - UPDATE pelanggaran_peraturan.keberatan_pada dan keberatan_alasan (banding)
 *   - INSERT ke audit_log (jejak banding)
 * Selain itu baca saja.
 * ========================================================================== */

export const kamar = sqliteTable("kamar", {
  id_kamar: text("id_kamar").primaryKey(),
  no_kamar: integer("no_kamar").notNull(),
  tipe_kamar: text("tipe_kamar"),
  luas_m2: real("luas_m2"),
  lantai: integer("lantai"),
  fasilitas: text("fasilitas"),
  harga_bulan: integer("harga_bulan"),
  harga_3bulan: integer("harga_3bulan"),
  harga_6bulan: integer("harga_6bulan"),
  harga_9bulan: integer("harga_9bulan"),
  harga_tahun: integer("harga_tahun"),
  status: text("status"),
  catatan: text("catatan"),
});

/** Penghuni yang sedang tinggal. Trigger checkout MENGHAPUS barisnya. */
export const activeTenant = sqliteTable("active_tenant", {
  kamar_id: text("kamar_id").primaryKey(),
  email: text("email"),
  nama_lengkap: text("nama_lengkap").notNull(),
  nama_panggilan: text("nama_panggilan"),
  no_kamar: text("no_kamar"),
  pekerjaan: text("pekerjaan"),
  instansi: text("instansi"),
  no_hp: text("no_hp"),
  tanggal_lahir: text("tanggal_lahir"),
  asal_daerah: text("asal_daerah"),
  tanggal_masuk: text("tanggal_masuk"),
  created_at: text("created_at"),
  updated_at: text("updated_at"),
  id_penghuni: text("id_penghuni"),
});

/** Riwayat hunian permanen. Tidak pernah dihapus, jadi acuan FK Teman Rara. */
export const occupancyHistory = sqliteTable("occupancy_history", {
  id_penghuni: text("id_penghuni").primaryKey(),
  nama: text("nama").notNull(),
  no_kamar: text("no_kamar").notNull(),
  tanggal_mulai: text("tanggal_mulai").notNull(),
  tanggal_selesasi: text("tanggal_selesasi"),
  status: text("status"),
});

/** Tagihan sewa. `periode_akhir` dipakai sebagai tanggal jatuh tempo. */
export const invoiceSewa = sqliteTable("invoice_sewa", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  no_inv: text("no_inv").notNull(),
  id_penghuni: text("id_penghuni"),
  nama: text("nama").notNull(),
  email: text("email"),
  tanggal_pembayaran: text("tanggal_pembayaran"),
  periode_awal: text("periode_awal"),
  periode_akhir: text("periode_akhir"),
  no_kamar: text("no_kamar").notNull(),
  jumlah_bulan: integer("jumlah_bulan"),
  harga_sewa: integer("harga_sewa"),
  tambahan_listrik: integer("tambahan_listrik"),
  denda: integer("denda"),
  jumlah_denda: integer("jumlah_denda"),
  total_sewa: integer("total_sewa"),
  total_listrik: integer("total_listrik"),
  total_denda: integer("total_denda"),
  diskon: integer("diskon"),
  pajak: integer("pajak"),
  subtotal: integer("subtotal"),
  grand_total: integer("grand_total"),
  tipe_kamar: text("tipe_kamar"),
  checked: integer("checked").notNull().default(0),
  created_at: text("created_at"),
  /** Diisi dashboard saat invoice di-void. Invoice void tidak boleh ditagih, diingatkan, atau dibayar. */
  void_pada: text("void_pada"),
  void_alasan: text("void_alasan"),
});

/**
 * Milik Ops (buku baru, migrasi 004): total, dibayar, dan sisa per tagihan. Hanya dibaca.
 * Baru ada setelah migrasi 004 dijalankan, jadi jangan dibaca sebelum BUKU_BARU aktif.
 */
export const aktTagihanSaldo = sqliteView("akt_tagihan_saldo", {
  tagihan_id: integer("tagihan_id"),
  nomor: text("nomor"),
  id_penghuni: text("id_penghuni"),
  jenis: text("jenis"),
  invoice_sewa_id: integer("invoice_sewa_id"),
  periode_akhir: text("periode_akhir"),
  void_pada: text("void_pada"),
  total: integer("total"),
  dibayar: integer("dibayar"),
  sisa: integer("sisa"),
  jatuh_tempo_cicilan: text("jatuh_tempo_cicilan"),
  /** Jatah cicilan berikutnya menurut jadwal; NULL bila tagihannya tidak berjadwal. */
  nominal_cicilan: integer("nominal_cicilan"),
}).existing();

/** Pembayaran per tagihan yang masih berlaku (view Ops, migrasi 005). Hanya dibaca saat BUKU_BARU aktif. */
export const aktCicilan = sqliteView("akt_cicilan", {
  id: integer("id"),
  tagihan_id: integer("tagihan_id"),
  id_penghuni: text("id_penghuni"),
  invoice_sewa_id: integer("invoice_sewa_id"),
  jenis: text("jenis"),
  tanggal: text("tanggal"),
  nominal: integer("nominal"),
}).existing();

export const invoiceDp = sqliteTable("invoice_dp", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  no_inv: text("no_inv").notNull(),
  id_penghuni: text("id_penghuni"),
  nama: text("nama").notNull(),
  tanggal_pembayaran: text("tanggal_pembayaran"),
  no_kamar: text("no_kamar").notNull(),
  grand_total: integer("grand_total").notNull(),
  created_at: text("created_at"),
});

/** Catatan pelunasan. Satu invoice bisa dibayar beberapa kali (status Partial). */
export const payment = sqliteTable("payment", {
  id_payment: text("id_payment").primaryKey(),
  id_penghuni: text("id_penghuni").notNull(),
  invoice_dp_id: integer("invoice_dp_id"),
  invoice_sewa_id: integer("invoice_sewa_id"),
  periode_awal: text("periode_awal"),
  periode_akhir: text("periode_akhir"),
  amount: real("amount").notNull(),
  payment_date: text("payment_date"),
  payment_method: text("payment_method", { enum: ["Transfer", "Qris", "Cash"] }),
  status: text("status", {
    enum: ["Pending", "Paid", "Partial", "Overdue", "Cancelled", "Refund"],
  }).notNull(),
  notes: text("notes"),
  created_at: text("created_at"),
});

/** Booking. Trigger existing bereaksi pada status_booking 'Check-in'/'Check-out'. */
export const booking = sqliteTable("booking", {
  no_booking: text("no_booking").primaryKey(),
  id_penghuni: text("id_penghuni"),
  tanggal_booking: text("tanggal_booking"),
  nama_penyewa: text("nama_penyewa"),
  no_hp: text("no_hp"),
  kamar_no: integer("kamar_no"),
  tgl_masuk: text("tgl_masuk"),
  durasi_bulan: integer("durasi_bulan"),
  tgl_keluar_est: text("tgl_keluar_est"),
  harga_disepakati: integer("harga_disepakati"),
  status_booking: text("status_booking"),
  alasan_cancel: text("alasan_cancel"),
  sumber_leads: text("sumber_leads"),
  catatan: text("catatan"),
  // Milik migrasi Ops 010_data_lahir.
  tempat_lahir: text("tempat_lahir"),
  tanggal_lahir: text("tanggal_lahir"),
});

export const KATEGORI_COMPLAIN = [
  "Internet",
  "Listrik",
  "Air",
  "AC",
  "kebersihan",
  "Keamanan",
  "Fasilitas",
  "Pelayanan",
  "Lainnya",
] as const;

/**
 * Pengaduan penghuni. Teman Rara menambah baris dan boleh membatalkan miliknya
 * sendiri; pengelola mengubah status dan menulis tanggapan dari Mini Apps Ops.
 *
 * Kolom response_* ditambahkan migrasi kost-tiga-dara/db/schema/004 — dipetakan
 * di sini karena dibaca halaman detail pengaduan, tapi TIDAK pernah ditulis
 * dari aplikasi ini.
 */
export const tenantComplain = sqliteTable("tenant_complain", {
  id_complain: text("id_complain").primaryKey(),
  id_penghuni: text("id_penghuni").notNull(),
  category: text("category", { enum: KATEGORI_COMPLAIN }).notNull(),
  title: text("title").notNull(),
  description: text("description"),
  status: text("status").notNull(),
  reported_at: text("reported_at"),
  resolved_at: text("resolved_at"),
  response_note: text("response_note"),
  responded_by: text("responded_by"),
  responded_at: text("responded_at"),
  // Migrasi 013.
  kelompok: text("kelompok"),
  subkategori: text("subkategori"),
  kategori_lainnya: text("kategori_lainnya"),
});

/**
 * Saran & Kritik dari penghuni. Bedanya dengan `tenant_complain`: ini masukan,
 * bukan tiket — tidak ada alur status yang perlu dipantau pelapornya.
 *
 * `deskripsi` sengaja tetap ditulis dengan format "[tanggal] [jenis] isi"
 * mengikuti handler Ops yang sudah ada (fitur edit di sana mem-parse balik pola
 * itu). Kolom `reported_at` (migrasi 005) yang dipakai untuk mengurutkan.
 */
export const feedback = sqliteTable("feedback", {
  id_feedback: integer("id_feedback").primaryKey({ autoIncrement: true }),
  id_penghuni: text("id_penghuni").notNull(),
  nama: text("nama").notNull(),
  no_kamar: integer("no_kamar").notNull(),
  category: text("category", { enum: KATEGORI_COMPLAIN }).notNull(),
  deskripsi: text("deskripsi"),
  status: text("status"),
  reported_at: text("reported_at"),
});

/** Catatan pelanggaran penghuni. Waktu berupa string WIB `YYYY-MM-DD HH:MM`. */
export const pelanggaranPeraturan = sqliteTable("pelanggaran_peraturan", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  tanggal: text("tanggal").notNull(),
  id_penghuni: text("id_penghuni").notNull(),
  jenis: text("jenis").notNull(),
  deskripsi: text("deskripsi").notNull(),
  tindakan: text("tindakan"),
  dicatat_oleh: text("dicatat_oleh"),
  created_at: text("created_at").default(now),
  aturan_id: integer("aturan_id"),
  kode: text("kode"),
  poin: integer("poin"),
  poin_eskalasi: integer("poin_eskalasi"),
  jendela_eskalasi_hari: integer("jendela_eskalasi_hari"),
  jumlah_satuan: integer("jumlah_satuan"),
  denda_satuan: integer("denda_satuan"),
  masa_hangus_hari: integer("masa_hangus_hari"),
  hari_bersih: integer("hari_bersih"),
  poin_turun: integer("poin_turun"),
  jam: text("jam"),
  area: text("area"),
  bukti_url: text("bukti_url"),
  saksi: text("saksi"),
  diberitahu_pada: text("diberitahu_pada"),
  keberatan_pada: text("keberatan_pada"),
  keberatan_alasan: text("keberatan_alasan"),
  status: text("status", { enum: ["dicatat", "berlaku", "dibatalkan"] }),
  diputus_oleh: text("diputus_oleh"),
  diputus_pada: text("diputus_pada"),
  void_pada: text("void_pada"),
  void_oleh: text("void_oleh"),
  void_alasan: text("void_alasan"),
  surat_langsung: integer("surat_langsung"),
  berlaku_pada: text("berlaku_pada"),
  tangga_salinan: text("tangga_salinan"),
});

export const sanksiPenghuni = sqliteTable("sanksi_penghuni", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  id_penghuni: text("id_penghuni").notNull(),
  pelanggaran_id: integer("pelanggaran_id").notNull(),
  jenis: text("jenis", { enum: ["tangga", "langsung", "satuan"] }).notNull(),
  ambang: integer("ambang").notNull().default(0),
  nama: text("nama").notNull(),
  denda: integer("denda").notNull().default(0),
  jatuh_tempo: text("jatuh_tempo"),
  status: text("status", { enum: ["belum_dilaksanakan", "selesai", "dibatalkan"] })
    .notNull()
    .default("belum_dilaksanakan"),
  dibayar_pada: text("dibayar_pada"),
  jurnal_id: integer("jurnal_id"),
  dipertahankan: integer("dipertahankan").notNull().default(0),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ts: text("ts").notNull().default(now),
  request_id: text("request_id"),
  username: text("username"),
  role: text("role"),
  module_id: text("module_id"),
  action: text("action", { enum: ["CREATE", "UPDATE"] }),
  target: text("target"),
  row_ref: integer("row_ref"),
  old_data: text("old_data"),
  new_data: text("new_data"),
  duration_sec: real("duration_sec"),
  status: text("status", { enum: ["sukses", "gagal"] }),
  error: text("error"),
});

/* ==========================================================================
 * TABEL TEMAN RARA (prefix tr_) — dikelola lewat db/migrations/003_teman_rara.sql
 * ========================================================================== */

export const trKamarWifi = sqliteTable("tr_kamar_wifi", {
  id_kamar: text("id_kamar")
    .primaryKey()
    .references(() => kamar.id_kamar),
  // Kolom di DB bernama `username` (dari migrasi yang sudah ter-deploy). UI
  // menampilkannya sebagai "Nama jaringan"/SSID; jangan rename kolomnya karena
  // sudah berisi data.
  username: text("username").notNull(),
  password: text("password").notNull(),
  catatan: text("catatan"),
  created_at: text("created_at").notNull().default(now),
  updated_at: text("updated_at").notNull().default(now),
  updated_by: text("updated_by"),
});

export const trAccount = sqliteTable("tr_account", {
  id_penghuni: text("id_penghuni")
    .primaryKey()
    .references(() => occupancyHistory.id_penghuni),
  clerk_user_id: text("clerk_user_id").notNull().unique(),
  claimed_at: text("claimed_at").notNull().default(now),
  revoked_at: text("revoked_at"),
  created_at: text("created_at").notNull().default(now),
  updated_at: text("updated_at").notNull().default(now),
});

export const trPaymentProof = sqliteTable(
  "tr_payment_proof",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    id_penghuni: text("id_penghuni")
      .notNull()
      .references(() => occupancyHistory.id_penghuni),
    invoice_sewa_id: integer("invoice_sewa_id").references(() => invoiceSewa.id),
    invoice_dp_id: integer("invoice_dp_id").references(() => invoiceDp.id),
    file_url: text("file_url").notNull(),
    file_type: text("file_type").notNull(),
    file_size: integer("file_size").notNull(),
    catatan: text("catatan"),
    verified_at: text("verified_at"),
    verified_by: text("verified_by"),
    // Ditambahkan migrasi kost-tiga-dara/db/schema/004. Dibaca di sini supaya
    // penghuni tahu buktinya ditolak dan kenapa — sebelumnya bukti yang salah
    // hanya menggantung tanpa kabar. Tidak pernah ditulis dari aplikasi ini.
    rejected_at: text("rejected_at"),
    rejected_by: text("rejected_by"),
    rejected_reason: text("rejected_reason"),
    created_at: text("created_at").notNull().default(now),
  },
  (t) => [index("idx_tr_proof_penghuni").on(t.id_penghuni, t.created_at)],
);

export const trComplainPhoto = sqliteTable(
  "tr_complain_photo",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    id_complain: text("id_complain")
      .notNull()
      .references(() => tenantComplain.id_complain),
    id_penghuni: text("id_penghuni")
      .notNull()
      .references(() => occupancyHistory.id_penghuni),
    file_url: text("file_url").notNull(),
    file_type: text("file_type").notNull(),
    file_size: integer("file_size").notNull(),
    created_at: text("created_at").notNull().default(now),
  },
  (t) => [index("idx_tr_photo_complain").on(t.id_complain)],
);

export const trComplainSync = sqliteTable("tr_complain_sync", {
  id_complain: text("id_complain")
    .primaryKey()
    .references(() => tenantComplain.id_complain),
  last_status: text("last_status").notNull(),
  last_notified_at: text("last_notified_at"),
  updated_at: text("updated_at").notNull().default(now),
});

export const trInformationBoard = sqliteTable(
  "tr_information_board",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    type: text("type", { enum: ["rule", "announcement"] }).notNull(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    sort_order: integer("sort_order").notNull().default(0),
    published_at: text("published_at").notNull().default(now),
    created_at: text("created_at").notNull().default(now),
    updated_at: text("updated_at").notNull().default(now),
    created_by: text("created_by"),
    updated_by: text("updated_by"),
    deleted_at: text("deleted_at"),
    deleted_by: text("deleted_by"),
  },
  (t) => [index("idx_tr_board_type").on(t.type, t.published_at)],
);

export const trPushSubscription = sqliteTable(
  "tr_push_subscription",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    id_penghuni: text("id_penghuni").references(() => occupancyHistory.id_penghuni),
    created_at: text("created_at").notNull().default(now),
    updated_at: text("updated_at").notNull().default(now),
    deleted_at: text("deleted_at"),
  },
  (t) => [index("idx_tr_push_penghuni").on(t.id_penghuni)],
);

export const trNotificationPreference = sqliteTable("tr_notification_preference", {
  id_penghuni: text("id_penghuni")
    .primaryKey()
    .references(() => occupancyHistory.id_penghuni),
  push_enabled: integer("push_enabled", { mode: "boolean" }).notNull().default(true),
  email_enabled: integer("email_enabled", { mode: "boolean" }).notNull().default(true),
  in_app_enabled: integer("in_app_enabled", { mode: "boolean" }).notNull().default(true),
  created_at: text("created_at").notNull().default(now),
  updated_at: text("updated_at").notNull().default(now),
});

/** Pendaftaran penghuni baru dari form publik. Menempel ke booking. */
export const trPendaftaran = sqliteTable(
  "tr_pendaftaran",
  {
    no_booking: text("no_booking")
      .primaryKey()
      .references(() => booking.no_booking),
    email: text("email").notNull(),
    nama_lengkap: text("nama_lengkap").notNull(),
    nama_panggilan: text("nama_panggilan"),
    asal_daerah: text("asal_daerah"),
    no_hp: text("no_hp").notNull(),
    no_kamar: text("no_kamar").notNull(),
    rencana_masuk: text("rencana_masuk").notNull(),
    pekerjaan: text("pekerjaan", { enum: ["Karyawati", "Mahasiswi"] }).notNull(),
    program_studi: text("program_studi"),
    institusi: text("institusi").notNull(),
    darurat1_nama: text("darurat1_nama").notNull(),
    darurat1_nomor: text("darurat1_nomor").notNull(),
    darurat1_relasi: text("darurat1_relasi").notNull(),
    darurat2_nama: text("darurat2_nama"),
    darurat2_nomor: text("darurat2_nomor"),
    darurat2_relasi: text("darurat2_relasi"),
    jumlah_gadget: integer("jumlah_gadget").notNull(),
    barang_elektronik: text("barang_elektronik"),
    nopol: text("nopol"),
    nama_kendaraan: text("nama_kendaraan"),
    url_identitas: text("url_identitas").notNull(),
    url_bukti_dp: text("url_bukti_dp").notNull(),
    created_at: text("created_at").notNull().default(now),
    updated_at: text("updated_at").notNull().default(now),
  },
  (t) => [index("idx_tr_pendaftaran_kamar").on(t.no_kamar, t.created_at)],
);

/**
 * Pengajuan checkout mandiri dari penghuni. Baris = PERMINTAAN, bukan eksekusi:
 * pengelola yang menjalankan checkout sebenarnya lewat Mini App Ops saat "acc".
 */
export const trCheckoutRequest = sqliteTable(
  "tr_checkout_request",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    id_penghuni: text("id_penghuni")
      .notNull()
      .references(() => occupancyHistory.id_penghuni),
    no_kamar: text("no_kamar").notNull(),
    tanggal_checkout: text("tanggal_checkout").notNull(),
    alasan: text("alasan").notNull(),
    catatan: text("catatan"),
    status: text("status", {
      enum: ["Menunggu", "Disetujui", "Ditolak", "Dibatalkan", "Selesai"],
    })
      .notNull()
      .default("Menunggu"),
    response_note: text("response_note"),
    processed_by: text("processed_by"),
    processed_at: text("processed_at"),
    created_at: text("created_at").notNull().default(now),
    updated_at: text("updated_at").notNull().default(now),
  },
  (t) => [index("idx_tr_checkout_req_penghuni").on(t.id_penghuni, t.created_at)],
);

/**
 * Guard idempotensi pengingat jatuh tempo. Satu baris = satu reminder yang
 * sudah terkirim untuk kombinasi (invoice, offset_hari) tertentu. Cron boleh
 * jalan sesering apa pun (misal tiap 15 menit) — insert kedua untuk pasangan
 * yang sama akan ditolak oleh primary key, jadi push tidak dobel.
 */
export const trInvoiceReminderSync = sqliteTable(
  "tr_invoice_reminder_sync",
  {
    invoiceSewaId: integer("invoice_sewa_id")
      .notNull()
      .references(() => invoiceSewa.id),
    // Selisih (periode_akhir - hari ini) dalam hari saat reminder dikirim:
    // 7/3/1 = H-7/H-3/H-1, 0 = hari-H, -3/-7 = H+3/H+7 (telat).
    offsetHari: integer("offset_hari").notNull(),
    sentAt: text("sent_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.invoiceSewaId, t.offsetHari] })],
);

/** Sama seperti di atas, untuk jatuh tempo cicilan. Lihat db/migrations/014. */
export const trCicilanReminderSync = sqliteTable(
  "tr_cicilan_reminder_sync",
  {
    tagihanId: integer("tagihan_id").notNull(),
    jatuhTempo: text("jatuh_tempo").notNull(),
    offsetHari: integer("offset_hari").notNull(),
    sentAt: text("sent_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.tagihanId, t.jatuhTempo, t.offsetHari] })],
);

export type KategoriComplain = (typeof KATEGORI_COMPLAIN)[number];
export type InvoiceSewaRow = typeof invoiceSewa.$inferSelect;
export type TenantComplainRow = typeof tenantComplain.$inferSelect;

/** Guard push pelanggaran. Lihat db/migrations/015. */
export const trPelanggaranSync = sqliteTable(
  "tr_pelanggaran_sync",
  {
    pelanggaranId: integer("pelanggaran_id").notNull(),
    peristiwa: text("peristiwa", { enum: ["baru", "putusan"] }).notNull(),
    createdAt: text("created_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.pelanggaranId, t.peristiwa] })],
);

/** Rate limit fixed-window berbasis DB. Dikelola db/migrations/008_rate_limit.sql. */
export const trRateLimit = sqliteTable(
  "tr_rate_limit",
  {
    kunci: text("kunci").notNull(),
    jendela: integer("jendela").notNull(),
    jumlah: integer("jumlah").notNull(),
  },
  (t) => [primaryKey({ columns: [t.kunci, t.jendela] })],
);

/** Config global milik Ops (key/value). Teman Rara hanya membaca, mis. `kontrak_enabled`. */
export const appConfig = sqliteTable("app_config", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
  updated_by: text("updated_by"),
  updated_at: text("updated_at"),
});

export const trKontrakPersetujuan = sqliteTable("tr_kontrak_persetujuan", {
  no_booking: text("no_booking")
    .primaryKey()
    .references(() => booking.no_booking),
  versi: text("versi").notNull(),
  disetujui_at: text("disetujui_at").notNull().default(now),
  ip: text("ip"),
});

/** ANONIM: sengaja tanpa kolom yang bisa dilacak ke penghuni (lihat migrasi 012). */
export const trExitSurvey = sqliteTable(
  "tr_exit_survey",
  {
    id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
    periode: text("periode").notNull(),
    rating_kebersihan_umum: integer("rating_kebersihan_umum").notNull(),
    rating_furniture: integer("rating_furniture").notNull(),
    rating_air: integer("rating_air").notNull(),
    rating_wifi: integer("rating_wifi").notNull(),
    rating_keamanan: integer("rating_keamanan").notNull(),
    rating_bangunan: integer("rating_bangunan").notNull(),
    masukan_fasilitas: text("masukan_fasilitas").notNull(),
    rating_keramahan: integer("rating_keramahan").notNull(),
    rating_respon: integer("rating_respon").notNull(),
    rating_aturan_jelas: integer("rating_aturan_jelas").notNull(),
    rating_aturan_relevan: integer("rating_aturan_relevan").notNull(),
    rating_pembayaran: integer("rating_pembayaran").notNull(),
    masukan_pengelola: text("masukan_pengelola").notNull(),
    puas: integer("puas", { mode: "boolean" }).notNull(),
    rekomendasi: integer("rekomendasi", { mode: "boolean" }).notNull(),
    disukai: text("disukai").notNull(),
    tidak_disukai: text("tidak_disukai").notNull(),
  },
);

export const trFeedbackRutin = sqliteTable(
  "tr_feedback_rutin",
  {
    id_penghuni: text("id_penghuni")
      .notNull()
      .references(() => occupancyHistory.id_penghuni),
    periode: text("periode").notNull(),
    rating: integer("rating").notNull(),
    komentar: text("komentar"),
    created_at: text("created_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.id_penghuni, t.periode] })],
);

/** ANONIM: pemilik hanya dikenali lewat kode_samaran (HMAC per baris), lihat migrasi 013. */
export const trMasukanAnonim = sqliteTable("tr_masukan_anonim", {
  id: text("id").primaryKey(),
  kode_samaran: text("kode_samaran").notNull(),
  jenis: text("jenis", { enum: ["Komplain", "Saran", "Kritik"] }).notNull(),
  category: text("category", { enum: KATEGORI_COMPLAIN }).notNull(),
  kelompok: text("kelompok"),
  subkategori: text("subkategori").notNull(),
  kategori_lainnya: text("kategori_lainnya"),
  judul: text("judul").notNull(),
  isi: text("isi").notNull(),
  periode: text("periode").notNull(),
  status: text("status").notNull().default("Menunggu"),
  response_note: text("response_note"),
  responded_by: text("responded_by"),
  responded_at: text("responded_at"),
});

export const trFeedbackPartisipasi = sqliteTable(
  "tr_feedback_partisipasi",
  {
    id_penghuni: text("id_penghuni")
      .notNull()
      .references(() => occupancyHistory.id_penghuni),
    periode: text("periode").notNull(),
  },
  (t) => [primaryKey({ columns: [t.id_penghuni, t.periode] })],
);

/** ANONIM: sengaja tanpa penghubung ke trFeedbackPartisipasi. */
export const trFeedbackAnonim = sqliteTable("tr_feedback_anonim", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  periode: text("periode").notNull(),
  rating: integer("rating").notNull(),
  komentar: text("komentar"),
});
