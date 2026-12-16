import type { Jenjang } from "./types";

// Kenaikan semester kelas/rombel saat periode berganti.
//
// Identitas kelas yang stabil adalah ANGKATAN; semester hanyalah posisi
// angkatan itu pada periode berjalan. Jadi naik semester = sem + 1,
// ditambah penyesuaian nama karena nomor semester ikut ditulis di nama.

/** Lama studi normal, dipakai menentukan kapan satu angkatan lulus. */
export const SEM_MAKS: Record<Jenjang, number> = { S1: 8, S2: 4 };

/**
 * Nama rombel untuk semester berikutnya.
 *
 * Nomor semester tertanam di nama, tapi posisinya berbeda tiap prodi:
 * "K3-1A1" (setelah kode), "1A" (di depan), "S2KM-1" (di belakang).
 * Awalan kode prodi sengaja dilewati lebih dulu — tanpa itu "S2KM-2"
 * akan berubah jadi "S3KM-2" karena angka di dalam kode prodi ikut
 * tergantikan. Bila polanya tetap tak dikenali, nama dikembalikan apa
 * adanya supaya petugas memperbaikinya sendiri di pratinjau.
 */
export function namaNaikSemester(nama: string, kodeProdi: string, semLama: number): string {
  const lama = String(semLama);
  const awal = nama.toUpperCase().startsWith(kodeProdi.toUpperCase()) ? kodeProdi.length : 0;
  const idx = nama.indexOf(lama, awal);
  if (idx === -1) return nama;
  return nama.slice(0, idx) + String(semLama + 1) + nama.slice(idx + lama.length);
}

/** Satu baris pratinjau kenaikan. */
export interface UsulanKenaikan {
  id: string;
  nama: string;
  angkatan: number | null;
  semLama: number;
  semBaru: number;
  namaBaru: string;
  /** Angkatan ini melewati batas lama studi — tidak naik lagi. */
  lulus: boolean;
  /** Jumlah entri jadwal yang menunjuk kelas ini, SELURUH periode. */
  entri: number;
}

/** Tindakan yang dipilih untuk satu baris. */
export type AksiKenaikan = "naik" | "nonaktif" | "hapus";

/**
 * Menghapus kelas yang masih dipakai entri jadwal akan membuat jadwal
 * periode lama kehilangan nama kelasnya. Karena itu hapus permanen hanya
 * ditawarkan untuk kelas lulus yang tidak dipakai entri mana pun;
 * selebihnya cukup dinonaktifkan — efeknya sama di semua daftar pilihan,
 * tapi riwayatnya utuh.
 */
export function bolehHapusPermanen(u: UsulanKenaikan): boolean {
  return u.lulus && u.entri === 0;
}

/** Tindakan bawaan: naik, atau nonaktif bila sudah lulus. */
export function aksiBawaan(u: UsulanKenaikan): AksiKenaikan {
  return u.lulus ? "nonaktif" : "naik";
}
