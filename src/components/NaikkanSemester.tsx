"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  aksiBawaan,
  bolehHapusPermanen,
  type AksiKenaikan,
  type UsulanKenaikan,
} from "@/lib/kenaikan";
import { HoverBox } from "./primitives";
import { greenBtn } from "@/lib/ui";

// Pratinjau & penerapan kenaikan semester satu prodi.
//
// Tidak ada yang berubah sampai tombol terapkan ditekan, dan tiap nama
// baru masih bisa diperbaiki manual — pola penamaan rombel tidak sama
// di semua prodi, jadi tebakan otomatis perlu bisa dikoreksi.

const th: CSSProperties = {
  padding: "8px 10px",
  fontSize: 11,
  fontWeight: 700,
  color: "#6B776F",
  textAlign: "left",
  borderBottom: "1px solid #E9EDEA",
  whiteSpace: "nowrap",
};
const td: CSSProperties = {
  padding: "7px 10px",
  fontSize: 12.5,
  borderBottom: "1px solid #F2F4F2",
  verticalAlign: "middle",
};
const input: CSSProperties = {
  width: "100%",
  padding: "6px 9px",
  border: "1px solid #DDE4DF",
  borderRadius: 7,
  fontSize: 12.5,
  outline: "none",
};

interface Pratinjau {
  prodiId: string;
  kode: string;
  jenjang: "S1" | "S2";
  semMaks: number;
  usulan: UsulanKenaikan[];
}

