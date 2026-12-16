-- Guard pengingat jatuh tempo cicilan: satu baris = satu push yang sudah terkirim.
-- Tanggalnya ikut jadi kunci, supaya cicilan berikutnya pada tagihan yang sama diingatkan lagi.
CREATE TABLE IF NOT EXISTS tr_cicilan_reminder_sync (
  tagihan_id  INTEGER NOT NULL,
  jatuh_tempo TEXT NOT NULL,
  offset_hari INTEGER NOT NULL,
  sent_at     TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP),
  PRIMARY KEY (tagihan_id, jatuh_tempo, offset_hari)
);
