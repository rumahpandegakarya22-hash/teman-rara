-- Guard push pelanggaran: satu baris = satu peristiwa yang sudah dikirim.
CREATE TABLE IF NOT EXISTS tr_pelanggaran_sync (
  pelanggaran_id INTEGER NOT NULL,
  peristiwa      TEXT NOT NULL CHECK (peristiwa IN ('baru', 'putusan')),
  created_at     TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (pelanggaran_id, peristiwa)
);
