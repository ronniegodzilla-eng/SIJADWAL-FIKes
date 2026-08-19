"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { PublicSchedule, PublicSesi } from "@/lib/publicSchedule";
import { DAYS } from "@/lib/config";
import { m2t } from "@/lib/time";
import { Combobox } from "./Combobox";

type Mode = "kelas" | "dosen" | "prodi" | "ruangan";

const MODES: [Mode, string][] = [
  ["kelas", "Per Kelas"],
  ["dosen", "Per Dosen"],
  ["prodi", "Per Prodi"],
  ["ruangan", "Per Ruangan"],
];

const LABEL: Record<Mode, string> = {
  kelas: "Kelas / rombel",
  dosen: "Dosen",
  prodi: "Program studi",
  ruangan: "Ruangan",
};

export default function JadwalPublik({ data }: { data: PublicSchedule }) {
  const [mode, setMode] = useState<Mode>("kelas");
  const [pilihan, setPilihan] = useState("");

  // Untuk mode Per Kelas, daftar dipersempit dulu oleh prodi agar tidak panjang.
  const [prodiFilter, setProdiFilter] = useState("");

  const options = useMemo(() => {
    if (mode === "kelas") {
      return data.kelas
        .filter((k) => !prodiFilter || k.prodiId === prodiFilter)
        .map((k) => ({ value: k.id, label: `${k.nama} · Semester ${k.sem}` }));
    }
    if (mode === "dosen") return data.dosen.map((d) => ({ value: d.id, label: d.nama }));
    if (mode === "prodi")
      return data.prodi.map((p) => ({ value: p.id, label: `${p.kode} — ${p.nama}` }));
    return data.ruangan.map((r) => ({ value: r.id, label: `${r.kode} — ${r.gedung}` }));
  }, [mode, prodiFilter, data]);

  const sesiTampil = useMemo(() => {
    if (!pilihan) return [];
    return data.sesi.filter((s) => {
      if (mode === "kelas") return s.kelasId === pilihan;
      if (mode === "dosen") return s.dosenIds.includes(pilihan);
      if (mode === "prodi") return s.prodiId === pilihan;
      return s.ruanganId === pilihan;
    });
  }, [pilihan, mode, data.sesi]);

  const namaPilihan =
    options.find((o) => o.value === pilihan)?.label.split(" · ")[0] ?? "";

  const totalSks = useMemo(() => {
    if (mode !== "dosen") return null;
    const unik = new Map(sesiTampil.map((s) => [s.id, s]));
    return Array.from(unik.values()).reduce(
      (t, s) => t + s.sks / Math.max(s.dosenIds.length, 1),
      0
    );
  }, [sesiTampil, mode]);

  function gantiMode(m: Mode) {
    setMode(m);
    setPilihan("");
    setProdiFilter("");
  }

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 16px 56px" }}>
      {/* Pemilih */}
      <div
        style={{
          background: "#fff",
          border: "1px solid #E3E8E5",
          borderRadius: 14,
          padding: 16,
          marginBottom: 18,
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            marginBottom: 14,
          }}
        >
          {MODES.map(([id, label]) => (
            <div
              key={id}
              onClick={() => gantiMode(id)}
              style={{
                padding: "8px 14px",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                color: mode === id ? "#0F5D2C" : "#7A867E",
                background: mode === id ? "#E6F3EB" : "#F4F6F5",
                border: `1px solid ${mode === id ? "#C4E2CE" : "transparent"}`,
              }}
            >
              {label}
            </div>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              mode === "kelas" ? "repeat(auto-fit, minmax(240px, 1fr))" : "1fr",
            gap: 12,
          }}
        >
          {mode === "kelas" && (
            <div>
              <label style={labelStyle}>Program studi</label>
              <Combobox
                value={prodiFilter}
                options={data.prodi.map((p) => ({
                  value: p.id,
                  label: `${p.kode} — ${p.nama}`,
                }))}
                onChange={(v) => {
                  setProdiFilter(v);
                  setPilihan("");
                }}
                placeholder="— pilih prodi —"
              />
            </div>
          )}
          <div>
            <label style={labelStyle}>{LABEL[mode]}</label>
            <Combobox
              value={pilihan}
              options={options}
              onChange={setPilihan}
              placeholder={`— pilih ${LABEL[mode].toLowerCase()} —`}
            />
          </div>
        </div>
      </div>

      {/* Hasil */}
      {!pilihan ? (
        <Kosong
          judul={`Pilih ${LABEL[mode].toLowerCase()} untuk melihat jadwal`}
          detail={
            mode === "kelas"
              ? "Mahasiswa: pilih program studi lalu rombel Anda."
              : mode === "dosen"
              ? "Ketik nama Anda pada kotak di atas untuk mencari."
              : "Gunakan kotak di atas untuk memilih."
          }
        />
      ) : sesiTampil.length === 0 ? (
        <Kosong
          judul="Belum ada jadwal"
          detail={`Belum ada jadwal tersusun untuk ${namaPilihan} pada periode ini.`}
        />
      ) : (
        <>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "baseline",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 12,
            }}
          >
            <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.01em" }}>
              {namaPilihan}
            </div>
            <div style={{ fontSize: 12.5, color: "#6B776F" }}>
              {sesiTampil.length} sesi per minggu
              {totalSks !== null && totalSks > 0 && (
                <> · {totalSks.toLocaleString("id-ID", { maximumFractionDigits: 1 })} SKS</>
              )}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))",
              gap: 12,
              alignItems: "start",
            }}
          >
            {[1, 2, 3, 4, 5, 6].map((hari) => (
              <KartuHari
                key={hari}
                hari={hari}
                sesi={sesiTampil.filter((s) => s.hari === hari)}
                data={data}
                tampilkanKelas={mode !== "kelas"}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function KartuHari({
  hari,
  sesi,
  data,
  tampilkanKelas,
}: {
  hari: number;
  sesi: PublicSesi[];
  data: PublicSchedule;
  tampilkanKelas: boolean;
}) {
  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid #E3E8E5",
        borderRadius: 14,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          padding: "10px 14px",
          background: "#FAFBFA",
          borderBottom: "1px solid #E9EDEA",
          fontSize: 13,
          fontWeight: 800,
          color: "#3A463F",
          display: "flex",
          justifyContent: "space-between",
        }}
      >
        <span>{DAYS[hari]}</span>
        <span style={{ fontWeight: 600, color: "#9AA69E", fontSize: 12 }}>
          {sesi.length} sesi
        </span>
      </div>

      {sesi.length === 0 ? (
        <div style={{ padding: "16px 14px", fontSize: 12.5, color: "#B0B9B2", fontStyle: "italic" }}>
          Tidak ada kuliah
        </div>
      ) : (
        sesi.map((s) => {
          const p = data.prodi.find((x) => x.id === s.prodiId);
          return (
            <div
              key={s.id}
              style={{
                padding: "11px 14px",
                borderBottom: "1px solid #F2F4F2",
                borderLeft: `3px solid ${p?.color ?? "#1B8A43"}`,
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0F5D2C", marginBottom: 3 }}>
                {m2t(s.jamMulai)}–{m2t(s.jamSelesai)}
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.3 }}>{s.mkNama}</div>
              <div style={{ fontSize: 11.5, color: "#9AA69E", marginTop: 2 }}>
                {s.mkKode} · {s.sks} SKS
                {tampilkanKelas && <> · {s.kelasNama}</>}
              </div>
              <div style={{ fontSize: 12, color: "#5E6B62", marginTop: 5, lineHeight: 1.45 }}>
                {s.dosenNama.join(", ")}
              </div>
              <div style={{ marginTop: 5 }}>
                <span
                  style={{
                    display: "inline-block",
                    padding: "2px 8px",
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 700,
                    background: s.mode === "offline" ? "#E6F3EB" : "#F3E9FA",
                    color: s.mode === "offline" ? "#0F5D2C" : "#8A3FB8",
                  }}
                >
                  {s.mode === "offline" ? s.ruanganKode ?? "—" : s.mode.toUpperCase()}
                </span>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function Kosong({ judul, detail }: { judul: string; detail: string }) {
  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid #E3E8E5",
        borderRadius: 14,
        padding: "48px 24px",
        textAlign: "center",
      }}
    >
      <svg
        width="40"
        height="40"
        viewBox="0 0 24 24"
        fill="none"
        stroke="#C6D0C9"
        strokeWidth="1.6"
        style={{ marginBottom: 12 }}
      >
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M3 9h18M8 2v4M16 2v4" />
      </svg>
      <div style={{ fontSize: 14.5, fontWeight: 700, color: "#3A463F" }}>{judul}</div>
      <div style={{ fontSize: 12.5, color: "#9AA69E", marginTop: 5 }}>{detail}</div>
    </div>
  );
}

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  color: "#3A463F",
  marginBottom: 6,
};
