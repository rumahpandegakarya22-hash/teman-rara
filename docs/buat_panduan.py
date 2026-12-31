# Pembuat docs/Panduan-Edit-File-Teman-Rara.pdf. Jalankan: python docs/buat_panduan.py (butuh reportlab, font Windows).
import sys
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer,
                                Table, TableStyle, PageBreak, KeepTogether, NextPageTemplate)

OUT = sys.argv[1] if len(sys.argv) > 1 else "docs/Panduan-Edit-File-Teman-Rara.pdf"
F = "C:/Windows/Fonts/"
pdfmetrics.registerFont(TTFont("Sans", F + "segoeui.ttf"))
pdfmetrics.registerFont(TTFont("Sans-B", F + "segoeuib.ttf"))
pdfmetrics.registerFont(TTFont("Mono", F + "consola.ttf"))
pdfmetrics.registerFontFamily("Sans", normal="Sans", bold="Sans-B", italic="Sans", boldItalic="Sans-B")

MERAH = colors.HexColor("#B4443A")
PASIR = colors.HexColor("#F8F6F2")
GARIS = colors.HexColor("#D8CCBE")
TEKS = colors.HexColor("#262322")
ABU = colors.HexColor("#6E6A66")
HIJAU = colors.HexColor("#2F7D4F")
KUNING = colors.HexColor("#B7791F")

st = {
    "body": ParagraphStyle("body", fontName="Sans", fontSize=9.6, leading=14, textColor=TEKS),
    "kecil": ParagraphStyle("kecil", fontName="Sans", fontSize=8.6, leading=11.6, textColor=ABU, keepWithNext=1),
    "h1": ParagraphStyle("h1", fontName="Sans-B", fontSize=19, leading=24, textColor=MERAH, spaceBefore=4, spaceAfter=6),
    "h2": ParagraphStyle("h2", fontName="Sans-B", fontSize=12.5, leading=16, textColor=TEKS, spaceBefore=12, spaceAfter=4, keepWithNext=1),
    "judul": ParagraphStyle("judul", fontName="Sans-B", fontSize=30, leading=36, textColor=TEKS),
    "sub": ParagraphStyle("sub", fontName="Sans", fontSize=13, leading=19, textColor=ABU),
    "sel": ParagraphStyle("sel", fontName="Sans", fontSize=8.8, leading=11.8, textColor=TEKS),
    "path": ParagraphStyle("path", fontName="Mono", fontSize=8, leading=10.6, textColor=colors.HexColor("#3A3635")),
    "head": ParagraphStyle("head", fontName="Sans-B", fontSize=8.6, leading=11, textColor=colors.white),
    "kotak": ParagraphStyle("kotak", fontName="Sans", fontSize=9.2, leading=13.4, textColor=TEKS),
}

R = {"A": ("AMAN", HIJAU), "H": ("HATI-HATI", KUNING), "T": ("TINGGI", MERAH)}


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def P(t, s="sel"):
    return Paragraph(t, st[s])


def risiko(k):
    n, c = R[k]
    return Paragraph(f'<font name="Sans-B" size="7.4" color="{c.hexval().replace("0x", "#")}">{n}</font>', st["sel"])


def tabel(baris, lebar=(58, 90, 22), kepala=("File", "Untuk apa / kapan diedit", "Risiko"), mono=True):
    data = [[P(k, "head") for k in kepala]]
    for r in baris:
        path, ket, rk = r
        data.append([Paragraph(esc(path), st["path"]) if mono else P("<b>"+esc(path)+"</b>"), P(ket), risiko(rk)])
    t = Table(data, colWidths=[w * mm for w in lebar], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), MERAH),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PASIR]),
        ("LINEBELOW", (0, 0), (-1, -1), 0.4, GARIS),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5), ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def kotak(judul, isi, warna=MERAH):
    t = Table([[Paragraph(f'<font name="Sans-B">{judul}</font><br/>{isi}', st["kotak"])]], colWidths=[170 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), PASIR),
        ("LINEBEFORE", (0, 0), (0, -1), 3, warna),
        ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


