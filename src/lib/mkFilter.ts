import type { Catalog } from "./catalog";

// Penyaring daftar mata kuliah & kelas berdasarkan prodi + semester.
// Dipakai bersama oleh Form Jadwal dan Cari Slot Kosong agar perilakunya sama.
//
// Tujuan: mencegah petugas salah memilih mata kuliah / rombel milik prodi lain
// — nama mata kuliah bisa sama persis antar prodi walau kodenya berbeda.

/** "" berarti tidak menyaring semester (semua semester). */
export type SemFilter = number | "";

export function prodiOptionsFor(
  catalog: Catalog,
  isAdmin: boolean,
  myProdi: string | null
) {
  return catalog.prodi
    .filter((x) => isAdmin || x.id === myProdi)
    .map((x) => ({ value: x.id, label: `${x.kode} — ${x.nama}` }));
}

/**
 * Daftar semester yang benar-benar ada pada prodi tersebut — gabungan semester
 * mata kuliah dan kelas, supaya tidak ada semester yang "hilang" dari pilihan.
 */
export function semesterListFor(catalog: Catalog, prodiId: string): number[] {
  const s = new Set<number>();
  catalog.mk
    .filter((m) => m.prodiIds.includes(prodiId) && m.aktif !== false)
    .forEach((m) => s.add(m.sem));
  catalog.kelas
    .filter((k) => k.prodiId === prodiId && k.aktif !== false)
    .forEach((k) => s.add(k.sem));
  return Array.from(s).sort((a, b) => a - b);
}

/**
 * Mata kuliah pada prodi + semester terpilih.
 * Data nonaktif disembunyikan, kecuali `keepId` (yang sedang terpilih) agar
 * entri jadwal lama tetap utuh saat diedit.
 */
export function mkOptionsFor(
  catalog: Catalog,
  prodiId: string,
  sem: SemFilter,
  keepId?: string
) {
  return catalog.mk
    .filter((m) => m.prodiIds.includes(prodiId))
    .filter((m) => sem === "" || m.sem === sem)
    .filter((m) => m.aktif !== false || m.id === keepId)
    .map((m) => ({ value: m.id, label: `${m.kode} · ${m.nama} (${m.sks} SKS)` }));
}

/** Kelas/rombel pada prodi + semester berjalan terpilih. */
export function kelasOptionsFor(
  catalog: Catalog,
  prodiId: string,
  sem: SemFilter,
  keepId?: string
) {
  return catalog.kelas
    .filter((k) => k.prodiId === prodiId)
    .filter((k) => sem === "" || k.sem === sem)
    .filter((k) => k.aktif !== false || k.id === keepId)
    .map((k) => ({ value: k.id, label: k.nama }));
}
