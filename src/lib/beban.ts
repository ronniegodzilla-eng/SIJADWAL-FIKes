import type { Jadwal } from "./types";
import { Catalog, mkById } from "./catalog";

// Perhitungan beban mengajar — satu-satunya sumber angka SKS dosen,
// dipakai bersama Rekap Beban Dosen, Perencanaan Dosen, dan ekspor PDF
// supaya ketiganya tidak mungkin menampilkan angka yang berbeda.

export interface BebanDosen {
  id: string;
  nama: string;
  nidn: string;
  /**
   * SKS resmi: tiap entri dibagi rata antar anggota tim teaching
   * (lihat sksEff di catalog.ts). Inilah yang dibandingkan dengan batas.
   */
  dibagi: number;
  /**
   * SKS seandainya dosen ini mengampu sendirian semua kelas yang sama.
   * Dipakai saat merencanakan: memperlihatkan berapa beban yang hilang
   * berkat tim teaching, jadi ketahuan kapan tim memang diperlukan.
   */
  sendiri: number;
  /** Jumlah entri (kelas) yang diampu, terjadwal maupun belum. */
  entri: number;
  /** SKS `dibagi`, dipecah per prodi. */
  perProdi: Record<string, number>;
}

/**
 * Beban seluruh dosen aktif. Entri perencanaan (belum punya jam) ikut
 * dihitung — bebannya tetap nyata bagi dosen yang bersangkutan.
 */
export function hitungBeban(cat: Catalog, jadwal: Jadwal[]): BebanDosen[] {
  const peta = new Map<string, BebanDosen>(
    cat.dosen.map((d) => [
      d.id,
      { id: d.id, nama: d.nama, nidn: d.nidn, dibagi: 0, sendiri: 0, entri: 0, perProdi: {} },
    ])
  );

  for (const j of jadwal) {
    const sks = mkById(cat, j.mkId)?.sks ?? 0;
    for (const id of j.dosenIds) {
      const b = peta.get(id);
      if (!b) continue; // dosen sudah dihapus dari master data
      b.dibagi += j.sksEff;
      b.sendiri += sks;
      b.entri += 1;
      b.perProdi[j.prodiId] = (b.perProdi[j.prodiId] ?? 0) + j.sksEff;
    }
  }

  return [...peta.values()].sort((a, b) => b.dibagi - a.dibagi);
}
