"use client";

import { useState, type CSSProperties } from "react";
import type { Jadwal, FormDraft } from "@/lib/types";
import { Catalog, mkById } from "@/lib/catalog";
import { MENIT_PER_SKS, DAYS } from "@/lib/config";
import { cariSlot, type SlotResult } from "@/lib/slot";
import { HoverBox } from "./primitives";
import { Combobox } from "./Combobox";
import { DosenPicker } from "./DosenPicker";
import { ProdiSemesterPicker } from "./ProdiSemesterPicker";
import {
  prodiOptionsFor,
  semesterListFor,
  mkOptionsFor,
  kelasOptionsFor,
  mkTerjadwalUntukKelas,
  type SemFilter,
} from "@/lib/mkFilter";
import { m2t } from "@/lib/time";

interface Props {
  catalog: Catalog;
  jadwal: Jadwal[];
  isAdmin: boolean;
  myProdi: string | null;
  onUseSlot: (form: FormDraft) => void;
}

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  color: "#3A463F",
  marginBottom: 7,
};
const cardStyle: CSSProperties = {
  background: "#fff",
  border: "1px solid #E3E8E5",
  borderRadius: 14,
  padding: 20,
};

export default function CariSlot({ catalog, jadwal, isAdmin, myProdi, onUseSlot }: Props) {
  const [mataKuliahId, setMk] = useState("");
  const [kelasId, setKelas] = useState("");
  const [dosenIds, setDosenIds] = useState<string[]>([]);
  const [result, setResult] = useState<SlotResult | null>(null);

  // Penyaring daftar MK & kelas (tidak ikut dikirim ke pencarian slot).
  const [filterProdiId, setFilterProdiId] = useState<string>(
    myProdi ?? catalog.prodi[0]?.id ?? ""
  );
  const [filterSem, setFilterSem] = useState<SemFilter>("");

  const mkSel = mkById(catalog, mataKuliahId);
  const prodiOptions = prodiOptionsFor(catalog, isAdmin, myProdi);
  const semesterList = semesterListFor(catalog, filterProdiId);
  const sudahTerjadwal = mkTerjadwalUntukKelas(jadwal, kelasId);
  const mkOptions = mkOptionsFor(
    catalog,
    filterProdiId,
    filterSem,
    mataKuliahId,
    sudahTerjadwal
  );
  // Entri lama untuk pasangan MK + kelas ini — kalau ada, mencari slot jadi
  // percuma karena penyimpanannya akan ditolak validasi C4.
  const entriKembar =
    mataKuliahId && kelasId
      ? jadwal.find((j) => j.kelasId === kelasId && j.mkId === mataKuliahId)
      : undefined;
  const kelasOptions = kelasOptionsFor(catalog, filterProdiId, filterSem, kelasId);
  const dosenOptions = catalog.dosen.filter(
    (d) => d.aktif !== false || dosenIds.includes(d.id)
  );

  /** Ganti prodi → kosongkan MK & kelas (keduanya milik prodi lama). */
  function changeProdi(v: string) {
    setFilterProdiId(v);
    setFilterSem("");
    setMk("");
    setKelas("");
    setResult(null);
  }
  /** Ganti semester → kosongkan pilihan yang tak lagi cocok. */
  function changeSem(s: SemFilter) {
    setFilterSem(s);
    setResult(null);
    if (s === "") return;
    if (mkSel && mkSel.sem !== s) setMk("");
    const kelasSel = catalog.kelas.find((k) => k.id === kelasId);
    if (kelasSel && kelasSel.sem !== s) setKelas("");
  }

  function run() {
    setResult(
      cariSlot(catalog, jadwal, { mataKuliahId, kelasId, dosenIds, mode: "offline", ruanganId: "" })
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 20, alignItems: "start" }}>
      <div style={cardStyle}>
        <div style={{ fontSize: 14.5, fontWeight: 800, marginBottom: 4 }}>Parameter Pencarian</div>
        <div style={{ fontSize: 12, color: "#6B776F", marginBottom: 18 }}>
          Slot lolos aturan bentrok dosen, kelas &amp; ruangan (C1–C3).
        </div>

        <div style={{ marginBottom: 16 }}>
          <ProdiSemesterPicker
            prodiOptions={prodiOptions}
            prodiId={filterProdiId}
            onProdiChange={changeProdi}
            semesterList={semesterList}
            sem={filterSem}
            onSemChange={changeSem}
            prodiLocked={!isAdmin}
            stack
          />
        </div>

        <label style={labelStyle}>
          Mata kuliah{" "}
          <span style={{ color: "#9AA69E", fontWeight: 500 }}>
            ({mkOptions.length} tersedia)
          </span>
        </label>
        <div style={{ marginBottom: 16 }}>
          <Combobox
            value={mataKuliahId}
            options={mkOptions}
            onChange={(v) => {
              setMk(v);
              setResult(null);
            }}
            placeholder="— pilih mata kuliah —"
          />
        </div>

        <label style={labelStyle}>
          Kelas / rombel{" "}
          <span style={{ color: "#9AA69E", fontWeight: 500 }}>
            ({kelasOptions.length})
          </span>
        </label>
        <div style={{ marginBottom: 16 }}>
          <Combobox
            value={kelasId}
            options={kelasOptions}
            onChange={(v) => {
              setKelas(v);
              setResult(null);
            }}
            placeholder="— pilih kelas —"
          />
        </div>

        <label style={labelStyle}>Dosen (bisa lebih dari satu)</label>
        <div style={{ marginBottom: 16 }}>
          <DosenPicker
            dosen={dosenOptions}
            selectedIds={dosenIds}
            onChange={(ids) => {
              setDosenIds(ids);
              setResult(null);
            }}
          />
        </div>

        <label style={labelStyle}>Durasi</label>
        <div
          style={{
            padding: "10px 12px",
            background: "#F1F4F2",
            borderRadius: 9,
            fontSize: 13,
            fontWeight: 700,
            color: "#3A463F",
            marginBottom: 18,
          }}
        >
          {mkSel ? `${mkSel.sks * MENIT_PER_SKS} menit (${mkSel.sks} SKS)` : "pilih mata kuliah dulu"}
        </div>

        {entriKembar && (
          <div
            style={{
              padding: "11px 13px",
              marginBottom: 14,
              background: "#FDECEC",
              border: "1px solid #F3C7C7",
              borderLeft: "3px solid #D64545",
              borderRadius: 9,
              fontSize: 12,
              color: "#7C2A2E",
              lineHeight: 1.5,
            }}
          >
            <b>Sudah dijadwalkan.</b> {mkSel?.nama} untuk rombel ini ada pada{" "}
            {DAYS[entriKembar.hari]} {m2t(entriKembar.jamMulai)}–
            {m2t(entriKembar.jamSelesai)}. Satu mata kuliah hanya dijadwalkan sekali per
            rombel — ubah entri lama itu lewat Grid Mingguan bila jadwalnya perlu
            dipindah.
          </div>
        )}

        <HoverBox
          as="button"
          onClick={() => !entriKembar && run()}
          style={{
            width: "100%",
            padding: 12,
            background: entriKembar ? "#D5DBD7" : "#1B8A43",
            color: entriKembar ? "#8A968E" : "#fff",
            border: "none",
            borderRadius: 9,
            fontSize: 14,
            fontWeight: 700,
            cursor: entriKembar ? "not-allowed" : "pointer",
            boxShadow: entriKembar ? "none" : "0 2px 6px rgba(27,138,67,.25)",
          }}
          hoverStyle={entriKembar ? {} : { background: "#167C3C" }}
        >
          Cari Slot Kosong
        </HoverBox>
      </div>

      <div style={{ ...cardStyle, minHeight: 300 }}>
        {!result ? (
          <div
            style={{
              height: 260,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              color: "#A6B0A9",
              textAlign: "center",
            }}
          >
            <svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4-4" />
            </svg>
            <div style={{ marginTop: 14, fontSize: 13.5, fontWeight: 600 }}>
              Isi parameter lalu tekan “Cari Slot Kosong”.
            </div>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 14.5, fontWeight: 800, marginBottom: 4 }}>Slot tersedia</div>
            <div style={{ fontSize: 12, color: "#6B776F", marginBottom: 16 }}>{result.summary}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {result.rows.map((row) => (
                <div key={row.hari}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#3A463F", marginBottom: 7 }}>
                    {row.day}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {row.slots.map((s) => (
                      <HoverBox
                        key={s.start}
                        onClick={() =>
                          onUseSlot({
                            mataKuliahId,
                            kelasId,
                            dosenIds: [...dosenIds],
                            mode: "offline",
                            ruanganId: "",
                            hari: row.hari,
                            jamMulai: s.start,
                          })
                        }
                        style={{
                          padding: "8px 13px",
                          background: "#E6F3EB",
                          border: "1px solid #C4E2CE",
                          borderRadius: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: "#0F5D2C",
                          cursor: "pointer",
                        }}
                        hoverStyle={{ background: "#D8ECE0" }}
                      >
                        {s.label}
                      </HoverBox>
                    ))}
                    {row.empty && (
                      <div style={{ fontSize: 12, color: "#B0B9B2", fontStyle: "italic" }}>
                        tidak ada slot
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
