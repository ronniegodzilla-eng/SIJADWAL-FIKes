import "server-only";

import type { NextRequest } from "next/server";
import { adminAuth } from "./firebaseAdmin";
import type { DecodedIdToken } from "firebase-admin/auth";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Ambil & verifikasi ID token dari header Authorization: Bearer <token>. */
export async function verifyCaller(req: NextRequest): Promise<DecodedIdToken> {
  const header = req.headers.get("authorization") || "";
  const match = header.match(/^Bearer (.+)$/i);
  if (!match) throw new ApiError(401, "Token tidak ada.");
  try {
    return await adminAuth().verifyIdToken(match[1]);
  } catch {
    throw new ApiError(401, "Token tidak valid.");
  }
}

/** Pemanggil yang berwenang mengubah master data, beserta cakupannya. */
export interface PenulisMaster {
  uid: string;
  isAdmin: boolean;
  /** Prodi yang boleh disentuh bila bukan admin. */
  prodiId: string | null;
}

/**
 * Admin fakultas (bebas) atau kaprodi (terbatas prodinya — pembatasan
 * per-recordnya dilakukan pemanggil lewat tolakKaprodi di masterCrud).
 */
export async function requireAdminAtauKaprodi(req: NextRequest): Promise<PenulisMaster> {
  const decoded = await verifyCaller(req);
  if (decoded.admin === true) {
    return { uid: decoded.uid, isAdmin: true, prodiId: null };
  }
  if (decoded.peran === "kaprodi") {
    return {
      uid: decoded.uid,
      isAdmin: false,
      prodiId: (decoded.prodiId as string) ?? null,
    };
  }
  throw new ApiError(403, "Hanya Admin Fakultas atau Kaprodi yang boleh mengubah master data.");
}

/** Pastikan pemanggil adalah admin (custom claim admin == true). */
export async function requireAdmin(req: NextRequest): Promise<DecodedIdToken> {
  const decoded = await verifyCaller(req);
  if (decoded.admin !== true) {
    throw new ApiError(403, "Hanya Admin Fakultas yang boleh mengakses ini.");
  }
  return decoded;
}
