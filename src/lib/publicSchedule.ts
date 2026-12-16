import "server-only";

import { adminDb } from "./firebaseAdmin";
import {
  normProdiList,
  normDosenList,
  normRuanganList,
  normMkList,
  normKelasList,
  type Doc,
} from "./normalize";
import { MENIT_PER_SKS } from "./config";

// Data jadwal untuk halaman PUBLIK (tanpa login).
//
// Diambil di server memakai Admin SDK — Firestore security rules tetap
// tertutup rapat, dan pengunjung tidak pernah punya akses langsung ke basis
// data. Hanya field di bawah ini yang dikirim ke browser; data pribadi
// (NIDN dosen, email/akun pengguna, jejak audit override) tidak ikut.

export interface PublicProdi {
  id: string;
  kode: string;
  nama: string;
  color: string;
  bg: string;
}
export interface PublicDosen {
  id: string;
  nama: string;
}
export interface PublicRuangan {
  id: string;
  kode: string;
  nama: string;
  gedung: string;
}
export interface PublicKelas {
  id: string;
  nama: string;
  prodiId: string;
  sem: number;
}
export interface PublicSesi {
  id: string;
  hari: number;
  jamMulai: number;
  jamSelesai: number;
  mkKode: string;
  mkNama: string;
  sks: number;
  kelasId: string;
  kelasNama: string;
  dosenIds: string[];
  dosenNama: string[];
  mode: "offline" | "online" | "hybrid";
  ruanganId: string | null;
  ruanganKode: string | null;
  prodiId: string;
}
export interface PublicSchedule {
  periodeNama: string;
  prodi: PublicProdi[];
  dosen: PublicDosen[];
  ruangan: PublicRuangan[];
  kelas: PublicKelas[];
  sesi: PublicSesi[];
}

const snapDocs = (s: FirebaseFirestore.QuerySnapshot): Doc[] =>
  s.docs.map((d) => ({ id: d.id, ...d.data() })) as Doc[];

/**
 * Ambil jadwal periode aktif untuk konsumsi publik.
 * Mengembalikan null bila belum ada periode aktif.
 */
export async function getPublicSchedule(): Promise<PublicSchedule | null> {
  const db = adminDb();

  const periodeSnap = await db
    .collection("periode")
    .where("aktif", "==", true)
    .limit(1)
    .get();
  if (periodeSnap.empty) return null;
  const periodeDoc = periodeSnap.docs[0];
  const periodeNama = String(periodeDoc.data().nama ?? "");

  const [prodiS, dosenS, ruanganS, mkS, kelasS, jadwalS] = await Promise.all([
    db.collection("prodi").get(),
    db.collection("dosen").get(),
    db.collection("ruangan").get(),
    db.collection("mataKuliah").get(),
    db.collection("kelas").get(),
    db.collection("jadwal").where("periodeId", "==", periodeDoc.id).get(),
  ]);

  const prodi = normProdiList(snapDocs(prodiS));
  const dosen = normDosenList(snapDocs(dosenS));
  const ruangan = normRuanganList(snapDocs(ruanganS));
  const mk = normMkList(snapDocs(mkS));
  const kelas = normKelasList(snapDocs(kelasS));

  const mkById = new Map(mk.map((m) => [m.id, m]));
  const kelasById = new Map(kelas.map((k) => [k.id, k]));
  const dosenById = new Map(dosen.map((d) => [d.id, d]));
  const ruanganById = new Map(ruangan.map((r) => [r.id, r]));

  // Doc id dosen berasal dari NIDN (lihat impor master), jadi id asli tidak
  // boleh ikut ke browser. Ganti dengan id semu yang hanya berlaku di halaman
  // ini — cukup untuk memfilter, tanpa membocorkan nomor induk dosen.
  const idSemu = new Map(dosen.map((d, i) => [d.id, `d${i}`]));
  const samarkan = (id: string) => idSemu.get(id) ?? "d?";

  const dosenTerpakai = new Set<string>(); // id ASLI, untuk menyaring daftar
  const sesi: PublicSesi[] = [];
  for (const d of jadwalS.docs) {
    const j = d.data() as Record<string, unknown>;
    const mkId = String(j.mkId ?? j.mataKuliahId ?? "");
    const m = mkById.get(mkId);
    if (!m) continue; // mata kuliah sudah tidak ada — lewati daripada tampil rusak

    if (Number(j.hari ?? 0) < 1) continue; // belum dijadwalkan — tidak punya waktu
    const kls = kelasById.get(String(j.kelasId ?? ""));
    const jamMulai = Number(j.jamMulai ?? 0);
    const dosenIds = Array.isArray(j.dosenIds) ? (j.dosenIds as string[]) : [];
    dosenIds.forEach((id) => dosenTerpakai.add(id));
    const ruanganId = (j.ruanganId as string) ?? null;

    sesi.push({
      id: d.id,
      hari: Number(j.hari ?? 0),
      jamMulai,
      jamSelesai: Number(j.jamSelesai ?? jamMulai + m.sks * MENIT_PER_SKS),
      mkKode: m.kode,
      mkNama: m.nama,
      sks: m.sks,
      kelasId: String(j.kelasId ?? ""),
      kelasNama: kls?.nama ?? "—",
      dosenIds: dosenIds.map(samarkan),
      dosenNama: dosenIds.map((id) => dosenById.get(id)?.nama ?? "—"),
      mode: j.mode === "online" || j.mode === "hybrid" ? j.mode : "offline",
      ruanganId,
      ruanganKode: ruanganId ? ruanganById.get(ruanganId)?.kode ?? null : null,
      // Kepemilikan ikut prodi kelas — mata kuliah umum dipakai lintas prodi.
      prodiId: kls?.prodiId || m.prodiIds[0] || "",
    });
  }
  sesi.sort((a, b) => a.hari - b.hari || a.jamMulai - b.jamMulai);

  // Hanya kirim entitas yang benar-benar dipakai/aktif — payload lebih ramping
  // dan daftar pilihan tidak dipenuhi data nonaktif.
  const ruanganTerpakai = new Set(sesi.map((s) => s.ruanganId).filter(Boolean));

  return {
    periodeNama,
    prodi: prodi
      .filter((p) => p.aktif !== false)
      .map((p) => ({ id: p.id, kode: p.kode, nama: p.nama, color: p.color, bg: p.bg })),
    // NIDN sengaja tidak disertakan — termasuk lewat doc id (lihat samarkan()).
    dosen: dosen
      .filter((d) => d.aktif !== false || dosenTerpakai.has(d.id))
      .map((d) => ({ id: samarkan(d.id), nama: d.nama })),
    ruangan: ruangan
      .filter((r) => r.aktif !== false || ruanganTerpakai.has(r.id))
      .map((r) => ({ id: r.id, kode: r.kode, nama: r.nama, gedung: r.gedung })),
    kelas: kelas
      .filter((k) => k.aktif !== false)
      .map((k) => ({ id: k.id, nama: k.nama, prodiId: k.prodiId, sem: k.sem })),
    sesi,
  };
}
