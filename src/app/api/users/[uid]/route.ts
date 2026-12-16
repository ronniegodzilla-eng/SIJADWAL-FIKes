import { NextResponse, type NextRequest } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin, ApiError } from "@/lib/apiAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/users/[uid] — ubah nama, peran, dan prodi satu akun (admin).
 * Email tidak dapat diubah (identitas login).
 *
 * Peran & prodi disimpan di dua tempat: custom claims (dipakai security rules)
 * dan dokumen users/{uid}. Keduanya diperbarui bersamaan. Bila peran/prodi
 * berubah, sesi pengguna diakhiri (revokeRefreshTokens) agar klaim baru
 * langsung berlaku — tanpa ini ia bisa tetap menulis ke prodi lamanya sampai
 * token ter-refresh (hingga 1 jam).
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: { uid: string } }
) {
  try {
    const caller = await requireAdmin(req);
    const body = await req.json();

    const nama = String(body.nama || "").trim();
    const peran: "admin" | "kaprodi" | "petugas" =
      body.peran === "admin" ? "admin" : body.peran === "kaprodi" ? "kaprodi" : "petugas";
    // Kaprodi & petugas sama-sama terikat satu prodi; admin lintas prodi.
    const butuhProdi = peran === "petugas" || peran === "kaprodi";
    const prodiId = butuhProdi ? String(body.prodiId || "").trim() : null;

    if (!nama) throw new ApiError(400, "Nama wajib diisi.");
    if (butuhProdi && !prodiId)
      throw new ApiError(
        400,
        `${peran === "kaprodi" ? "Kaprodi" : "Petugas"} wajib memiliki prodi.`
      );

    if (prodiId) {
      const prodi = await adminDb().collection("prodi").doc(prodiId).get();
      if (!prodi.exists) throw new ApiError(400, "Prodi tidak dikenal.");
    }

    const user = await adminAuth().getUser(params.uid);
    const before = user.customClaims || {};
    const peranBerubah = before.peran !== peran;
    const prodiBerubah = (before.prodiId ?? null) !== prodiId;

    // Cegah admin mengunci dirinya sendiri keluar dari hak admin.
    if (caller.uid === params.uid && peranBerubah)
      throw new ApiError(
        400,
        "Tidak dapat mengubah peran akun sendiri. Minta admin lain melakukannya."
      );

    await adminAuth().setCustomUserClaims(params.uid, {
      admin: peran === "admin",
      peran,
      prodiId,
    });
    await adminAuth().updateUser(params.uid, { displayName: nama });
    await adminDb()
      .collection("users")
      .doc(params.uid)
      .set({ nama, peran, prodiId }, { merge: true });

    // Paksa login ulang hanya bila hak aksesnya benar-benar berubah.
    const perluLoginUlang = peranBerubah || prodiBerubah;
    if (perluLoginUlang) await adminAuth().revokeRefreshTokens(params.uid);

    return NextResponse.json({
      uid: params.uid,
      nama,
      peran,
      prodiId,
      perluLoginUlang,
    });
  } catch (e) {
    if (e instanceof ApiError)
      return NextResponse.json({ error: e.message }, { status: e.status });
    const msg = e instanceof Error ? e.message : "Kesalahan server.";
    console.error("API users PATCH:", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
