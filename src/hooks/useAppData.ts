"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Jadwal,
  JadwalRaw,
  Periode,
  AppUser,
  Prodi,
  Dosen,
  Ruangan,
  MataKuliah,
  Kelas,
  PengaturanFakultas,
} from "@/lib/types";
import { Catalog, enrich } from "@/lib/catalog";
import {
  seedProdi,
  seedDosen,
  seedRuangan,
  seedMataKuliah,
  seedKelas,
  seedPeriode,
  seedUsers,
  seedJadwal,
} from "@/lib/seed";
import {
  normProdiList,
  normDosenList,
  normRuanganList,
  normMkList,
  normKelasList,
  normPeriodeList,
  normPengaturan,
  type Doc,
} from "@/lib/normalize";
import { firebaseEnabled, db, auth } from "@/lib/firebase";

/**
 * Beri tahu server agar halaman publik /jadwal (di-cache) langsung
 * menampilkan perubahan, bukan menunggu revalidasi berkala berikutnya.
 * Best-effort — kegagalan di sini tidak boleh menggagalkan simpan/hapus.
 */
async function beriTahuHalamanPublik() {
  try {
    if (!auth?.currentUser) return;
    const token = await auth.currentUser.getIdToken();
    await fetch("/api/jadwal/revalidate", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // Halaman publik tetap ter-refresh otomatis dalam waktu singkat (lihat revalidate di app/jadwal/page.tsx).
  }
}

/**
 * Sumber data aplikasi. Dua mode:
 *  - Firebase aktif  → jadwal disubscribe dari Firestore (onSnapshot) untuk
 *    periode aktif, sesuai strategi PRD §F4 (muat semua entri, cek di client).
 *    Subscribe hanya setelah pengguna terautentikasi (agar lolos security rules).
 *  - Mode demo       → seluruh data in-memory dari seed.
 * Master data dikelola lokal (cukup untuk CRUD admin & mode demo).
 *
 * @param authed        true bila pengguna sudah login (memicu subscribe Firestore)
 * @param viewPeriodeId periode yang jadwalnya ditampilkan (default: periode aktif)
 */
/** Koleksi master yang harus tiba sebelum aplikasi boleh dipakai. */
const KOLEKSI_MASTER = ["prodi", "dosen", "ruangan", "mataKuliah", "kelas", "periode"];

export function useAppData(authed: boolean, viewPeriodeId?: string | null) {
  // Mode Firebase memulai dengan data KOSONG, bukan seed. Kalau diisi seed,
  // data contoh sempat terlihat lalu hilang saat snapshot tiba — dan yang
  // lebih berbahaya, validasi bentrok sempat berjalan terhadap data semu
  // sehingga entri bisa terlihat "aman" padahal sebenarnya bentrok.
  const demo = !firebaseEnabled;
  const [prodi, setProdi] = useState<Prodi[]>(demo ? seedProdi : []);
  const [dosen, setDosen] = useState<Dosen[]>(demo ? seedDosen : []);
  const [ruangan, setRuangan] = useState<Ruangan[]>(demo ? seedRuangan : []);
  const [mk, setMk] = useState<MataKuliah[]>(demo ? seedMataKuliah : []);
  const [kelas, setKelas] = useState<Kelas[]>(demo ? seedKelas : []);
  const [periode, setPeriode] = useState<Periode[]>(demo ? seedPeriode : []);
  const [users] = useState<AppUser[]>(seedUsers);
  const [pengaturanFakultas, setPengaturanFakultas] = useState<PengaturanFakultas>({
    dekanNama: "",
    dekanNip: "",
  });

  const [masterSiap, setMasterSiap] = useState(demo);
  const [jadwalSiap, setJadwalSiap] = useState(demo);
  const tiba = useRef<Set<string>>(new Set());

  // Subscribe master data dari Firestore setelah login (mode Firebase).
  useEffect(() => {
    if (!firebaseEnabled || !db || !authed) return;
    tiba.current = new Set();
    setMasterSiap(false);
    const unsubs: (() => void)[] = [];
    (async () => {
      const { collection, onSnapshot } = await import("firebase/firestore");
      const tandai = (name: string) => {
        tiba.current.add(name);
        if (KOLEKSI_MASTER.every((n) => tiba.current.has(n))) setMasterSiap(true);
      };
      const sub = (name: string, apply: (docs: Doc[]) => void) => {
        const u = onSnapshot(
          collection(db!, name),
          (snap) => {
            const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() })) as Doc[];
            apply(docs);
            tandai(name);
          },
          (err) => {
            console.error(`Firestore ${name}:`, err.message);
            tandai(name); // jangan menggantung selamanya bila satu koleksi gagal
          }
        );
        unsubs.push(u);
      };
      sub("prodi", (d) => setProdi(normProdiList(d)));
      sub("dosen", (d) => setDosen(normDosenList(d)));
      sub("ruangan", (d) => setRuangan(normRuanganList(d)));
      sub("mataKuliah", (d) => setMk(normMkList(d)));
      sub("kelas", (d) => setKelas(normKelasList(d)));
      sub("periode", (d) => setPeriode(normPeriodeList(d)));
    })();
    return () => unsubs.forEach((u) => u());
  }, [authed]);

  // Pejabat penandatangan (Dekan) — dokumen tunggal, di luar gerbang
  // kesiapan master data karena tidak memengaruhi validasi bentrok.
  useEffect(() => {
    if (!firebaseEnabled || !db || !authed) return;
    let unsub: (() => void) | undefined;
    (async () => {
      const { doc, onSnapshot } = await import("firebase/firestore");
      unsub = onSnapshot(
        doc(db!, "pengaturan", "institusi"),
        (snap) => setPengaturanFakultas(normPengaturan(snap.exists() ? { id: snap.id, ...snap.data() } : undefined)),
        (err) => console.error("Firestore pengaturan:", err.message)
      );
    })();
    return () => unsub?.();
  }, [authed]);

  const catalog: Catalog = useMemo(
    () => ({ prodi, dosen, ruangan, mk, kelas }),
    [prodi, dosen, ruangan, mk, kelas]
  );

  const periodeAktif = useMemo(
    () => periode.find((p) => p.aktif) ?? periode[0],
    [periode]
  );

  // Periode yang jadwalnya ditampilkan (default: aktif).
  const shownPeriodeId = viewPeriodeId || periodeAktif?.id;
  const shownPeriode = useMemo(
    () => periode.find((p) => p.id === shownPeriodeId) ?? periodeAktif,
    [periode, shownPeriodeId, periodeAktif]
  );

  const [rawJadwal, setRawJadwal] = useState<JadwalRaw[]>(demo ? seedJadwal : []);

  // Subscribe Firestore setelah login (agar lolos security rules).
  // Menunggu master siap dulu, karena periode aktif menentukan jadwal mana
  // yang dimuat.
  useEffect(() => {
    if (!firebaseEnabled || !db || !authed) return;
    if (!masterSiap) return;
    // Master sudah tiba tapi belum ada periode aktif — tidak ada yang dimuat.
    if (!shownPeriodeId) {
      setRawJadwal([]);
      setJadwalSiap(true);
      return;
    }
    setJadwalSiap(false);
    let unsub: (() => void) | undefined;
    (async () => {
      const { collection, query, where, onSnapshot } = await import(
        "firebase/firestore"
      );
      const q = query(
        collection(db!, "jadwal"),
        where("periodeId", "==", shownPeriodeId)
      );
      unsub = onSnapshot(
        q,
        (snap) => {
          const rows: JadwalRaw[] = snap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              ...(data as Omit<JadwalRaw, "id">),
              // Terima `mkId` (app) maupun `mataKuliahId` (nama field PRD §6).
              mkId: (data.mkId ?? data.mataKuliahId) as string,
            };
          });
          setRawJadwal(rows);
          setJadwalSiap(true);
        },
        (err) => {
          console.error("Firestore jadwal subscription:", err.message);
          setJadwalSiap(true);
        }
      );
    })();
    return () => unsub?.();
  }, [shownPeriodeId, authed, masterSiap]);

  /** Data siap dipakai — jangan validasi/tampilkan jadwal sebelum ini true. */
  const ready = masterSiap && jadwalSiap;

  const jadwal: Jadwal[] = useMemo(
    () => rawJadwal.map((j) => enrich(catalog, j)),
    [rawJadwal, catalog]
  );

  // ── Mutasi jadwal ───────────────────────────────────────────────────
  const saveJadwal = useCallback(
    async (entry: JadwalRaw) => {
      if (firebaseEnabled && db) {
        const { doc, setDoc } = await import("firebase/firestore");
        const { id, mkId, ...data } = entry;
        // Denormalisasi (PRD §6) — prodiId wajib untuk security rules per-prodi.
        // Persist pakai nama field PRD `mataKuliahId`.
        const e = enrich(catalog, entry);
        await setDoc(doc(db!, "jadwal", id), {
          ...data,
          mataKuliahId: mkId,
          prodiId: e.prodiId,
          jamSelesai: e.jamSelesai,
          sksEfektifPerDosen: e.sksEff,
          periodeId: shownPeriodeId,
        });
        void beriTahuHalamanPublik();
        return;
      }
      setRawJadwal((prev) => {
        const exists = prev.some((j) => j.id === entry.id);
        return exists
          ? prev.map((j) => (j.id === entry.id ? entry : j))
          : [...prev, entry];
      });
    },
    [shownPeriodeId, catalog]
  );

  const deleteJadwal = useCallback(async (id: string) => {
    if (firebaseEnabled && db) {
      const { doc, deleteDoc } = await import("firebase/firestore");
      await deleteDoc(doc(db, "jadwal", id));
      void beriTahuHalamanPublik();
      return;
    }
    setRawJadwal((prev) => prev.filter((j) => j.id !== id));
  }, []);

  return {
    catalog,
    prodi,
    dosen,
    ruangan,
    mk,
    kelas,
    periode,
    users,
    pengaturanFakultas,
    periodeAktif,
    shownPeriode,
    jadwal,
    ready,
    saveJadwal,
    deleteJadwal,
    firebaseEnabled,
  };
}

export type AppData = ReturnType<typeof useAppData>;
