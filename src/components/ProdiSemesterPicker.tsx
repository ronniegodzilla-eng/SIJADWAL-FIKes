"use client";

import type { CSSProperties } from "react";
import type { SemFilter } from "@/lib/mkFilter";
import { Combobox, type ComboOption } from "./Combobox";

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  color: "#3A463F",
  marginBottom: 6,
};
const selStyle: CSSProperties = {
  width: "100%",
  padding: "10px 12px",
  border: "1px solid #DDE4DF",
  borderRadius: 9,
  fontSize: 13,
  background: "#fff",
  cursor: "pointer",
};

/**
 * Dua penyaring (Prodi + Semester) untuk mempersempit daftar mata kuliah
 * & kelas. Nilainya tidak ikut disimpan — hanya alat bantu memilih.
 */
export function ProdiSemesterPicker({
  prodiOptions,
  prodiId,
  onProdiChange,
  semesterList,
  sem,
  onSemChange,
  prodiLocked,
  stack,
}: {
  prodiOptions: ComboOption[];
  prodiId: string;
  onProdiChange: (v: string) => void;
  semesterList: number[];
  sem: SemFilter;
  onSemChange: (v: SemFilter) => void;
  /** Petugas: prodi terkunci ke prodinya sendiri. */
  prodiLocked?: boolean;
  /** true = susun vertikal (panel sempit), false = berdampingan. */
  stack?: boolean;
}) {
  return (
    <div
      style={
        stack
          ? { display: "flex", flexDirection: "column", gap: 14 }
          : { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }
      }
    >
      <div>
        <label style={labelStyle}>Prodi</label>
        <Combobox
          value={prodiId}
          options={prodiOptions}
          onChange={onProdiChange}
          placeholder="— pilih prodi —"
          disabled={prodiLocked}
        />
      </div>
      <div>
        <label style={labelStyle}>Semester</label>
        <select
          value={sem}
          onChange={(e) =>
            onSemChange(e.target.value === "" ? "" : Number(e.target.value))
          }
          style={selStyle}
        >
          <option value="">— Semua semester —</option>
          {semesterList.map((s) => (
            <option key={s} value={s}>
              Semester {s}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