def footer(c, d):
    c.saveState()
    c.setFont("Sans", 8)
    c.setFillColor(ABU)
    c.drawString(20 * mm, 11 * mm, "Panduan Edit File Teman Rara")
    c.drawRightString(190 * mm, 11 * mm, f"Halaman {d.page}")
    c.setStrokeColor(GARIS)
    c.line(20 * mm, 15 * mm, 190 * mm, 15 * mm)
    c.restoreState()


def sampul(c, d):
    c.saveState()
    c.setFillColor(MERAH)
    c.rect(0, 0, 14 * mm, A4[1], stroke=0, fill=1)
    c.restoreState()


doc = BaseDocTemplate(OUT, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=20 * mm,
                      title="Panduan Edit File Teman Rara", author="Kost Tiga Dara")
fr = Frame(20 * mm, 20 * mm, 170 * mm, A4[1] - 38 * mm, id="n", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
fr_s = Frame(30 * mm, 20 * mm, 150 * mm, A4[1] - 40 * mm, id="s", leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
doc.addPageTemplates([PageTemplate(id="sampul", frames=[fr_s], onPage=sampul),
                      PageTemplate(id="isi", frames=[fr], onPage=footer)])

S = []
# ---------- SAMPUL
S += [Spacer(1, 70 * mm), P("KOST TIGA DARA", "kecil"), Spacer(1, 4 * mm),
      Paragraph("Panduan Edit File<br/>Teman Rara", st["judul"]), Spacer(1, 6 * mm),
      Paragraph("Mau mengubah sesuatu? Cari dulu di sini file mana yang harus dibuka, "
                "apa risikonya, dan apa yang harus dicek sesudahnya.", st["sub"]),
      Spacer(1, 40 * mm),
      P("Berlaku untuk repo Teman Rara (aplikasi penghuni).<br/>Aplikasi pengelola (Ops) punya repo sendiri dan tidak dibahas di sini.<br/>Diperbarui 25 Desember 2026.", "kecil"),
      NextPageTemplate("isi"), PageBreak()]

# ---------- CARA PAKAI
S += [P("Cara memakai panduan ini", "h1"),
      P("Panduan ini punya tiga bagian. Mulai dari <b>Peta cepat</b> bila kamu tahu apa yang ingin diubah tetapi belum tahu filenya. "
        "Pakai <b>Daftar file per area</b> bila ingin tahu isi satu folder. Baca <b>Aturan aman</b> sebelum mengedit apa pun yang berisiko.", "body"),
      Spacer(1, 3 * mm),
      P("Arti kolom Risiko", "h2"),
      tabel([("AMAN", "Hanya mengubah teks atau tampilan. Kalau salah, paling buruk halaman tampil aneh. Mudah dibatalkan.", "A"),
             ("HATI-HATI", "Mengubah perilaku: validasi, alur, angka, atau data yang tampil. Jalankan tes dan coba di layar sebelum dikirim.", "H"),
             ("TINGGI", "Menyentuh database, login, kunci rahasia, pengiriman notifikasi, atau jadwal otomatis. Minta tinjauan dan jangan langsung dikirim ke produksi.", "T")],
            lebar=(30, 118, 22), kepala=("Label", "Artinya", "Tanda"), mono=False),
      Spacer(1, 3 * mm),
      kotak("Tiga hal yang selalu berlaku",
            "1. File di <font name='Mono'>.env</font> dan <font name='Mono'>.env.local</font> mengarah ke database produksi. Jangan jalankan server lokal atau skrip yang membacanya.<br/>"
            "2. Kunci rahasia (token, secret) tidak boleh ditulis di kode, di chat, atau di dokumen.<br/>"
            "3. Mengirim (push) ke cabang <font name='Mono'>master</font> otomatis men-deploy aplikasi ke penghuni."),
      PageBreak()]

# ---------- PETA CEPAT
S += [P("1. Peta cepat: mau mengubah apa?", "h1"),
      P("Cari baris yang paling mirip dengan keinginanmu, lalu buka file di sebelah kanan.", "body"), Spacer(1, 3 * mm)]
peta = [
    ("Ubah tampilan halaman Beranda (susunan kartu, judul, teks)", "src/app/page.tsx", "A"),
    ("Ganti foto atau warna latar Beranda", "src/components/background-beranda.tsx", "A"),
    ("Tambah atau ganti dokumen PDF di Beranda", "src/lib/dokumen.ts (daftar), file PDF di Drive atau public/peraturan/", "H"),
    ("Ubah menu navigasi (Beranda, Kamar, Pengaduan, Profil)", "src/components/bottom-nav.tsx", "H"),
    ("Ubah tampilan halaman Kamar (tagihan, WiFi, kalkulator)", "src/app/kamar/page.tsx", "A"),
    ("Ubah label status tagihan (Lunas, Nunggak, Belum Lunas). Bayar Sebagian sengaja tidak diberi label", "src/components/detail-tagihan.tsx", "H"),
    ("Ubah nominal tagihan", "Bukan file: ikut data invoice yang diatur pengelola", "T"),
    ("Ubah gerak angka yang menghitung naik (Tagihan, Kalkulator)", "src/components/ui/angka-naik.tsx; durasi di detail-tagihan.tsx", "H"),
    ("Ubah pil menu yang meluncur", "src/components/bottom-nav.tsx (fungsi Pil)", "A"),
    ("Ubah efek kartu: terangkat dan garis cahaya", "src/app/globals.css (.angkat, .garis-cahaya, .garis-sekali)", "A"),
    ("Ubah cara kartu muncul beruntun", "src/components/ui/stagger.tsx", "A"),
    ("Ubah isi kartu WiFi", "src/components/wifi-card.tsx", "A"),
    ("Ubah rumus Kalkulator Sewa", "src/components/kalkulator-sewa.tsx", "H"),
    ("Ubah cara bukti pembayaran diunggah", "src/components/upload-bukti.tsx, src/app/kamar/actions.ts", "H"),
    ("Ubah daftar kategori pengaduan atau masukan", "src/lib/kategori.ts", "H"),
    ("Ubah formulir pengaduan (kolom, teks, validasi)", "src/components/form-pengaduan.tsx, src/app/pengaduan/actions.ts", "H"),
    ("Ubah alur status pengaduan (Menunggu, Diproses, dst.)", "src/lib/kategori.ts, src/components/status-pengaduan.tsx", "H"),
    ("Ubah formulir pengajuan checkout", "src/components/form-pengajuan-checkout.tsx, src/app/pengajuan/checkout/actions.ts", "H"),
    ("Ubah halaman Profil dan kartu notifikasi", "src/app/profil/page.tsx, src/components/pengaturan-notifikasi.tsx", "A"),
    ("Ubah teks layar izin notifikasi (gerbang)", "src/lib/gerbang-push.ts (TEKS_GERBANG)", "A"),
    ("Ubah perilaku gerbang izin notifikasi", "src/components/gerbang-push.tsx, src/lib/push-klien.ts", "T"),
    ("Ubah kapan gerbang notifikasi menyala", "Variabel GERBANG_PUSH di dashboard Cloudflare (bukan file)", "T"),
    ("Ubah warna, jarak, atau gaya global", "src/app/globals.css", "H"),
    ("Ubah teks halaman error atau 404", "src/app/error.tsx, src/app/not-found.tsx", "A"),
    ("Ubah jadwal pengingat tagihan (H-7, H-3, H-1, ...)", "src/lib/jobs.ts (OFFSET_PENGINGAT)", "T"),
    ("Ubah isi atau judul notifikasi pengingat tagihan", "src/lib/jobs.ts", "T"),
    ("Ubah cara notifikasi dikirim (batas per kelompok)", "src/lib/push.ts, variabel PUSH_PER_LOT", "T"),
    ("Ubah jadwal cron (tiap 15 menit)", "cron-worker/wrangler.toml", "T"),
    ("Ubah aturan siapa yang boleh masuk halaman penghuni", "src/lib/tenant.ts, src/lib/guard.ts, src/middleware.ts", "T"),
    ("Ubah halaman masuk atau daftar akun", "src/app/masuk/, src/app/daftar/ (komponen login Clerk)", "H"),
    ("Ubah proses klaim akun kamar (onboarding)", "src/app/onboarding/actions.ts", "T"),
    ("Ubah formulir pendaftaran penghuni baru", "src/components/form-pendaftaran.tsx, src/app/pendaftaran/actions.ts", "H"),
    ("Ubah feedback bulanan atau exit survey", "src/components/kartu-feedback-rutin.tsx, src/components/exit-survey-fields.tsx, src/lib/exit-survey.ts", "H"),
    ("Ubah kalimat tentang anonimitas", "src/lib/kategori.ts (KALIMAT_ANONIM), src/components/kalimat-anonim.tsx", "A"),
    ("Tambah kolom atau tabel database", "src/db/schema.ts + file baru di db/migrations/", "T"),
]
S.append(tabel(peta, lebar=(66, 84, 20), kepala=("Mau mengubah", "Buka file", "Risiko"), mono=False))
S.append(PageBreak())

# ---------- DAFTAR PER AREA
S += [P("2. Daftar file per area", "h1"),
      P("Folder utama kode ada di <font name='Mono'>src/</font>. Di Next.js, struktur folder <font name='Mono'>src/app/</font> sama dengan alamat halaman: "
        "folder <font name='Mono'>kamar</font> menjadi alamat <font name='Mono'>/kamar</font>.", "body")]

S += [P("2.1 Halaman (src/app)", "h2"),
      P("Tiap halaman biasanya punya <font name='Mono'>page.tsx</font> (tampilan), <font name='Mono'>actions.ts</font> (aksi saat tombol ditekan, berjalan di server), "
        "<font name='Mono'>layout.tsx</font> (pembungkus), dan <font name='Mono'>loading.tsx</font> (kerangka saat memuat).", "kecil"), Spacer(1, 2 * mm)]
S.append(tabel([
    ("src/app/layout.tsx", "Kerangka paling luar semua halaman: font, tema, penyedia login Clerk.", "H"),
    ("src/app/globals.css", "Warna dan gaya global. Komponen memakai token (nama warna), bukan kode hex mentah.", "H"),
    ("src/app/page.tsx", "Beranda: pengumuman, dokumen peraturan, ringkasan pengaduan.", "A"),
    ("src/app/error.tsx, not-found.tsx, loading.tsx", "Halaman galat, halaman tidak ditemukan, dan layar memuat umum.", "A"),
    ("src/app/kamar/page.tsx", "Halaman Kamar: tagihan, kalkulator sewa, riwayat pembayaran, WiFi, pengajuan checkout.", "A"),
    ("src/app/kamar/actions.ts", "Aksi unggah bukti pembayaran.", "H"),
    ("src/app/kamar/layout.tsx", "Memasang gerbang izin notifikasi untuk halaman Kamar.", "T"),
    ("src/app/kamar/riwayat/page.tsx", "Riwayat pembayaran lengkap.", "A"),
    ("src/app/pengaduan/page.tsx", "Daftar pengaduan dan masukan milik penghuni.", "A"),
    ("src/app/pengaduan/baru/page.tsx", "Halaman membuat pengaduan atau masukan baru.", "A"),
    ("src/app/pengaduan/[id]/page.tsx", "Detail satu pengaduan beserta progresnya.", "A"),
    ("src/app/pengaduan/actions.ts", "Aksi kirim dan batalkan pengaduan, termasuk penyimpanan masukan anonim.", "T"),
    ("src/app/pengajuan/checkout/page.tsx", "Halaman pengajuan checkout dan statusnya.", "A"),
    ("src/app/pengajuan/checkout/actions.ts", "Aksi ajukan dan batalkan checkout, simpan exit survey.", "T"),
    ("src/app/profil/page.tsx", "Halaman Profil: data akun, kartu notifikasi, tombol keluar.", "A"),
    ("src/app/profil/actions.ts", "Aksi simpan data profil.", "H"),
    ("src/app/profil/akun/[[...rest]]/page.tsx", "Halaman kata sandi dan foto profil (komponen Clerk).", "H"),
    ("src/app/pengumuman/[id]/page.tsx", "Detail satu pengumuman.", "A"),
    ("src/app/pendaftaran/ (page, terkirim, actions)", "Alur pendaftaran penghuni baru dan halaman konfirmasi.", "H"),
    ("src/app/onboarding/ (page, actions)", "Penghuni menautkan akun login ke kamarnya (klaim akun).", "T"),
    ("src/app/masuk/, src/app/daftar/", "Halaman masuk dan daftar akun (komponen Clerk).", "H"),
    ("src/app/feedback/actions.ts", "Aksi kirim feedback bulanan anonim.", "T"),
]))

S += [P("2.2 Titik layanan / API (src/app/api)", "h2"),
      P("Alamat yang dipanggil oleh aplikasi sendiri, oleh Ops, atau oleh jadwal otomatis. Kebanyakan dijaga login atau kunci rahasia.", "kecil"), Spacer(1, 2 * mm)]
S.append(tabel([
    ("api/announcements/route.ts, [id]/route.ts", "Membaca daftar dan detail pengumuman.", "H"),
    ("api/announcements/notify/route.ts", "Dipanggil Ops untuk mengirim push pengumuman. Dijaga OPS_SHARED_SECRET.", "T"),
    ("api/push/subscribe/route.ts", "Menyimpan langganan notifikasi perangkat penghuni.", "T"),
    ("api/push/lot/route.ts", "Satu kelompok kecil pengiriman push; hanya dipanggil Worker sendiri.", "T"),
    ("api/cron/harian/route.ts", "Menjalankan semua tugas terjadwal (pengingat tagihan, sinkron status pengaduan).", "T"),
    ("api/berkas/[nama]/route.ts, api/dokumen/[nama]/route.ts", "Menyajikan berkas penghuni dan dokumen internal setelah cek sesi.", "T"),
    ("api/kontrak/route.ts", "Menyajikan kontrak sewa bagi calon penghuni.", "H"),
    ("api/board/recent-updates/route.ts, api/rules/route.ts", "Penanda pembaruan papan informasi dan daftar peraturan.", "H"),
    ("api/dashboard/route.ts, api/requests/route.ts", "Data dasbor dan daftar pengaduan penghuni yang sedang masuk.", "H"),
]))

S += [P("2.3 Komponen (src/components)", "h2"),
      P("Potongan tampilan yang dipakai ulang di banyak halaman.", "kecil"), Spacer(1, 2 * mm)]
S.append(tabel([
    ("app-shell.tsx, bottom-nav.tsx, auth-header.tsx", "Kerangka halaman, menu bawah (HP) dan samping (desktop) dengan pil aktif yang meluncur, kepala akun.", "H"),
    ("background-beranda.tsx, page-transition.tsx, motion-provider.tsx", "Latar Beranda dan animasi perpindahan halaman.", "A"),
    ("gerbang-push.tsx, pembungkus-gerbang.tsx", "Layar izin notifikasi yang mengunci halaman penghuni.", "T"),
    ("notification-opt-in.tsx, pengaturan-notifikasi.tsx, install-prompt.tsx", "Ajakan mengaktifkan notifikasi, kartu status notifikasi, ajakan memasang aplikasi.", "H"),
    ("service-worker-registrar.tsx, update-watcher.tsx", "Mendaftarkan service worker dan mendeteksi pembaruan papan informasi.", "T"),
    ("form-pengaduan.tsx, form-pengajuan-checkout.tsx, form-pendaftaran.tsx, form-profil.tsx, onboarding-form.tsx", "Formulir. Kolom dan validasi tampilan ada di sini; aturan sebenarnya ada di actions.ts.", "H"),
    ("kartu-feedback-rutin.tsx, exit-survey-fields.tsx, rating-input.tsx, kalimat-anonim.tsx", "Feedback bulanan, kolom exit survey, input bintang, kalimat anonimitas.", "H"),
    ("detail-tagihan.tsx, kalkulator-sewa.tsx, riwayat-pembayaran-soon.tsx, sewa-berakhir.tsx, upload-bukti.tsx", "Isi halaman Kamar: rincian tagihan, kalkulator, riwayat, peringatan sewa berakhir, unggah bukti.", "H"),
    ("wifi-card.tsx", "Kartu nama dan kata sandi WiFi kamar.", "A"),
    ("status-pengaduan.tsx, status-pengajuan-badge.tsx, pengaduan-progress.tsx, badge-baru.tsx", "Lencana dan garis progres status.", "A"),
    ("tombol-batal-pengaduan.tsx, tombol-batal-pengajuan.tsx, tombol-keluar.tsx", "Tombol pembatalan (dengan konfirmasi) dan keluar.", "A"),
    ("akordion-dokumen.tsx, empty-state.tsx, segera-hadir.tsx, gerbang-pendaftaran.tsx", "Daftar dokumen lipat, tampilan kosong, penanda fitur belum ada, layar sambutan pendaftaran.", "A"),
    ("ui/ (angka-naik, flow-button, stepper, skeleton, stagger, glass-calendar, ...)", "Komponen tampilan generik dan animasi. Beberapa porting dari 21st.dev; ubah dengan hati-hati.", "H"),
]))

S += [P("2.4 Logika bisnis (src/lib)", "h2"),
      P("Fungsi yang membaca database dan menentukan aturan. Halaman memanggil file-file ini.", "kecil"), Spacer(1, 2 * mm)]
S.append(tabel([
    ("tenant.ts", "Satu-satunya penentu status penghuni, ditambah pembaca tagihan dan bukti. Jangan buat kriteria status di tempat lain.", "T"),
    ("guard.ts, role.ts, middleware.ts (di src/)", "Proteksi halaman, peran pengelola, dan pengalihan tamu ke halaman masuk.", "T"),
    ("push.ts, push-klien.ts, gerbang-push.ts", "Kirim push (server), pendaftaran perangkat (peramban), dan aturan layar gerbang.", "T"),
    ("jobs.ts", "Tugas terjadwal: pengingat jatuh tempo dan sinkron status pengaduan.", "T"),
    ("kategori.ts, request.ts, anonim.ts", "Kategori dan status pengaduan, pembaca daftar pengaduan, kode samaran masukan anonim.", "T"),
    ("pengajuan.ts, feedback-rutin.ts, exit-survey.ts", "Data pengajuan checkout, status feedback bulanan, daftar pertanyaan exit survey.", "H"),
    ("board.ts, dokumen.ts, kontrak.ts", "Papan informasi, daftar dokumen Beranda, nama berkas kontrak.", "H"),
    ("storage.ts, r2.ts, drive-pdf.ts, google.ts, kompres-gambar.ts", "Validasi dan penyimpanan berkas (R2/Drive), kompres foto di peramban.", "T"),
    ("rate-limit.ts, ip.ts, cron-auth.ts", "Pembatas percobaan, pembaca IP klien, dan pencocok kunci rahasia.", "T"),
    ("telegram.ts, email.ts, phone.ts", "Kirim pesan Telegram ke pengelola, penyeragam email dan nomor HP.", "H"),
    ("format.ts, waktu.ts, buku-baru.ts, cek-skema.ts", "Format tanggal, jam WIB, saklar BUKU_BARU, pemeriksa selisih skema database.", "H"),
]))

S += [P("2.5 Database dan skrip", "h2"), Spacer(1, 1 * mm)]
S.append(tabel([
    ("src/db/schema.ts", "Daftar semua tabel dan kolom yang dibaca aplikasi. Harus sama dengan database sebenarnya.", "T"),
    ("src/db/index.ts, src/db/seed.ts", "Koneksi database dan data awal.", "T"),
    ("db/migrations/*.sql", "Riwayat perubahan database. File lama tidak boleh diubah; buat file baru bernomor berikutnya.", "T"),
    ("scripts/migrasi.mjs, _guard.mjs", "Menjalankan migrasi dan pengaman agar skrip tidak menulis ke database produksi.", "T"),
    ("scripts/cek-skema.ts, cek-data-produksi.mjs", "Pemeriksa baca-saja: selisih skema dan kecocokan data.", "A"),
    ("scripts/seed-uji.mjs, setup-replika.mjs, dummy-anindya.mjs", "Membangun database uji lokal.", "H"),
    ("scripts/smoke-*.mjs, uji-drive.mjs", "Uji asap alur utama dan akses Google Drive.", "A"),
    ("scripts/reset-klaim.ts", "Memutus tautan akun satu kamar. Menulis ke database.", "T"),
    ("scripts/generate-icons.mjs", "Membuat ikon aplikasi.", "A"),
]))

S += [P("2.6 Konfigurasi, deploy, dan tes", "h2"), Spacer(1, 1 * mm)]
S.append(tabel([
    (".env.example", "Daftar nama variabel yang dibutuhkan (tanpa nilai). Nilai asli ada di .env (jangan dibagikan).", "A"),
    ("wrangler.jsonc, open-next.config.ts, next.config.ts", "Pengaturan Cloudflare Workers dan Next.js. Salah di sini bisa membuat aplikasi tidak naik.", "T"),
    ("cron-worker/ (src/index.ts, wrangler.toml)", "Worker terpisah yang memicu cron tiap 15 menit.", "T"),
    (".github/workflows/ (ci, deploy, cek-skema)", "Tes otomatis, deploy ke Cloudflare, dan cek selisih skema mingguan.", "T"),
    ("package.json, eslint.config.mjs, tsconfig.json, vitest.config.ts", "Dependensi, aturan lint, pengaturan TypeScript dan tes.", "H"),
    ("tests/*.test.ts", "Tes otomatis. Setelah mengubah perilaku, perbarui atau tambah tes di sini.", "A"),
    ("README.md, docs/", "Dokumentasi proyek, desain, dan rencana kerja.", "A"),
]))
S.append(PageBreak())

# ---------- ATURAN AMAN
S += [P("3. Aturan aman sebelum mengedit", "h1"),
      kotak("Jangan diubah tanpa tinjauan",
            "<font name='Mono'>src/db/schema.ts</font>, <font name='Mono'>db/migrations/</font>, <font name='Mono'>src/lib/tenant.ts</font>, <font name='Mono'>src/middleware.ts</font>, "
            "<font name='Mono'>src/lib/push.ts</font>, <font name='Mono'>src/lib/jobs.ts</font>, <font name='Mono'>wrangler.jsonc</font>, <font name='Mono'>.github/workflows/</font>, dan semua <font name='Mono'>actions.ts</font>. "
            "Kesalahan di sini bisa mengunci penghuni, merusak data, atau mengirim notifikasi ganda.", MERAH),
      Spacer(1, 4 * mm),
      kotak("Perubahan database punya dua langkah",
            "Ubah <font name='Mono'>schema.ts</font> <b>dan</b> buat file migrasi baru. Migrasi dijalankan terhadap salinan lebih dulu, dengan cadangan, sebelum produksi. "
            "Tanpa kolom di database, halaman yang membacanya akan galat.", KUNING),
      Spacer(1, 4 * mm),
      kotak("Rahasia dan variabel",
            "Variabel seperti <font name='Mono'>GERBANG_PUSH</font> dan <font name='Mono'>PUSH_PER_LOT</font> diatur di dashboard Cloudflare, bukan di file. "
            "Nilai rahasia (<font name='Mono'>CRON_SECRET</font>, <font name='Mono'>OPS_SHARED_SECRET</font>, <font name='Mono'>ANONIM_SECRET</font>, kunci VAPID) tidak boleh masuk ke Git.", KUNING),
      Spacer(1, 4 * mm),
      kotak("Dua aplikasi, satu database",
            "Teman Rara dan Ops memakai database yang sama. Mengubah nama atau arti kolom di satu sisi bisa merusak sisi lain. Cek dulu siapa lagi yang memakai kolom itu.", KUNING),
      P("4. Checklist setelah mengedit", "h1"),
      tabel([
          ("1. Buat cabang baru", "Jangan mengedit langsung di master. Contoh: git checkout -b fix/judul-perubahan.", "A"),
          ("2. Jalankan tes", "npm test  (harus hijau semua).", "A"),
          ("3. Cek tipe dan lint", "npm run typecheck  lalu  npm run lint.", "A"),
          ("4. Lihat di layar", "Hanya dengan database uji lokal, bukan .env produksi. Error \"no such column\" berarti database uji belum dimigrasi (lihat db/migrations/).", "H"),
          ("5. Commit dengan pesan jelas", "Satu perubahan, satu commit. Tanpa basa-basi.", "A"),
          ("6. Gabung ke master dan push", "Push master = deploy otomatis ke penghuni. Lakukan hanya bila siap dan sudah disetujui.", "T"),
          ("7. Pantau setelah deploy", "Buka aplikasi, cek halaman yang diubah, dan lihat Actions di GitHub bahwa deploy sukses.", "H"),
      ], lebar=(52, 96, 22), kepala=("Langkah", "Isi", "Risiko"), mono=False),
      Spacer(1, 4 * mm),
      P("Bila ragu soal file mana atau dampaknya, tanyakan dulu sebelum mengedit. Satu pertanyaan lebih murah daripada satu perbaikan di produksi.", "kecil")]

doc.build(S)
print("ok", OUT)
