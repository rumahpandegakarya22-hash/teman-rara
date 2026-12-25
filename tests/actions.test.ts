import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { buatDbUji } from "./helpers/db-uji";
import {
  activeTenant,
  appConfig,
  booking,
  invoiceSewa,
  kamar,
  occupancyHistory,
  tenantComplain,
  trComplainPhoto,
  trCheckoutRequest,
  trComplainSync,
  trExitSurvey,
  trFeedbackAnonim,
  trFeedbackPartisipasi,
  trFeedbackRutin,
  trKontrakPersetujuan,
  trPaymentProof,
  trPendaftaran,
  trMasukanAnonim,
  feedback,
} from "@/db/schema";
import { trRateLimit } from "@/db/schema";
import { LABEL_KATEGORI } from "@/lib/kategori";
import { hariIniWIB } from "@/lib/waktu";

let uji: Awaited<ReturnType<typeof buatDbUji>>;
vi.mock("@/db", async () => {
  uji = await buatDbUji();
  return { db: uji.db };
});

let ip = "1.1.1.1";
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "cf-connecting-ip": ip }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
const telegram = vi.fn<(teks: string) => Promise<{ ok: boolean }>>(async () => ({ ok: true }));
vi.mock("@/lib/telegram", async (asli) => ({
  ...(await asli<typeof import("@/lib/telegram")>()),
  kirimTelegram: telegram,
}));
const getPenghuniAktif = vi.fn();
vi.mock("@/lib/tenant", () => ({ getPenghuniAktif }));
const simpanGambar = vi.hoisted(() =>
  vi.fn(async () => `/api/berkas/FAKEFILE${Math.random().toString(36).slice(2, 12)}`),
);
vi.mock("@/lib/storage", async (asli) => ({
  ...(await asli<typeof import("@/lib/storage")>()),
  simpanGambar,
}));

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const foto = (nama = "a.png") => new File([PNG], nama, { type: "image/png" });

async function penghuni(id: string, noKamar: number) {
  await uji.db.insert(kamar).values({ id_kamar: `K${noKamar}`, no_kamar: noKamar, tipe_kamar: "Standard" });
  await uji.db
    .insert(occupancyHistory)
    .values({ id_penghuni: id, nama: id, no_kamar: String(noKamar), tanggal_mulai: "2026-01-01" });
  await uji.db
    .insert(activeTenant)
    .values({ kamar_id: `K${noKamar}`, id_penghuni: id, nama_lengkap: id, no_kamar: String(noKamar) });
  getPenghuniAktif.mockResolvedValue({ id_penghuni: id, nama: id, no_kamar: noKamar });
}

// Insert digagalkan di database supaya error-nya asli DrizzleQueryError (message memuat parameter query).
async function saatInsertGagal<T>(tabel: string, fn: () => Promise<T>) {
  await uji.db.run(
    sql.raw(`CREATE TRIGGER uji_gagal BEFORE INSERT ON ${tabel} BEGIN SELECT RAISE(ABORT, 'uji gagal'); END`),
  );
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const hasil = await fn();
    return { hasil, tercatat: log.mock.calls.flat().map(String).join(" ") };
  } finally {
    log.mockRestore();
    await uji.db.run(sql.raw("DROP TRIGGER uji_gagal"));
  }
}

// redirect() Next melempar error khusus; di test dijadikan nilai kembalian.
async function jalankan(fn: () => Promise<unknown>) {
  try {
    return await fn();
  } catch (e) {
    const m = (e as Error).message;
    if (m.startsWith("REDIRECT:")) return { redirect: m.slice(9) };
    throw e;
  }
}

beforeAll(async () => {
  await import("@/db");
});
beforeEach(() => {
  getPenghuniAktif.mockReset();
  telegram.mockClear();
  simpanGambar.mockClear();
  vi.stubEnv("ANONIM_SECRET", "x".repeat(32));
});

