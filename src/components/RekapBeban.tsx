"use client";

import type { Jadwal } from "@/lib/types";
import { Catalog } from "@/lib/catalog";
import { BATAS_SKS } from "@/lib/config";
import { fmtSks } from "@/lib/time";
import { hitungBeban } from "@/lib/beban";
import { rekapBadge, greenBtn } from "@/lib/ui";
import { exportRekapBeban } from "@/lib/exporter";
import { HoverBox } from "./primitives";

const TANGGAL_CETAK = new Date().toLocaleDateString("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export default function RekapBeban({
  catalog,
  jadwal,
  periodeNama,
}: {
  catalog: Catalog;
  jadwal: Jadwal[];
  periodeNama: string;
}) {
  const rekap = hitungBeban(catalog, jadwal);
  const overCount = rekap.filter((r) => r.dibagi > BATAS_SKS).length;

  const cols = "40px 2fr .8fr 1fr 1fr 1.3fr";

  return (
    <>
      <div style={{ display: "flex", gap: 14, marginBottom: 18, alignItems: "stretch" }}>
        <Stat label="Total dosen aktif" value={catalog.dosen.length} />
        <Stat label="Total entri jadwal" value={jadwal.length} />
        <Stat label={`Melebihi ${BATAS_SKS} SKS`} value={overCount} danger />
        <HoverBox
          as="button"
          onClick={() => exportRekapBeban(catalog, jadwal, periodeNama, TANGGAL_CETAK)}
          style={{ ...greenBtn, alignSelf: "center" }}
          hoverStyle={{ background: "#167C3C" }}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M12 3v13m0 0-4-4m4 4 4-4M5 21h14" />
          </svg>
          Ekspor PDF
        </HoverBox>
      </div>

      <div style={{ background: "#fff", border: "1px solid #E3E8E5", borderRadius: 14, overflow: "hidden" }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: cols,
            padding: "13px 18px",
            background: "#FAFBFA",
            borderBottom: "1px solid #E9EDEA",
            fontSize: 11.5,
            fontWeight: 700,
            color: "#6B776F",
            letterSpacing: ".03em",
          }}
        >
          <div>#</div>
          <div>DOSEN</div>
          <div style={{ textAlign: "center" }}>KELAS</div>
          <div style={{ textAlign: "center" }}>SKS EFEKTIF</div>
          <div style={{ textAlign: "center" }}>JIKA SENDIRI</div>
          <div style={{ textAlign: "right" }}>STATUS BEBAN</div>
        </div>
        {rekap.map((r, i) => {
          const over = r.dibagi > BATAS_SKS;
          const near = r.dibagi > 12 && r.dibagi <= BATAS_SKS;
          return (
            <div
              key={r.id}
              style={{
                display: "grid",
                gridTemplateColumns: cols,
                padding: "13px 18px",
                borderBottom: "1px solid #F2F4F2",
                alignItems: "center",
                fontSize: 13,
              }}
            >
              <div style={{ color: "#9AA69E", fontWeight: 700 }}>{i + 1}</div>
              <div>
                <div style={{ fontWeight: 700 }}>{r.nama}</div>
                <div style={{ fontSize: 11, color: "#9AA69E" }}>NIDN {r.nidn}</div>
              </div>
              <div style={{ textAlign: "center", fontWeight: 600 }}>{r.entri}</div>
              <div
                style={{
                  textAlign: "center",
                  fontWeight: 800,
                  color: over ? "#C4363B" : near ? "#C77A00" : "#17251C",
                }}
              >
                {fmtSks(r.dibagi)} SKS
              </div>
              <div
                style={{ textAlign: "center", color: "#9AA69E", fontWeight: 600 }}
                title="SKS bila dosen ini mengampu sendirian seluruh kelas yang sama"
              >
                {fmtSks(r.sendiri)} SKS
              </div>
              <div style={{ textAlign: "right" }}>
                <span style={rekapBadge(over ? "over" : near ? "near" : "ok")}>
                  {over ? "Melebihi batas" : near ? "Mendekati batas" : "Aman"}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

function Stat({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div
      style={{
        background: danger ? "#FDECEC" : "#fff",
        border: `1px solid ${danger ? "#F5CACA" : "#E3E8E5"}`,
        borderRadius: 12,
        padding: "16px 20px",
        flex: 1,
      }}
    >
      <div style={{ fontSize: 12, color: danger ? "#C4363B" : "#6B776F", fontWeight: 600 }}>
        {label}
      </div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2, color: danger ? "#C4363B" : "#17251C" }}>
        {value}
      </div>
    </div>
  );
}
