import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { beforeAll, describe, expect, it } from "vitest";
import { buatDbUji, pecahStatement } from "./helpers/db-uji";

const statementExitSurvey = (file: string) =>
  pecahStatement(readFileSync(path.resolve(__dirname, "../db/migrations", file), "utf8")).filter((s) =>
    s.includes("tr_exit_survey"),
  );

describe("migrasi 013", () => {
  let client: Client;
  beforeAll(async () => {
    ({ client } = await buatDbUji());
  });

  const kolom = async (tabel: string) =>
    (await client.execute(`PRAGMA table_info(${tabel})`)).rows.map((r) => String(r.name));

  it("tabel anonim WITHOUT ROWID", async () => {
    for (const tabel of ["tr_masukan_anonim", "tr_feedback_anonim", "tr_feedback_partisipasi", "tr_exit_survey"]) {
      const { rows } = await client.execute({ sql: "SELECT sql FROM sqlite_master WHERE name = ?", args: [tabel] });
      expect(String(rows[0]?.sql), tabel).toMatch(/WITHOUT ROWID/i);
    }
  });

  it("masukan anonim tanpa kolom identitas", async () => {
    for (const tabel of ["tr_masukan_anonim", "tr_feedback_anonim"]) {
      const nama = await kolom(tabel);
      expect(nama.length, tabel).toBeGreaterThan(0);
      expect(nama.filter((n) => /penghuni|nama|kamar|created|reported/i.test(n)), tabel).toEqual([]);
    }
  });

  // Daftar persis: kolom baru hanya boleh masuk lewat perubahan tes ini.
  it.each([
    [
      "tr_masukan_anonim",
      [
        "id", "kode_samaran", "jenis", "category", "kelompok", "subkategori", "kategori_lainnya",
        "judul", "isi", "periode", "status", "response_note", "responded_by", "responded_at",
      ],
    ],
    ["tr_feedback_anonim", ["id", "periode", "rating", "komentar"]],
  ])("kolom %s persis", async (tabel, daftar) => {
    expect(await kolom(tabel)).toEqual(daftar);
  });

  it("tenant_complain punya tiga kolom baru", async () => {
    expect(await kolom("tenant_complain")).toEqual(
      expect.arrayContaining(["kelompok", "subkategori", "kategori_lainnya"]),
    );
  });

  it("rebuild exit survey menyalin baris", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "teman-rara-013-"));
    process.once("exit", () => rmSync(dir, { recursive: true, force: true }));
    const db = createClient({ url: `file:${path.join(dir, "uji.db").replaceAll("\\", "/")}` });
    for (const sql of statementExitSurvey("012_survey_kontrak.sql")) await db.execute(sql);
    for (const id of ["a", "b"]) {
      await db.execute({
        sql: "INSERT INTO tr_exit_survey VALUES (?, '2026-10', 1,2,3,4,5,1,'f', 2,3,4,5,1,'p', 1,0,'s','t')",
        args: [id],
      });
    }
    const isi = async () => (await db.execute("SELECT * FROM tr_exit_survey ORDER BY id")).rows.map((r) => ({ ...r }));
    const sebelum = await isi();

    const rebuild = statementExitSurvey("013_masukan_anonim.sql");
    for (const sql of rebuild) await db.execute(sql);

    expect(rebuild).toHaveLength(4);
    expect(sebelum.map((r) => r.id)).toEqual(["a", "b"]);
    expect(await isi()).toEqual(sebelum);
  });
});