describe("unggahBukti", () => {
  it("menyimpan bukti untuk invoice sendiri, menolak invoice orang lain, membatasi 10 per jam", async () => {
    const { unggahBukti } = await import("@/app/kamar/actions");
    await penghuni("U1", 11);
    await uji.db
      .insert(occupancyHistory)
      .values({ id_penghuni: "LAIN", nama: "LAIN", no_kamar: "99", tanggal_mulai: "2026-01-01" });
    const [milik] = await uji.db
      .insert(invoiceSewa)
      .values({ no_inv: "M", id_penghuni: "U1", nama: "U1", no_kamar: "11", grand_total: 1 })
      .returning({ id: invoiceSewa.id });
    const [lain] = await uji.db
      .insert(invoiceSewa)
      .values({ no_inv: "L", id_penghuni: "LAIN", nama: "LAIN", no_kamar: "99", grand_total: 1 })
      .returning({ id: invoiceSewa.id });

    const form = (id: number) => {
      const f = new FormData();
      f.set("invoice_sewa_id", String(id));
      f.set("bukti", foto());
      return f;
    };

    // Percobaan ke-1 (invoice orang lain) ikut dihitung kuota.
    expect((await unggahBukti({}, form(lain.id))).error).toBe("Tagihan tidak ditemukan.");
    expect((await unggahBukti({}, form(milik.id))).sukses).toBeTruthy();
    expect(await uji.db.select().from(trPaymentProof).where(eq(trPaymentProof.id_penghuni, "U1"))).toHaveLength(1);
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("Bukti bayar baru");
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("U1 (Kamar 11)");

    for (let i = 0; i < 8; i++) await unggahBukti({}, form(milik.id)); // kuota habis di percobaan ke-10
    const kelebihan = await unggahBukti({}, form(milik.id));
    expect(kelebihan.error).toMatch(/Terlalu banyak unggahan/);
  });

  it("menolak berkas yang isinya bukan gambar", async () => {
    const { unggahBukti } = await import("@/app/kamar/actions");
    await penghuni("U2", 12);
    const [inv] = await uji.db
      .insert(invoiceSewa)
      .values({ no_inv: "X", id_penghuni: "U2", nama: "U2", no_kamar: "12", grand_total: 1 })
      .returning({ id: invoiceSewa.id });
    const f = new FormData();
    f.set("invoice_sewa_id", String(inv.id));
    f.set("bukti", new File(["teks biasa"], "a.png", { type: "image/png" }));
    expect((await unggahBukti({}, f)).error).toMatch(/tidak sesuai/);
  });
});

