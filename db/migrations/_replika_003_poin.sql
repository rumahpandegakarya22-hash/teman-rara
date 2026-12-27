-- Tabel poin pelanggaran milik Ops (kost-tiga-dara/db/schema/033, 040, 041).
-- Hanya untuk replika lokal/test; produksi sudah punya. audit_log ada di _replika_001.
CREATE TABLE IF NOT EXISTS pelanggaran_peraturan (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  tanggal               TEXT NOT NULL,
  id_penghuni           TEXT NOT NULL REFERENCES occupancy_history (id_penghuni),
  jenis                 TEXT NOT NULL,
  deskripsi             TEXT NOT NULL,
  tindakan              TEXT,
  dicatat_oleh          TEXT,
  created_at            TEXT DEFAULT (CURRENT_TIMESTAMP),
  aturan_id             INTEGER,
  kode                  TEXT,
  poin                  INTEGER,
  poin_eskalasi         INTEGER,
  jendela_eskalasi_hari INTEGER,
  jumlah_satuan         INTEGER,
  denda_satuan          INTEGER,
  masa_hangus_hari      INTEGER,
  hari_bersih           INTEGER,
  poin_turun            INTEGER,
  jam                   TEXT,
  area                  TEXT,
  bukti_url             TEXT,
  saksi                 TEXT,
  diberitahu_pada       TEXT,
  keberatan_pada        TEXT,
  keberatan_alasan      TEXT,
  status                TEXT,
  diputus_oleh          TEXT,
  diputus_pada          TEXT,
  void_pada             TEXT,
  void_oleh             TEXT,
  void_alasan           TEXT,
  surat_langsung        INTEGER,
  berlaku_pada          TEXT,
  tangga_salinan        TEXT
);
CREATE INDEX IF NOT EXISTS idx_pelanggaran_tanggal ON pelanggaran_peraturan (tanggal);

CREATE TABLE IF NOT EXISTS sanksi_penghuni (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  id_penghuni    TEXT NOT NULL REFERENCES occupancy_history (id_penghuni),
  pelanggaran_id INTEGER NOT NULL REFERENCES pelanggaran_peraturan (id),
  jenis          TEXT NOT NULL CHECK (jenis IN ('tangga', 'langsung', 'satuan')),
  ambang         INTEGER NOT NULL DEFAULT 0,
  nama           TEXT NOT NULL,
  denda          INTEGER NOT NULL DEFAULT 0,
  jatuh_tempo    TEXT,
  status         TEXT NOT NULL DEFAULT 'belum_dilaksanakan' CHECK (status IN ('belum_dilaksanakan', 'selesai', 'dibatalkan')),
  dibayar_pada   TEXT,
  jurnal_id      INTEGER,
  dipertahankan  INTEGER NOT NULL DEFAULT 0,
  UNIQUE (pelanggaran_id, jenis, ambang)
);
CREATE INDEX IF NOT EXISTS idx_sanksi_penghuni ON sanksi_penghuni (id_penghuni, status);