export default function NaikkanSemester({
  prodiId,
  prodiNama,
  api,
  onClose,
}: {
  prodiId: string;
  prodiNama: string;
  api: (method: string, path: string, body?: unknown) => Promise<any>;
  onClose: () => void;
}) {
  const [data, setData] = useState<Pratinjau | null>(null);
  const [aksi, setAksi] = useState<Record<string, AksiKenaikan>>({});
  const [nama, setNama] = useState<Record<string, string>>({});
  const [galat, setGalat] = useState("");
  const [sibuk, setSibuk] = useState(false);
  const [selesai, setSelesai] = useState("");

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const d: Pratinjau = await api("GET", `/api/kelas/kenaikan?prodiId=${prodiId}`);
        if (batal) return;
        setData(d);
        setAksi(Object.fromEntries(d.usulan.map((u) => [u.id, aksiBawaan(u)])));
        setNama(Object.fromEntries(d.usulan.map((u) => [u.id, u.namaBaru])));
      } catch (e) {
        if (!batal) setGalat(e instanceof Error ? e.message : "Gagal memuat pratinjau.");
      }
    })();
    return () => {
      batal = true;
    };
  }, [api, prodiId]);

  async function terapkan() {
    if (!data) return;
    setSibuk(true);
    setGalat("");
    try {
      const hasil = await api("POST", "/api/kelas/kenaikan", {
        prodiId: data.prodiId,
        items: data.usulan.map((u) => ({
          id: u.id,
          semBaru: u.semBaru,
          namaBaru: nama[u.id] ?? u.namaBaru,
          aksi: aksi[u.id] ?? aksiBawaan(u),
        })),
      });
      setSelesai(
        `${hasil.naik} kelas naik semester, ${hasil.nonaktif} dinonaktifkan, ${hasil.hapus} dihapus.`
      );
    } catch (e) {
      setGalat(e instanceof Error ? e.message : "Gagal menerapkan kenaikan.");
    } finally {
      setSibuk(false);
    }
  }

  const naik = data?.usulan.filter((u) => (aksi[u.id] ?? aksiBawaan(u)) === "naik").length ?? 0;
  const lulus = data?.usulan.filter((u) => u.lulus).length ?? 0;

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "rgba(15,40,25,.42)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "40px 20px",
        overflow: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 820,
          background: "#fff",
          borderRadius: 16,
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "18px 22px", borderBottom: "1px solid #E9EDEA" }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Naikkan Semester — {prodiNama}</div>
          <div style={{ fontSize: 12, color: "#6B776F", marginTop: 3, lineHeight: 1.5 }}>
            Tiap angkatan maju satu semester dan namanya ikut disesuaikan. Periksa dulu
            kolom “nama baru” — pola penamaan tiap prodi berbeda, jadi silakan perbaiki
            bila ada yang meleset. Belum ada yang berubah sampai Anda menekan Terapkan.
          </div>
        </div>

        {selesai ? (
          <div style={{ padding: 22 }}>
            <div
              style={{
                padding: "12px 14px",
                background: "#E6F3EB",
                border: "1px solid #C4E2CE",
                borderRadius: 10,
                fontSize: 13,
                fontWeight: 700,
                color: "#0F5D2C",
              }}
            >
              ✓ {selesai}
            </div>
            <div style={{ fontSize: 12.5, color: "#6B776F", marginTop: 12, lineHeight: 1.5 }}>
              Kelas angkatan baru (semester 1) ditambahkan manual lewat tombol “Tambah Kelas /
              Rombel”.
            </div>
            <HoverBox
              as="button"
              onClick={onClose}
              style={{ ...greenBtn, marginTop: 16, justifyContent: "center", width: "100%" }}
              hoverStyle={{ background: "#167C3C" }}
            >
              Selesai
            </HoverBox>
          </div>
        ) : (
          <>
            <div style={{ maxHeight: "55vh", overflow: "auto" }}>
              {!data && !galat && (
                <div style={{ padding: 30, textAlign: "center", color: "#9AA69E", fontSize: 13 }}>
                  Menghitung pratinjau…
                </div>
              )}
              {data && data.usulan.length === 0 && (
                <div style={{ padding: 30, textAlign: "center", color: "#9AA69E", fontSize: 13 }}>
                  Tidak ada kelas aktif pada prodi ini.
                </div>
              )}
              {data && data.usulan.length > 0 && (
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead>
                    <tr>
                      <th style={th}>KELAS</th>
                      <th style={th}>ANGKATAN</th>
                      <th style={{ ...th, textAlign: "center" }}>SEM</th>
                      <th style={th}>NAMA BARU</th>
                      <th style={th}>TINDAKAN</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.usulan.map((u) => {
                      const a = aksi[u.id] ?? aksiBawaan(u);
                      return (
                        <tr key={u.id} style={{ background: u.lulus ? "#FBF3E0" : undefined }}>
                          <td style={{ ...td, fontWeight: 700 }}>{u.nama}</td>
                          <td style={{ ...td, color: "#6B776F" }}>{u.angkatan ?? "—"}</td>
                          <td style={{ ...td, textAlign: "center", whiteSpace: "nowrap" }}>
                            {u.semLama}
                            <span style={{ color: "#9AA69E" }}> → </span>
                            {u.lulus ? (
                              <span style={{ color: "#A87400", fontWeight: 700 }}>lulus</span>
                            ) : (
                              <b>{u.semBaru}</b>
                            )}
                          </td>
                          <td style={{ ...td, minWidth: 150 }}>
                            {a === "naik" ? (
                              <input
                                value={nama[u.id] ?? ""}
                                onChange={(e) =>
                                  setNama((s) => ({ ...s, [u.id]: e.target.value }))
                                }
                                style={input}
                              />
                            ) : (
                              <span style={{ color: "#9AA69E" }}>—</span>
                            )}
                          </td>
                          <td style={{ ...td, minWidth: 180 }}>
                            <select
                              value={a}
                              onChange={(e) =>
                                setAksi((s) => ({ ...s, [u.id]: e.target.value as AksiKenaikan }))
                              }
                              style={{ ...input, cursor: "pointer" }}
                            >
                              {!u.lulus && <option value="naik">Naik semester</option>}
                              <option value="nonaktif">Nonaktifkan</option>
                              {bolehHapusPermanen(u) && (
                                <option value="hapus">Hapus permanen</option>
                              )}
                            </select>
                            {u.lulus && u.entri > 0 && (
                              <div style={{ fontSize: 10.5, color: "#A87400", marginTop: 3 }}>
                                dipakai {u.entri} entri jadwal — tak bisa dihapus permanen
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            <div style={{ padding: "14px 22px", borderTop: "1px solid #E9EDEA" }}>
              {galat && (
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#C4363B", marginBottom: 10 }}>
                  {galat}
                </div>
              )}
              {data && (
                <div style={{ fontSize: 12.5, color: "#6B776F", marginBottom: 10 }}>
                  {naik} kelas naik semester
                  {lulus > 0 && ` · ${lulus} angkatan sudah melewati semester ${data.semMaks}`}
                </div>
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <HoverBox
                  as="button"
                  onClick={terapkan}
                  disabled={sibuk || !data || data.usulan.length === 0}
                  style={{
                    ...greenBtn,
                    flex: 1,
                    justifyContent: "center",
                    opacity: sibuk || !data || data.usulan.length === 0 ? 0.6 : 1,
                  }}
                  hoverStyle={{ background: "#167C3C" }}
                >
                  {sibuk ? "Menerapkan…" : "Terapkan Kenaikan"}
                </HoverBox>
                <HoverBox
                  as="button"
                  onClick={onClose}
                  style={{
                    padding: "11px 16px",
                    background: "#fff",
                    color: "#5E6B62",
                    border: "1px solid #DDE4DF",
                    borderRadius: 9,
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ background: "#F1F4F2" }}
                >
                  Batal
                </HoverBox>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
