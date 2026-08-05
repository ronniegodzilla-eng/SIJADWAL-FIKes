import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { verifyCaller, ApiError } from "@/lib/apiAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Dipanggil klien tepat setelah jadwal ditambah/diubah/dihapus (tulis
 * langsung ke Firestore dari browser, di luar jangkauan server Next.js).
 * Memaksa halaman publik /jadwal — yang di-cache — menampilkan perubahan
 * seketika alih-alih menunggu jadwal revalidasi berkala berikutnya.
 */
export async function POST(req: NextRequest) {
  try {
    await verifyCaller(req);
    revalidatePath("/jadwal");
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    return NextResponse.json({ error: "Kesalahan server." }, { status: 500 });
  }
}
