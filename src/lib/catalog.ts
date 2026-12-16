import type {
  Prodi,
  Dosen,
  Ruangan,
  MataKuliah,
  Kelas,
  Jadwal,
  JadwalRaw,
  Mode,
} from "./types";
import { MENIT_PER_SKS } from "./config";

/** Kumpulan master data + helper lookup. */
export interface Catalog {
  prodi: Prodi[];
  dosen: Dosen[];
  ruangan: Ruangan[];
  mk: MataKuliah[];
  kelas: Kelas[];
}

export function mkById(cat: Catalog, id: string | null | undefined) {
  return cat.mk.find((m) => m.id === id);
}
export function kelasById(cat: Catalog, id: string | null | undefined) {
  return cat.kelas.find((k) => k.id === id);
}
export function dosenById(cat: Catalog, id: string | null | undefined) {
  return cat.dosen.find((d) => d.id === id);
}
export function ruanganById(cat: Catalog, id: string | null | undefined) {
  return cat.ruangan.find((r) => r.id === id);
}
export function prodiById(cat: Catalog, id: string | null | undefined) {
  return cat.prodi.find((p) => p.id === id);
}

/**
 * Entri sudah punya hari & jam. Entri perencanaan (hari = 0) sudah punya
 * dosen sehingga ikut dihitung di beban SKS, tapi belum bisa muncul di
 * grid, ekspor, maupun halaman publik karena tidak punya posisi waktu.
 */
export const sudahDijadwalkan = (j: { hari: number }): boolean => j.hari >= 1;

/**
 * Mode yang tidak memakai ruangan fisik — online maupun hybrid.
 * Dipakai sebagai ganti perbandingan `mode === "online"` supaya hybrid
 * otomatis ikut berperilaku sama di seluruh aplikasi.
 */
export const tanpaRuangan = (mode: Mode): boolean => mode !== "offline";

/** Label kolom ruangan: kode ruangan, atau nama mode bila tanpa ruangan. */
export function labelRuangan(
  cat: Catalog,
  j: { mode: Mode; ruanganId: string | null },
  kosong = "-"
): string {
  if (tanpaRuangan(j.mode)) return j.mode.toUpperCase();
  return ruanganById(cat, j.ruanganId)?.kode ?? kosong;
}

/** Nama dosen ringkas (buang gelar setelah koma). */
export function dosenShort(cat: Catalog, id: string): string {
  const d = dosenById(cat, id);
  if (!d) return "";
  return d.nama.split(",")[0];
}

/** Nama dosen ringkas tanpa prefiks gelar depan (Dr./Prof.) untuk blok grid. */
export function dosenGridLabel(cat: Catalog, id: string): string {
  return dosenShort(cat, id).replace(/^(Dr\.|Prof\. dr\.|Prof\.)\s*/, "");
}

/**
 * Perkaya entri jadwal (turunan): jamSelesai, sksEff, prodiId.
 * jamSelesai = jamMulai + sks × 50 (PRD F3/F4).
 * sksEff = sks / jumlah dosen, desimal, tidak dibulatkan (PRD F4 catatan W2).
 *
 * prodiId (kepemilikan entri — dipakai filter grid & security rules) diambil
 * dari KELAS, bukan mata kuliah: mata kuliah umum bisa dipakai beberapa prodi,
 * sedangkan satu rombel selalu milik tepat satu prodi. Untuk mata kuliah
 * berprodi tunggal hasilnya sama seperti sebelumnya.
 */
export function enrich(cat: Catalog, j: JadwalRaw): Jadwal {
  const mk = mkById(cat, j.mkId);
  const kls = kelasById(cat, j.kelasId);
  const sks = mk?.sks ?? 0;
  const jamSelesai = j.jamMulai + sks * MENIT_PER_SKS;
  return {
    ...j,
    jamSelesai,
    sksEff: j.dosenIds.length ? sks / j.dosenIds.length : sks,
    prodiId: kls?.prodiId || mk?.prodiIds[0] || "",
  };
}