describe("kirimPengaduan", () => {
  const isiForm = (judul: string, isian: Record<string, string> = {}) => {
    const f = new FormData();
    const v: Record<string, string> = {
      jenis: "Komplain",
      kelompok: "Fasilitas Kamar",
      subkategori: "Internet",
      title: judul,
      description: "Deskripsi kendala yang cukup panjang",
      ...isian,
    };
    for (const [k, val] of Object.entries(v)) f.set(k, val);
    return f;
  };
  const umumAir = { kelompok: "Fasilitas Umum", subkategori: "Air" };

  const kirim = async (f: FormData) => {
    const { kirimPengaduan } = await import("@/app/pengaduan/actions");
    return (await jalankan(() => kirimPengaduan({}, f))) as { redirect?: string; error?: string };
  };

  const semua = async () => ({
    komplain: await uji.db.select().from(tenantComplain),
    anonim: await uji.db.select().from(trMasukanAnonim),
    feedback: await uji.db.select().from(feedback),
  });

  const anonimBerjudul = (judul: string) =>
    uji.db.select().from(trMasukanAnonim).where(eq(trMasukanAnonim.judul, judul));

  const teksTelegram = () => telegram.mock.calls.map((c) => c[0]).join("\n");

  const rahasia = () =>
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "ZZRAHASIA-ID", nama: "ZZRAHASIA Nama", no_kamar: 27 });

  const tanpaIdentitas = (teks: string) => {
    expect(teks).not.toContain("ZZRAHASIA");
    expect(teks).not.toContain("Kamar 27");
  };

  it("komplain Fasilitas Kamar: beridentitas, membuat pengaduan + sync + foto lalu redirect ke detail", async () => {
    await penghuni("G1", 21);
    const f = isiForm("Lemari rusak", { subkategori: "Furniture Kamar" });
    f.append("foto", foto());
    const hasil = await kirim(f);
    expect(hasil.redirect).toMatch(/^\/pengaduan\/CMP-\d{8}-[0-9a-f]{8}$/);
    const id = hasil.redirect!.split("/").pop()!;
    const [baris] = await uji.db.select().from(tenantComplain).where(eq(tenantComplain.id_complain, id));
    expect(baris).toMatchObject({
      id_penghuni: "G1",
      category: "Fasilitas",
      kelompok: "Fasilitas Kamar",
      subkategori: "Furniture Kamar",
      kategori_lainnya: null,
    });
    expect(await uji.db.select().from(trComplainSync).where(eq(trComplainSync.id_complain, id))).toHaveLength(1);
    expect(await uji.db.select().from(trComplainPhoto).where(eq(trComplainPhoto.id_complain, id))).toHaveLength(1);
    expect(simpanGambar).toHaveBeenCalledTimes(1);
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("Pengaduan baru");
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("G1 (Kamar 21)");
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("[Fasilitas Kamar · Furniture Kamar]");
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("Lemari rusak");
  });

  it("komplain Fasilitas Umum: anonim, foto tidak diunggah, Telegram tanpa identitas", async () => {
    rahasia();
    const sebelum = await semua();
    const f = isiForm("Air keran lantai dua mati", umumAir);
    f.append("foto", foto());
    expect(await kirim(f)).toEqual({ redirect: "/pengaduan?terkirim=1" });
    expect(simpanGambar).not.toHaveBeenCalled();
    const sesudah = await semua();
    expect(sesudah.komplain).toHaveLength(sebelum.komplain.length);
    expect(sesudah.feedback).toHaveLength(sebelum.feedback.length);
    expect(sesudah.anonim).toHaveLength(sebelum.anonim.length + 1);
    const [baris] = await anonimBerjudul("Air keran lantai dua mati");
    expect(baris).toMatchObject({
      jenis: "Komplain",
      category: "Air",
      kelompok: "Fasilitas Umum",
      subkategori: "Air",
      kategori_lainnya: null,
      isi: "Deskripsi kendala yang cukup panjang",
      periode: expect.stringMatching(/^\d{4}-\d{2}$/),
      status: "Menunggu",
      kode_samaran: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(baris.id).toMatch(/^ANM-[0-9a-f-]{36}$/);
    expect(Object.values(baris)).not.toContain(27);
    tanpaIdentitas(JSON.stringify(baris));
    tanpaIdentitas(teksTelegram());
    expect(teksTelegram()).toContain("Komplain anonim baru [Fasilitas Umum · Air]");
    expect(teksTelegram()).toContain("Air keran lantai dua mati");
  });

  // Saran juga membawa kelompok dari klien; harus diabaikan.
  it.each(["Saran", "Kritik"])("%s masuk tabel anonim tanpa kelompok dan tanpa Telegram", async (jenis) => {
    rahasia();
    const sebelum = await semua();
    expect(await kirim(isiForm(`Masukan ${jenis}`, { jenis, subkategori: "Kebersihan" }))).toEqual({
      redirect: "/pengaduan?terkirim=1",
    });
    const sesudah = await semua();
    expect(sesudah.komplain).toHaveLength(sebelum.komplain.length);
    expect(sesudah.feedback).toHaveLength(sebelum.feedback.length);
    const [baris] = await anonimBerjudul(`Masukan ${jenis}`);
    expect(baris).toMatchObject({ jenis, category: "kebersihan", kelompok: null, subkategori: "Kebersihan" });
    tanpaIdentitas(JSON.stringify(baris));
    expect(telegram).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, string>]>([
    ["pasangan tidak sah", { subkategori: "Air" }],
    ["pasangan tidak sah di Fasilitas Umum", { kelompok: "Fasilitas Umum", subkategori: "AC" }],
    ["Komplain tanpa kelompok", { kelompok: "" }],
    ["subkategori Saran di luar daftar", { jenis: "Saran", subkategori: "Furniture Kamar" }],
    ["Lainnya berisi spasi", { subkategori: "Lainnya", kategori_lainnya: "  " }],
    ["Lainnya hanya dua karakter", { subkategori: "Lainnya", kategori_lainnya: "ab" }],
    ["Lainnya terlalu panjang", { jenis: "Kritik", subkategori: "Lainnya", kategori_lainnya: "a".repeat(101) }],
    ["rincian terlalu pendek", { ...umumAir, description: "pendek" }],
  ])("menolak %s tanpa menyimpan", async (_nama, isian) => {
    rahasia();
    const sebelum = await semua();
    expect((await kirim(isiForm("Ditolak", isian))).error).toBeTruthy();
    expect(await semua()).toEqual(sebelum);
    expect(telegram).not.toHaveBeenCalled();
  });

  it("kategori_lainnya diabaikan bila subkategori bukan Lainnya, disimpan bila Lainnya", async () => {
    await penghuni("G4", 24);
    await kirim(isiForm("Sisa isian", { ...umumAir, kategori_lainnya: "sisa isian" }));
    expect((await anonimBerjudul("Sisa isian"))[0].kategori_lainnya).toBeNull();

    const hasil = await kirim(isiForm("Gorden lepas", { subkategori: "Lainnya", kategori_lainnya: " gorden " }));
    const [baris] = await uji.db
      .select()
      .from(tenantComplain)
      .where(eq(tenantComplain.id_complain, hasil.redirect!.split("/").pop()!));
    expect(baris).toMatchObject({ category: "Lainnya", kategori_lainnya: "gorden" });
  });

  it("tanpa ANONIM_SECRET: anonim ditolak tanpa fallback, komplain kamar tetap jalan", async () => {
    vi.stubEnv("ANONIM_SECRET", "");
    await penghuni("G5", 25);
    const sebelum = await semua();
    for (const isian of [umumAir, { jenis: "Saran", subkategori: "Air" }]) {
      expect((await kirim(isiForm("Tanpa secret", isian))).error).toBeTruthy();
    }
    expect(await semua()).toEqual(sebelum);
    expect(telegram).not.toHaveBeenCalled();
    expect((await kirim(isiForm("Wifi mati"))).redirect).toMatch(/CMP-/);
  });

  it("log gagal simpan anonim tidak memuat parameter query", async () => {
    rahasia();
    const asli = uji.db.insert.bind(uji.db);
    // Hanya tabel masukan yang digagalkan; penghitung rate limit juga memakai insert.
    const gagal = vi.spyOn(uji.db, "insert").mockImplementation((tabel) => {
      if ((tabel as unknown) !== trMasukanAnonim) return asli(tabel);
      const e = new Error("Failed query: insert params: ZZRAHASIA-ID", { cause: new Error("SQLITE_BUSY") });
      e.name = "DrizzleQueryError";
      throw e;
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const hasil = await kirim(isiForm("Gagal simpan", umumAir));
    const tercatat = log.mock.calls.flat().map(String).join(" ");
    gagal.mockRestore();
    log.mockRestore();
    expect(hasil.error).toBeTruthy();
    expect(tercatat).toContain("DrizzleQueryError: SQLITE_BUSY");
    tanpaIdentitas(tercatat);
    expect(telegram).not.toHaveBeenCalled();
  });

  it("riwayat anonim: hanya milik sendiri tanpa kode; batal hanya oleh pemilik selagi Menunggu", async () => {
    const { getMasukanAnonim } = await import("@/lib/request");
    const { batalkanMasukanAnonim } = await import("@/app/pengaduan/actions");
    const sebagai = (id: string) =>
      getPenghuniAktif.mockResolvedValue({ id_penghuni: id, nama: id, no_kamar: 1 });
    const batal = (id: string) => {
      const f = new FormData();
      f.set("id", id);
      return batalkanMasukanAnonim({}, f);
    };
    const status = async (judul: string) => (await anonimBerjudul(judul))[0].status;

    sebagai("RIW-A");
    await kirim(isiForm("Riwayat A satu", umumAir));
    await kirim(isiForm("Riwayat A dua", umumAir));
    sebagai("RIW-B");
    await kirim(isiForm("Riwayat B", umumAir));
    await uji.db
      .update(trMasukanAnonim)
      .set({ periode: "2020-01", responded_by: "admin" })
      .where(eq(trMasukanAnonim.judul, "Riwayat A satu"));

    const milikA = await getMasukanAnonim("RIW-A");
    expect(milikA.map((m) => m.judul)).toEqual(["Riwayat A dua", "Riwayat A satu"]);
    for (const m of milikA) {
      expect(m).not.toHaveProperty("kode_samaran");
      expect(m).not.toHaveProperty("responded_by");
    }
    expect((await getMasukanAnonim("RIW-B")).map((m) => m.judul)).toEqual(["Riwayat B"]);

    const [satu, dua] = [milikA[1].id, milikA[0].id];
    sebagai("RIW-B");
    expect((await batal(satu)).error).toBeTruthy();
    expect(await status("Riwayat A satu")).toBe("Menunggu");

    sebagai("RIW-A");
    expect((await batal("ANM-tidak-ada")).error).toBeTruthy();
    expect(await batal(satu)).toEqual({});
    expect(await status("Riwayat A satu")).toBe("Dibatalkan");

    await uji.db.update(trMasukanAnonim).set({ status: "Diproses" }).where(eq(trMasukanAnonim.id, dua));
    expect((await batal(dua)).error).toBeTruthy();
    expect(await status("Riwayat A dua")).toBe("Diproses");

    vi.stubEnv("ANONIM_SECRET", "");
    expect(await getMasukanAnonim("RIW-A")).toEqual([]);
    expect((await batal(dua)).error).toBeTruthy();
  });

  it("daftar dan detail beridentitas membawa kolom kategori baru", async () => {
    const { getDaftarPengaduan, getPengaduan } = await import("@/lib/request");
    await penghuni("G6", 26);
    const hasil = await kirim(isiForm("Meja patah", { subkategori: "Lainnya", kategori_lainnya: "meja" }));
    const kolom = { kelompok: "Fasilitas Kamar", subkategori: "Lainnya", kategori_lainnya: "meja" };
    expect((await getDaftarPengaduan("G6"))[0]).toMatchObject(kolom);
    expect(await getPengaduan(hasil.redirect!.split("/").pop()!, "G6")).toMatchObject(kolom);
  });

  it("menolak lebih dari 3 foto", async () => {
    await penghuni("G2", 22);
    const f = isiForm("Air mati");
    for (let i = 0; i < 4; i++) f.append("foto", foto(`f${i}.png`));
    expect((await kirim(f)).error).toMatch(/Maksimal 3 foto/);
  });
});

describe("pendaftaran publik", () => {
  const isi = (noKamar: number) => {
    const f = new FormData();
    const v: Record<string, string> = {
      email: "calon@x.com",
      nama_lengkap: "Calon Penghuni",
      nama_panggilan: "Calon",
      asal_daerah: "Bandung",
      tempat_lahir: "Cimahi",
      tanggal_lahir: "2004-02-29",
      no_hp: "081234567890",
      no_kamar: String(noKamar),
      rencana_masuk: "2027-01-10",
      pekerjaan: "Karyawati",
      institusi: "PT Maju",
      darurat1_nama: "Ibu",
      darurat1_nomor: "081298765432",
      darurat1_relasi: "Ibu",
      jumlah_gadget: "2",
      barang_elektronik: "Laptop",
      nopol: "d 1234 ab",
      nama_kendaraan: "Honda Beat",
    };
    for (const [k, val] of Object.entries(v)) f.set(k, val);
    f.set("scan_identitas", foto("ktp.png"));
    f.set("scan_bukti_dp", foto("dp.png"));
    return f;
  };

  it("menyimpan booking Pending + data pendaftaran; kamar yang sama tidak bisa dipesan dua kali", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    await uji.db.insert(kamar).values({ id_kamar: "K31", no_kamar: 31, tipe_kamar: "Standard" });
    ip = "2.2.2.2";
    const hasil = (await jalankan(() => kirimPendaftaran({}, isi(31)))) as { redirect: string };
    expect(hasil.redirect).toMatch(/^\/pendaftaran\/terkirim\?no=BK-\d{4}-001$/);
    const no = decodeURIComponent(hasil.redirect.split("no=")[1]);
    const [b] = await uji.db.select().from(booking).where(eq(booking.no_booking, no));
    expect(b.status_booking).toBe("Pending");
    const [p] = await uji.db.select().from(trPendaftaran).where(eq(trPendaftaran.no_booking, no));
    expect(b.tempat_lahir).toBe("Cimahi");
    expect(b.tanggal_lahir).toBe("2004-02-29");
    expect(p.nopol).toBe("D 1234 AB");
    expect(p.nama_kendaraan).toBe("Honda Beat");
    expect(p.no_hp).toBe("6281234567890");
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("Pendaftaran baru");
    expect(telegram.mock.calls.at(-1)?.[0]).toContain(no);

    const ulang = (await kirimPendaftaran({}, isi(31))) as { error?: string };
    expect(ulang.error).toMatch(/tidak tersedia/);
  });

  it("kontrak aktif: menolak tanpa persetujuan, mencatat versi + IP bila disetujui; mati = tidak diminta", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    await uji.db.insert(kamar).values({ id_kamar: "K32", no_kamar: 32, tipe_kamar: "Standard" });
    await uji.db.insert(appConfig).values({ key: "kontrak_enabled", value: "1" });
    ip = "7.7.7.7";
    const tanpa = (await kirimPendaftaran({}, isi(32))) as { error?: string };
    expect(tanpa.error).toMatch(/menyetujui kontrak/);

    const f = isi(32);
    f.set("setuju_kontrak", "on");
    const hasil = (await jalankan(() => kirimPendaftaran({}, f))) as { redirect: string };
    const no = decodeURIComponent(hasil.redirect.split("no=")[1]);
    const [k] = await uji.db.select().from(trKontrakPersetujuan).where(eq(trKontrakPersetujuan.no_booking, no));
    expect(k).toMatchObject({ versi: "v1", ip: "7.7.7.7" });

    await uji.db.update(appConfig).set({ value: "0" }).where(eq(appConfig.key, "kontrak_enabled"));
    await uji.db.insert(kamar).values({ id_kamar: "K33", no_kamar: 33, tipe_kamar: "Standard" });
    const mati = (await jalankan(() => kirimPendaftaran({}, isi(33)))) as { redirect: string };
    expect(mati.redirect).toMatch(/terkirim/);
  });

  it("tempat/tanggal lahir wajib dan tanggalnya valid", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    const kasus = [
      ["tempat_lahir", "  "],
      ["tanggal_lahir", ""],
      ["tanggal_lahir", "2005-02-29"],
      ["tanggal_lahir", "1899-12-31"],
      ["tanggal_lahir", "2999-01-01"],
    ];
    for (const [i, [nama, nilai]] of kasus.entries()) {
      ip = `6.6.6.${i}`;
      const f = isi(36);
      f.set(nama, nilai);
      const hasil = (await kirimPendaftaran({}, f)) as { error?: string };
      expect(hasil.error).toMatch(/lahir/i);
    }
  });

  it("R2 gagal: pesan kendala penyimpanan, tidak ada booking tersimpan", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    await uji.db.insert(kamar).values({ id_kamar: "K34", no_kamar: 34, tipe_kamar: "Standard" });
    ip = "8.8.8.8";
    const sebelum = (await uji.db.select().from(booking)).length;
    simpanGambar.mockRejectedValueOnce(new Error("R2 upload gagal (403)"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const hasil = (await kirimPendaftaran({}, isi(34))) as { error?: string };
    log.mockRestore();
    expect(hasil.error).toMatch(/kendala penyimpanan/);
    expect(await uji.db.select().from(booking)).toHaveLength(sebelum);
  });

  it("database gagal setelah unggah ke R2: tidak dilaporkan sebagai kendala penyimpanan", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    await uji.db.insert(kamar).values({ id_kamar: "K35", no_kamar: 35, tipe_kamar: "Standard" });
    ip = "9.9.9.9";
    simpanGambar.mockResolvedValueOnce(`/api/berkas/r2_penghuni_${"a".repeat(32)}`);
    simpanGambar.mockResolvedValueOnce(`/api/berkas/r2_pembayaran-dp_${"b".repeat(32)}`);
    const { hasil } = await saatInsertGagal("tr_pendaftaran", () => kirimPendaftaran({}, isi(35)));
    expect((hasil as { error?: string }).error).toBe("Gagal menyimpan pendaftaran. Coba lagi sebentar.");
  });

  it("kiriman ke-4 dari IP yang sama dalam sejam ditolak rate limit", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    ip = "3.3.3.3";
    const hasil: string[] = [];
    for (let i = 0; i < 4; i++) {
      hasil.push(((await kirimPendaftaran({}, new FormData())) as { error?: string }).error ?? "");
    }
    expect(hasil.slice(0, 3).every((e) => e.length > 0 && !/Terlalu banyak/.test(e))).toBe(true);
    expect(hasil[3]).toMatch(/Terlalu banyak pengiriman/);
  });

  it("IP lain tidak terkena batas IP tersebut", async () => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    ip = "4.4.4.4";
    expect(((await kirimPendaftaran({}, new FormData())) as { error?: string }).error).not.toMatch(/Terlalu banyak/);
  });
});

