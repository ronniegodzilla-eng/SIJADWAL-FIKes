import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdminAtauKaprodi, ApiError } from "@/lib/apiAuth";
import {
  SEM_MAKS,
  namaNaikSemester,
  bolehHapusPermanen,
  type AksiKenaikan,
  type UsulanKenaikan,
} from "@/lib/kenaikan";
import type { Jenjang } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Prodi yang boleh disentuh pemanggil; kaprodi dikunci ke prodinya sendiri. */
async function prodiSasaran(req: NextRequest, diminta: string) {
  const penulis = await requireAdminAtauKaprodi(req);
  const prodiId = penulis.isAdmin ? diminta : penulis.prodiId ?? "";
  if (!prodiId) throw new ApiError(400, "Prodi belum ditentukan.");
  if (!penulis.isAdmin && diminta && diminta !== prodiId)
    throw new ApiError(403, "Kaprodi hanya boleh menaikkan semester kelas prodinya sendiri.");

  const snap = await adminDb().collection("prodi").doc(prodiId).get();
  if (!snap.exists) throw new ApiError(404, "Prodi tidak ditemukan.");
  const d = snap.data()!;
  return {
    prodiId,
    kode: String(d.kode ?? ""),
    jenjang: (String(d.jenjang).toUpperCase() === "S2" ? "S2" : "S1") as Jenjang,
  };
}

/** Berapa entri jadwal menunjuk tiap kelas — seluruh periode, bukan hanya aktif. */
async function hitungPemakaian() {
  const snap = await adminDb().collection("jadwal").get();
  const peta = new Map<string, number>();
  for (const d of snap.docs) {
    const k = String(d.data().kelasId ?? "");
    if (k) peta.set(k, (peta.get(k) ?? 0) + 1);
  }
  return peta;
}

async function susunUsulan(prodiId: string, kode: string, jenjang: Jenjang) {
  const [kelasSnap, pemakaian] = await Promise.all([
    adminDb().collection("kelas").where("prodiId", "==", prodiId).get(),
    hitungPemakaian(),
  ]);

  type DokKelas = Record<string, unknown> & { id: string };
  const usulan: UsulanKenaikan[] = kelasSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as DokKelas)
    // Kelas nonaktif sudah selesai urusannya — jangan ikut dinaikkan lagi.
    .filter((k) => k.aktif !== false)
    .map((k) => {
      const nama = String(k.nama ?? k.namaRombel ?? k.id);
      const semLama = Number(k.sem ?? k.semesterKe ?? 0);
      const semBaru = semLama + 1;
      const lulus = semBaru > SEM_MAKS[jenjang];
      return {
        id: k.id,
        nama,
        angkatan: k.angkatan ? Number(k.angkatan) : null,
        semLama,
        semBaru,
        namaBaru: lulus ? nama : namaNaikSemester(nama, kode, semLama),
        lulus,
        entri: pemakaian.get(k.id) ?? 0,
      };
    })
    .sort((a, b) => a.semLama - b.semLama || a.nama.localeCompare(b.nama, "id", { numeric: true }));

  return usulan;
}

/** GET /api/kelas/kenaikan?prodiId=… — pratinjau, tidak mengubah apa pun. */
export async function GET(req: NextRequest) {
  try {
    const { prodiId, kode, jenjang } = await prodiSasaran(
      req,
      String(req.nextUrl.searchParams.get("prodiId") ?? "")
    );
    return NextResponse.json({
      prodiId,
      kode,
      jenjang,
      semMaks: SEM_MAKS[jenjang],
      usulan: await susunUsulan(prodiId, kode, jenjang),
    });
  } catch (e) {
    return handle(e);
  }
}

interface Item {
  id: string;
  semBaru: number;
  namaBaru: string;
  aksi: AksiKenaikan;
}

/** POST /api/kelas/kenaikan — terapkan kenaikan yang sudah ditinjau. */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prodiId, kode, jenjang } = await prodiSasaran(req, String(body.prodiId ?? ""));
    const items: Item[] = Array.isArray(body.items) ? body.items : [];
    if (!items.length) throw new ApiError(400, "Tidak ada kelas yang dipilih.");

    // Pratinjau dihitung ulang di server: nilai yang dikirim klien hanya
    // dipercaya untuk nama baru, selebihnya diverifikasi di sini.
    const usulan = new Map((await susunUsulan(prodiId, kode, jenjang)).map((u) => [u.id, u]));

    const batch = adminDb().batch();
    let naik = 0;
    let nonaktif = 0;
    let hapus = 0;

    for (const it of items) {
      const u = usulan.get(String(it.id));
      if (!u) throw new ApiError(400, `Kelas ${it.id} bukan milik prodi ini atau sudah nonaktif.`);
      const ref = adminDb().collection("kelas").doc(u.id);

      if (it.aksi === "hapus") {
        if (!bolehHapusPermanen(u))
          throw new ApiError(
            400,
            `${u.nama} masih dipakai ${u.entri} entri jadwal, jadi tidak bisa dihapus permanen — nonaktifkan saja agar riwayat jadwalnya tetap utuh.`
          );
        batch.delete(ref);
        hapus += 1;
        continue;
      }

      if (it.aksi === "nonaktif") {
        batch.set(ref, { aktif: false }, { merge: true });
        nonaktif += 1;
        continue;
      }

      // "naik" — hanya untuk yang memang belum lulus.
      if (u.lulus)
        throw new ApiError(
          400,
          `${u.nama} sudah melewati semester ${SEM_MAKS[jenjang]}, tidak bisa dinaikkan lagi.`
        );
      const namaBaru = String(it.namaBaru ?? "").trim() || u.namaBaru;
      batch.set(
        ref,
        { namaRombel: namaBaru, semesterKe: u.semBaru, aktif: true },
        { merge: true }
      );
      naik += 1;
    }

    await batch.commit();
    return NextResponse.json({ ok: true, naik, nonaktif, hapus });
  } catch (e) {
    return handle(e);
  }
}

function handle(e: unknown) {
  if (e instanceof ApiError)
    return NextResponse.json({ error: e.message }, { status: e.status });
  const msg = e instanceof Error ? e.message : "Kesalahan server.";
  console.error("API kenaikan kelas:", msg);
  return NextResponse.json({ error: msg }, { status: 500 });
}
