import { NextResponse, type NextRequest } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { requireAdmin, ApiError } from "@/lib/apiAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * PATCH /api/pengaturan — ubah pejabat penandatangan fakultas (nama/NIP
 * Dekan) yang tampil pada blok pengesahan ekspor jadwal. Admin only.
 * Kaprodi per prodi diatur lewat CRUD Prodi di Master Data, bukan di sini.
 */
export async function PATCH(req: NextRequest) {
  try {
    await requireAdmin(req);
    const body = await req.json();
    const dekanNama = String(body.dekanNama ?? "").trim();
    const dekanNip = String(body.dekanNip ?? "").trim();

    await adminDb()
      .collection("pengaturan")
      .doc("institusi")
      .set({ dekanNama, dekanNip }, { merge: true });

    return NextResponse.json({ dekanNama, dekanNip });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Kesalahan server." }, { status: 500 });
  }
}