describe("simpanProfil", () => {
  it("kirim notifikasi hanya saat email/HP berubah", async () => {
    const { simpanProfil } = await import("@/app/profil/actions");
    await penghuni("P1", 71);
    getPenghuniAktif.mockResolvedValue({
      id_penghuni: "P1",
      nama: "P1",
      no_kamar: 71,
      email: "lama@x.id",
      no_hp: "081111111111",
    });
    const form = (email: string, hp: string) => {
      const f = new FormData();
      f.set("email", email);
      f.set("no_hp", hp);
      return f;
    };

    expect((await simpanProfil({}, form("lama@x.id", "081111111111"))).sukses).toBeTruthy();
    expect(telegram).not.toHaveBeenCalled();

    await simpanProfil({}, form("baru@x.id", "081111111111"));
    const pesan = telegram.mock.calls.at(-1)?.[0] ?? "";
    expect(pesan).toContain("lama@x.id → baru@x.id");
    expect(pesan).not.toContain("HP:");
  });

  it("nomor sama beda format: tidak ada notifikasi; nomor disimpan format 62", async () => {
    const { simpanProfil } = await import("@/app/profil/actions");
    await penghuni("P3", 73);
    getPenghuniAktif.mockResolvedValue({ id_penghuni: "P3", nama: "P3", no_kamar: 73, email: "p3@x.id", no_hp: "6281333333333" });
    const f = (hp: string) => {
      const d = new FormData();
      d.set("email", "p3@x.id");
      d.set("no_hp", hp);
      return d;
    };
    const hpTersimpan = async () =>
      (await uji.db.select().from(activeTenant).where(eq(activeTenant.id_penghuni, "P3")))[0].no_hp;

    await simpanProfil({}, f("081333333333"));
    expect(telegram).not.toHaveBeenCalled();
    expect(await hpTersimpan()).toBe("6281333333333");

    await simpanProfil({}, f("0812 4444 4444"));
    expect(telegram.mock.calls.at(-1)?.[0]).toContain("HP: 6281333333333 → 6281244444444");
    expect(await hpTersimpan()).toBe("6281244444444");
  });
});

