// Aturan bentuk isian, dipakai form (atribut pattern) dan server supaya tidak berbeda.
export const POLA_HP = "(0|\\+?62)[0-9]{8,13}";
export const POLA_NAMA = "[^0-9]+";
export const POLA_NO_KAMAR = "[0-9]{1,4}";
// Mengikuti aturan z.email() di server; type="email" bawaan masih meloloskan "nama@gmail".
export const POLA_EMAIL =
  "(?!\\.)(?!.*\\.\\.)[A-Za-z0-9_'+.\\-]*[A-Za-z0-9_+\\-]@([A-Za-z0-9][A-Za-z0-9\\-]*\\.)+[A-Za-z]{2,}";
// "-" bila tidak membawa kendaraan.
export const POLA_NOPOL = "-|[A-Z]{1,2} ?[0-9]{1,4} ?[A-Z]{0,3}";

export const cocok = (pola: string, nilai: string) => // Flag "v" sama dengan yang dipakai peramban untuk atribut pattern.
new RegExp(`^(?:${pola})$`, "v").test(nilai);

// Membuang karakter yang tidak mungkin benar saat diketik atau ditempel.
export const saringHp = (v: string) => v.replace(/[^0-9+]/g, "");
export const saringAngka = (v: string) => v.replace(/[^0-9]/g, "");
export const saringNama = (v: string) => v.replace(/[0-9]/g, "");
export const saringNopol = (v: string) => v.toUpperCase().replace(/[^A-Z0-9 -]/g, "");

/** Props untuk <input>: nilai disaring langsung di field. */
export const saringSaatDiketik = (saring: (v: string) => string) => ({
  onInput: (e: { currentTarget: { value: string } }) => {
    const bersih = saring(e.currentTarget.value);
    if (bersih !== e.currentTarget.value) e.currentTarget.value = bersih;
  },
});

export const propsEmail = {
  type: "email",
  inputMode: "email",
  pattern: POLA_EMAIL,
  maxLength: 150,
  autoCapitalize: "none",
  spellCheck: false,
  title: "Contoh: nama@gmail.com",
} as const;

export const propsHp = {
  type: "tel",
  inputMode: "tel",
  pattern: POLA_HP,
  maxLength: 16,
  title: "Angka saja, diawali 08 atau 628",
  ...saringSaatDiketik(saringHp),
} as const;
