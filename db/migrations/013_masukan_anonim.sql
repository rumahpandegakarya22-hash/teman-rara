-- Masukan anonim. WITHOUT ROWID: urutan simpan tidak bisa dijajarkan antar tabel.
-- Jalankan sekali, lewat scripts/migrasi.mjs (dibungkus transaksi).

-- Jangan tambahkan kolom identitas atau waktu presisi.
CREATE TABLE tr_masukan_anonim (
  id               TEXT PRIMARY KEY,
  kode_samaran     TEXT NOT NULL,
  jenis            TEXT NOT NULL CHECK (jenis IN ('Komplain','Saran','Kritik')),
  category         TEXT NOT NULL CHECK (category IN ('Internet', 'Listrik', 'Air', 'AC', 'kebersihan', 'Keamanan', 'Fasilitas', 'Pelayanan', 'Lainnya')),
  kelompok         TEXT,
  subkategori      TEXT NOT NULL,
  kategori_lainnya TEXT,
  judul            TEXT NOT NULL,
  isi              TEXT NOT NULL,
  periode          TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'Menunggu',
  response_note    TEXT,
  responded_by     TEXT,
  responded_at     TEXT
) WITHOUT ROWID;

-- Hanya mencegah isian ganda. Sengaja tanpa penghubung ke tr_feedback_anonim.
CREATE TABLE tr_feedback_partisipasi (
  id_penghuni TEXT NOT NULL REFERENCES occupancy_history(id_penghuni),
  periode     TEXT NOT NULL,
  PRIMARY KEY (id_penghuni, periode)
) WITHOUT ROWID;

CREATE TABLE tr_feedback_anonim (
  id       TEXT PRIMARY KEY,
  periode  TEXT NOT NULL,
  rating   INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  komentar TEXT
) WITHOUT ROWID;

CREATE TABLE tr_exit_survey_baru (
  id                    TEXT PRIMARY KEY,
  periode               TEXT NOT NULL,

  rating_kebersihan_umum INTEGER NOT NULL CHECK (rating_kebersihan_umum BETWEEN 1 AND 5),
  rating_furniture       INTEGER NOT NULL CHECK (rating_furniture BETWEEN 1 AND 5),
  rating_air             INTEGER NOT NULL CHECK (rating_air BETWEEN 1 AND 5),
  rating_wifi            INTEGER NOT NULL CHECK (rating_wifi BETWEEN 1 AND 5),
  rating_keamanan        INTEGER NOT NULL CHECK (rating_keamanan BETWEEN 1 AND 5),
  rating_bangunan        INTEGER NOT NULL CHECK (rating_bangunan BETWEEN 1 AND 5),
  masukan_fasilitas      TEXT NOT NULL,

  rating_keramahan       INTEGER NOT NULL CHECK (rating_keramahan BETWEEN 1 AND 5),
  rating_respon          INTEGER NOT NULL CHECK (rating_respon BETWEEN 1 AND 5),
  rating_aturan_jelas    INTEGER NOT NULL CHECK (rating_aturan_jelas BETWEEN 1 AND 5),
  rating_aturan_relevan  INTEGER NOT NULL CHECK (rating_aturan_relevan BETWEEN 1 AND 5),
  rating_pembayaran      INTEGER NOT NULL CHECK (rating_pembayaran BETWEEN 1 AND 5),
  masukan_pengelola      TEXT NOT NULL,

  puas                   INTEGER NOT NULL CHECK (puas IN (0, 1)),
  rekomendasi            INTEGER NOT NULL CHECK (rekomendasi IN (0, 1)),
  disukai                TEXT NOT NULL,
  tidak_disukai          TEXT NOT NULL
) WITHOUT ROWID;

INSERT INTO tr_exit_survey_baru (
  id, periode,
  rating_kebersihan_umum, rating_furniture, rating_air, rating_wifi, rating_keamanan, rating_bangunan, masukan_fasilitas,
  rating_keramahan, rating_respon, rating_aturan_jelas, rating_aturan_relevan, rating_pembayaran, masukan_pengelola,
  puas, rekomendasi, disukai, tidak_disukai
)
SELECT
  id, periode,
  rating_kebersihan_umum, rating_furniture, rating_air, rating_wifi, rating_keamanan, rating_bangunan, masukan_fasilitas,
  rating_keramahan, rating_respon, rating_aturan_jelas, rating_aturan_relevan, rating_pembayaran, masukan_pengelola,
  puas, rekomendasi, disukai, tidak_disukai
FROM tr_exit_survey;

DROP TABLE tr_exit_survey;

ALTER TABLE tr_exit_survey_baru RENAME TO tr_exit_survey;

ALTER TABLE tenant_complain ADD COLUMN kelompok TEXT;
ALTER TABLE tenant_complain ADD COLUMN subkategori TEXT;
ALTER TABLE tenant_complain ADD COLUMN kategori_lainnya TEXT;