describe("exit survey di pengajuan checkout", () => {
  const form = (extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.set("tanggal_checkout", "2099-01-01");
    f.set("alasan", "Lulus kuliah");
    for (const [k, v] of Object.entries(extra)) f.set(k, v);
    return f;
  };
  const lengkap: Record<string, string> = {
    rating_kebersihan_umum: "5",
    rating_furniture: "4",
    rating_air: "5",
    rating_wifi: "2",
    rating_keamanan: "5",
    rating_bangunan: "4",
    masukan_fasilitas: "-",
    rating_keramahan: "5",
    rating_respon: "4",
    rating_aturan_jelas: "5",
    rating_aturan_relevan: "3",
    rating_pembayaran: "5",
    masukan_pengelola: "Tambah jemuran",
    puas: "1",
    rekomendasi: "0",
    disukai: "Lokasi",
    tidak_disukai: "WiFi lambat",
  };

  it("survey opsional: tanpa isian tetap terkirim; lengkap tersimpan; sebagian ditolak", async () => {
    const { kirimPengajuanCheckout } = await import("@/app/pengajuan/checkout/actions");
    await penghuni("S1", 41);
    await jalankan(() => kirimPengajuanCheckout({}, form()));
    expect(await uji.db.select().from(trExitSurvey)).toHaveLength(0);
    await uji.db.update(trCheckoutRequest).set({ status: "Dibatalkan" });

    const sebagian = (await kirimPengajuanCheckout({}, form({ rating_wifi: "3" }))) as { error?: string };
    expect(sebagian.error).toMatch(/Lengkapi/);

    await jalankan(() => kirimPengajuanCheckout({}, form(lengkap)));
    const [sv] = await uji.db.select().from(trExitSurvey);
    expect(Object.keys(sv).some((k) => /penghuni|checkout|nama|kamar/i.test(k))).toBe(false);
    expect(sv).toMatchObject({
      periode: expect.stringMatching(/^\d{4}-\d{2}$/),
      rating_wifi: 2,
      puas: true,
      rekomendasi: false,
      tidak_disukai: "WiFi lambat",
    });
  });

  it("log gagal simpan tidak memuat jawaban survey", async () => {
    const { kirimPengajuanCheckout } = await import("@/app/pengajuan/checkout/actions");
    await penghuni("ZZRAHASIA-S3", 43);
    const sebelum = await uji.db.select().from(trExitSurvey);
    const { hasil, tercatat } = await saatInsertGagal("tr_exit_survey", () =>
      kirimPengajuanCheckout({}, form({ ...lengkap, tidak_disukai: "ZZJAWABAN" })),
    );
    expect((hasil as { error?: string }).error).toMatch(/Gagal menyimpan/);
    expect(tercatat).toContain("uji gagal");
    expect(tercatat).not.toContain("ZZJAWABAN");
    expect(tercatat).not.toContain("ZZRAHASIA");
    expect(await uji.db.select().from(trExitSurvey)).toEqual(sebelum);
  });

  it("log gagal batal tidak memuat parameter query", async () => {
    const { batalkanCheckout } = await import("@/app/pengajuan/checkout/actions");
    await penghuni("ZZRAHASIA-S4", 44);
    const gagal = vi.spyOn(uji.db, "update").mockImplementationOnce(() => {
      const e = new Error("Failed query: update params: ZZRAHASIA-S4", { cause: new Error("SQLITE_BUSY") });
      e.name = "DrizzleQueryError";
      throw e;
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = new FormData();
    f.set("id", "x");
    const hasil = await batalkanCheckout({}, f);
    const tercatat = log.mock.calls.flat().map(String).join(" ");
    gagal.mockRestore();
    log.mockRestore();
    expect(hasil.error).toBeTruthy();
    expect(tercatat).toContain("DrizzleQueryError: SQLITE_BUSY");
    expect(tercatat).not.toContain("ZZRAHASIA");
  });

  it("menolak rating di luar 1-5", async () => {
    const { kirimPengajuanCheckout } = await import("@/app/pengajuan/checkout/actions");
    await penghuni("S2", 42);
    const r = (await kirimPengajuanCheckout({}, form({ ...lengkap, rating_wifi: "9" }))) as { error?: string };
    expect(r.error).toMatch(/Lengkapi/);
  });
});

describe("feedback rutin", () => {
  const f = (rating: string, komentar = "Oke") => {
    const d = new FormData();
    d.set("rating", rating);
    d.set("komentar", komentar);
    return d;
  };
  const isiTabel = async () => ({
    partisipasi: await uji.db.select().from(trFeedbackPartisipasi),
    jawaban: await uji.db.select().from(trFeedbackAnonim),
  });

  it("satu per bulan per penghuni, rating 1-5; jawaban tersimpan tanpa identitas", async () => {
    const { kirimFeedbackRutin } = await import("@/app/feedback/actions");
    const { sudahIsiFeedbackBulanIni } = await import("@/lib/feedback-rutin");
    await penghuni("F1", 51);
    expect((await kirimFeedbackRutin({}, f("0"))).error).toBeTruthy();
    expect(await sudahIsiFeedbackBulanIni("F1")).toBe(false);

    expect(await kirimFeedbackRutin({}, f("4"))).toEqual({ sukses: true });
    expect(await sudahIsiFeedbackBulanIni("F1")).toBe(true);
    expect((await kirimFeedbackRutin({}, f("5"))).error).toMatch(/sudah mengisi/);

    const { partisipasi, jawaban } = await isiTabel();
    expect(partisipasi).toEqual([{ id_penghuni: "F1", periode: hariIniWIB().slice(0, 7) }]);
    expect(jawaban).toHaveLength(1);
    expect(jawaban[0]).toMatchObject({ periode: hariIniWIB().slice(0, 7), rating: 4, komentar: "Oke" });
    expect(Object.keys(jawaban[0]).some((k) => /penghuni|created/i.test(k))).toBe(false);
    expect(Object.values(jawaban[0])).not.toContain("F1");
    expect(await uji.db.select().from(trFeedbackRutin)).toHaveLength(0);
    expect(telegram).not.toHaveBeenCalled();
  });

  it("isian lama bulan ini di tr_feedback_rutin tetap dihitung", async () => {
    const { kirimFeedbackRutin } = await import("@/app/feedback/actions");
    const { sudahIsiFeedbackBulanIni } = await import("@/lib/feedback-rutin");
    await penghuni("F2", 52);
    await uji.db.insert(trFeedbackRutin).values({ id_penghuni: "F2", periode: hariIniWIB().slice(0, 7), rating: 3 });
    const sebelum = await isiTabel();
    expect(await sudahIsiFeedbackBulanIni("F2")).toBe(true);
    expect((await kirimFeedbackRutin({}, f("5"))).error).toMatch(/sudah mengisi/);
    expect(await isiTabel()).toEqual(sebelum);
  });

  it("jawaban gagal: partisipasi ikut batal dan log tanpa identitas maupun isi", async () => {
    const { kirimFeedbackRutin } = await import("@/app/feedback/actions");
    await penghuni("ZZRAHASIA-F3", 53);
    const sebelum = await isiTabel();
    const { hasil, tercatat } = await saatInsertGagal("tr_feedback_anonim", () =>
      kirimFeedbackRutin({}, f("2", "ZZJAWABAN")),
    );
    expect(hasil.error).toMatch(/Gagal/);
    expect(tercatat).toContain("uji gagal");
    expect(tercatat).not.toContain("ZZRAHASIA");
    expect(tercatat).not.toContain("ZZJAWABAN");
    expect(await isiTabel()).toEqual(sebelum);
    expect(await kirimFeedbackRutin({}, f("2"))).toEqual({ sukses: true });
  });
});

describe("batas masukan anonim", () => {
  it("5 per hari per penghuni, dengan kunci yang tidak memuat id penghuni", async () => {
    const { kirimPengaduan } = await import("@/app/pengaduan/actions");
    await penghuni("ANON1", 79);
    const form = () => {
      const f = new FormData();
      f.set("jenis", "Saran");
      f.set("subkategori", LABEL_KATEGORI.Fasilitas);
      f.set("title", "Saran dapur");
      f.set("description", "Tolong tambah rak piring di dapur.");
      return f;
    };
    for (let i = 0; i < 5; i++) await jalankan(() => kirimPengaduan({}, form()));
    expect(((await kirimPengaduan({}, form())) as { error?: string }).error).toMatch(/Batas masukan anonim/);
    const kunci = (await uji.db.select().from(trRateLimit)).map((r) => r.kunci);
    expect(kunci.join(" ")).not.toContain("ANON1");
  });
});

describe("batas kiriman per penghuni", () => {
  it("profil, checkout, dan feedback berhenti setelah 10 percobaan per jam", async () => {
    const { simpanProfil } = await import("@/app/profil/actions");
    const { kirimPengajuanCheckout } = await import("@/app/pengajuan/checkout/actions");
    const { kirimFeedbackRutin } = await import("@/app/feedback/actions");
    await penghuni("BATAS1", 98);
    for (const aksi of [simpanProfil, kirimPengajuanCheckout, kirimFeedbackRutin]) {
      const kirimKosong = async () => ((await aksi({}, new FormData())) as { error?: string }).error;
      for (let i = 0; i < 10; i++) expect(await kirimKosong()).not.toMatch(/Terlalu banyak/);
      expect(await kirimKosong()).toMatch(/Terlalu banyak/);
    }
  });
});

describe("tipe isian pendaftaran ditegakkan di server", () => {
  const dasar: Record<string, string> = {
    email: "c@x.com",
    nama_lengkap: "Calon Penghuni",
    nama_panggilan: "Calon",
    asal_daerah: "Bandung",
    tempat_lahir: "Cimahi",
    tanggal_lahir: "2004-02-29",
    no_hp: "081234567890",
    no_kamar: "1",
    rencana_masuk: "2027-01-10",
    pekerjaan: "Karyawati",
    institusi: "PT Maju",
    darurat1_nama: "Ibu",
    darurat1_nomor: "081298765432",
    darurat1_relasi: "Ibu",
    jumlah_gadget: "2",
    barang_elektronik: "Laptop",
    nopol: "-",
  };

  it.each([
    ["no_hp", "0812abc34567890", /Nomor HP tidak valid/],
    ["darurat2_nomor", "tidak ada", /kontak darurat 2/],
    ["nama_lengkap", "Calon 123", /tanpa angka/],
    ["rencana_masuk", "2020-01-01", /sebelum hari ini/],
    ["rencana_masuk", "2027-02-31", /Tanggal tidak valid/],
    ["nopol", "motor saya", /Nopol tidak valid/],
  ])("menolak %s = %s", async (nama, nilai, pesan) => {
    const { kirimPendaftaran } = await import("@/app/pendaftaran/actions");
    await uji.db.delete(trRateLimit);
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...dasar, [nama]: nilai })) f.set(k, v);
    expect(((await kirimPendaftaran({}, f)) as { error?: string }).error).toMatch(pesan);
  });
});
