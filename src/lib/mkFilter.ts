import type { Catalog } from "./catalog";
import { sudahDijadwalkan } from "./catalog";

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
 * Himpunan id mata kuliah yang SUDAH punya entri jadwal untuk kelas tsb.
 * Dipakai menandai daftar pilihan supaya petugas tahu sebelum memilih —
 * penegakan sebenarnya ada di validasi C4 (lihat validation.ts).
 *
 * @param kecualiId entri yang sedang diedit, jangan dihitung sebagai kembaran
 */
export function mkTerjadwalUntukKelas(
  jadwal: { id: string; mkId: string; kelasId: string; hari: number }[],
  kelasId: string,
  kecualiId?: string | null
): Set<string> {
  const s = new Set<string>();
  if (!kelasId) return s;
  for (const j of jadwal) {
    // Entri perencanaan (hari = 0) BUKAN "sudah dijadwalkan" — justru entri
    // itulah yang sedang dicarikan jam. Menandainya di sini dulu membuat
    // Cari Slot Kosong menolak mencarikan slot untuk rencana yang baru dibuat.
    if (j.kelasId === kelasId && j.id !== kecualiId && sudahDijadwalkan(j)) {
      s.add(j.mkId);
    }
  }
  return s;
}

/**
 * Entri yang sudah punya pengampu tapi belum punya jam untuk pasangan
 * mata kuliah + kelas ini. Inilah entri yang perlu *diisi* jamnya, bukan
 * dianggap duplikat.
 */
export function entriRencanaUntuk<T extends { mkId: string; kelasId: string; hari: number }>(
  jadwal: T[],
  mkId: string,
  kelasId: string
): T | undefined {
  if (!mkId || !kelasId) return undefined;
  return jadwal.find(
    (j) => j.mkId === mkId && j.kelasId === kelasId && !sudahDijadwalkan(j)
  );
}

/**
 * Mata kuliah pada prodi + semester terpilih.
 * Data nonaktif disembunyikan, kecuali `keepId` (yang sedang terpilih) agar
 * entri jadwal lama tetap utuh saat diedit.
 *
 * @param sudahTerjadwal id mata kuliah yang sudah dijadwalkan untuk kelas
 *   terpilih — ditandai pada label, bukan disembunyikan, supaya petugas tidak
 *   bingung mencari mata kuliah yang "hilang" dari daftar.
 */
export function mkOptionsFor(
  catalog: Catalog,
  prodiId: string,
  sem: SemFilter,
  keepId?: string,
  sudahTerjadwal?: Set<string>
) {
  return catalog.mk
    .filter((m) => m.prodiIds.includes(prodiId))
    .filter((m) => sem === "" || m.sem === sem)
    .filter((m) => m.aktif !== false || m.id === keepId)
    .map((m) => ({
      value: m.id,
      label: `${m.kode} · ${m.nama} (${m.sks} SKS)${
        sudahTerjadwal?.has(m.id) ? " — sudah dijadwalkan" : ""
      }`,
    }));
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
