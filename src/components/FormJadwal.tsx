"use client";

import { useState, type CSSProperties } from "react";
import type { FormDraft, JadwalRaw, Jadwal } from "@/lib/types";
import { Catalog, dosenById, dosenShort, mkById, sudahDijadwalkan, tanpaRuangan } from "@/lib/catalog";
import { DAYS, MENIT_PER_SKS } from "@/lib/config";
import { m2t, m2hhmm, hhmm2m } from "@/lib/time";
import { validate } from "@/lib/validation";
import { segStyle } from "@/lib/ui";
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
  entriRencanaUntuk,
  type SemFilter,
} from "@/lib/mkFilter";

interface Props {
  catalog: Catalog;
  jadwal: Jadwal[];
  isAdmin: boolean;
  myProdi: string | null;
  editId: string | null;
  initialForm: FormDraft;
  userId: string;
  onSave: (entry: JadwalRaw) => void;
  onClose: () => void;
}

const labelStyle: CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  color: "#3A463F",
  marginBottom: 6,
};
const hintStyle: CSSProperties = {
  fontSize: 11.5,
  color: "#6B776F",
  marginTop: 6,
  lineHeight: 1.45,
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

export default function FormJadwal(p: Props) {
  const [form, setForm] = useState<FormDraft>(p.initialForm);
  const [overrideChecked, setOverrideChecked] = useState(false);

  // Filter pembantu (tidak ikut disimpan) — mempersempit daftar mata kuliah
  // agar petugas tidak salah pilih MK bernama sama dari prodi lain.
  const initialMk = mkById(p.catalog, p.initialForm.mataKuliahId);
  // Saat mengedit, prodi diambil dari KELAS entri (menentukan kepemilikan);
  // mata kuliah umum bisa dipakai beberapa prodi jadi tak bisa jadi acuan.
  const initialKelas = p.catalog.kelas.find((k) => k.id === p.initialForm.kelasId);
  const [filterProdiId, setFilterProdiId] = useState<string>(
    initialKelas?.prodiId ??
      initialMk?.prodiIds[0] ??
      p.myProdi ??
      p.catalog.prodi[0]?.id ??
      ""
  );
  const [filterSem, setFilterSem] = useState<number | "">(initialMk?.sem ?? "");

  const upd = (patch: Partial<FormDraft>) => {
    setForm((f) => ({ ...f, ...patch }));
    setOverrideChecked(false);
  };

  const mkSel = mkById(p.catalog, form.mataKuliahId);

  // ── Ikatan dengan Perencanaan Dosen ─────────────────────────────────
  // Rencana dan jadwal adalah entri yang sama (rencana = entri tanpa jam).
  // Bila pasangan mata kuliah + kelas sudah direncanakan, formulir ini
  // MENGISI JAM entri itu — bukan membuat entri baru — dan dosennya
  // mengikuti perencanaan. Mengganti pengampu dilakukan di Perencanaan
  // Dosen, yang memeriksa bentrok jadwal yang sudah berjam.
  const asal = p.editId ? p.jadwal.find((j) => j.id === p.editId) : undefined;
  const rencana = p.editId
    ? undefined
    : entriRencanaUntuk(p.jadwal, form.mataKuliahId, form.kelasId);
  const targetId = p.editId ?? rencana?.id ?? null;
  const sumberDosen =
    rencana ??
    (asal && asal.mkId === form.mataKuliahId && asal.kelasId === form.kelasId
      ? asal
      : undefined);
  const dosenTerkunci = sumberDosen?.dosenIds.length ? sumberDosen.dosenIds : null;
  const formEff: FormDraft = dosenTerkunci ? { ...form, dosenIds: dosenTerkunci } : form;

  const val = validate(p.catalog, p.jadwal, formEff, targetId);
  const hasWarning = val.warnings.length > 0;
  const valClean =
    val.complete && val.conflicts.length === 0 && val.warnings.length === 0;
  const blocked =
    val.conflicts.length > 0 ||
    (hasWarning && !overrideChecked) ||
    !val.complete;

  const prodiOptions = prodiOptionsFor(p.catalog, p.isAdmin, p.myProdi);
  const semesterList = semesterListFor(p.catalog, filterProdiId);
  const sudahTerjadwal = mkTerjadwalUntukKelas(p.jadwal, form.kelasId, p.editId);
  // Mata kuliah yang sudah direncanakan (punya dosen, belum berjam) untuk
  // kelas terpilih: ditaruh paling atas, lengkap dengan nama pengampunya.
  const rencanaKelas = new Map<string, Jadwal>();
  if (form.kelasId)
    for (const j of p.jadwal)
      if (j.kelasId === form.kelasId && !sudahDijadwalkan(j) && j.dosenIds.length)
        rencanaKelas.set(j.mkId, j);
  const mkOptions = mkOptionsFor(
    p.catalog,
    filterProdiId,
    filterSem,
    form.mataKuliahId,
    sudahTerjadwal
  )
    .map((o) => {
      const r = rencanaKelas.get(o.value);
      return r
        ? {
            ...o,
            label: `${o.label} — rencana: ${r.dosenIds
              .map((id) => dosenShort(p.catalog, id))
              .join(" / ")}`,
          }
        : o;
    })
    .sort(
      (a, b) => Number(rencanaKelas.has(b.value)) - Number(rencanaKelas.has(a.value))
    );
  const jmlRencana = mkOptions.filter((o) => rencanaKelas.has(o.value)).length;
  const kelasOptions = kelasOptionsFor(p.catalog, filterProdiId, filterSem, form.kelasId);

  // Data nonaktif disembunyikan, kecuali yang sedang terpilih (agar entri lama
  // tetap utuh saat diedit).
  const dosenOptions = p.catalog.dosen.filter(
    (d) => d.aktif !== false || form.dosenIds.includes(d.id)
  );
  const ruanganOptions = p.catalog.ruangan.filter(
    (r) => r.aktif !== false || r.id === form.ruanganId
  );

  /** Ganti prodi → kosongkan MK & kelas (keduanya milik prodi lama). */
  function changeProdi(v: string) {
    setFilterProdiId(v);
    setFilterSem("");
    upd({ mataKuliahId: "", kelasId: "" });
  }
  /** Ganti semester → kosongkan pilihan yang tak lagi cocok dengan filter. */
  function changeSem(s: SemFilter) {
    setFilterSem(s);
    if (s === "") return;
    const kelasSel = p.catalog.kelas.find((k) => k.id === form.kelasId);
    upd({
      ...(mkSel && mkSel.sem !== s ? { mataKuliahId: "" } : {}),
      ...(kelasSel && kelasSel.sem !== s ? { kelasId: "" } : {}),
    });
  }

  /**
   * Pilih kelas → semester ikut kelas itu, supaya daftar mata kuliah hanya
   * berisi mata kuliah semester kelas tersebut (bukan seluruh prodi).
   */
  function pilihKelas(v: string) {
    const k = p.catalog.kelas.find((x) => x.id === v);
    if (k && filterSem !== k.sem) {
      setFilterSem(k.sem);
      upd({ kelasId: v, ...(mkSel && mkSel.sem !== k.sem ? { mataKuliahId: "" } : {}) });
    } else upd({ kelasId: v });
  }

  function save() {
    if (blocked) return;
    const overrides = val.warnings.map((w) => ({
      kode: w.kode,
      userId: p.userId,
      timestamp: Date.now(),
    }));
    const entry: JadwalRaw = {
      id: targetId || `j${Date.now()}`,
      mkId: form.mataKuliahId,
      kelasId: form.kelasId,
      dosenIds: [...formEff.dosenIds],
      mode: form.mode,
      ruanganId: tanpaRuangan(form.mode) ? null : form.ruanganId || null,
      hari: Number(form.hari),
      jamMulai: form.jamMulai,
      overrideWarnings: overrides,
    };
    p.onSave(entry);
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(15,40,25,.42)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "40px 20px",
        overflow: "auto",
        animation: "sjOverlay .15s ease",
      }}
      onClick={p.onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 760,
          background: "#fff",
          borderRadius: 16,
          boxShadow: "0 24px 60px rgba(0,0,0,.28)",
          animation: "sjPanel .2s ease",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 24px",
            borderBottom: "1px solid #E9EDEA",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: 16.5, fontWeight: 800, letterSpacing: "-.01em" }}>
              {p.editId ? "Edit Jadwal" : "Tambah Jadwal Baru"}
            </div>
            <div style={{ fontSize: 12, color: rencana ? "#1B8A43" : "#6B776F", fontWeight: rencana ? 600 : 400 }}>
              {rencana
                ? "Mengisi jam untuk entri dari Perencanaan Dosen."
                : "Validasi bentrok berjalan otomatis saat field lengkap."}
            </div>
          </div>
          <HoverBox
            onClick={p.onClose}
            style={{ cursor: "pointer", color: "#9AA69E", display: "flex" }}
            hoverStyle={{ color: "#17251C" }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </HoverBox>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 300px" }}>
          {/* Field kiri */}
          <div
            style={{
              padding: "22px 24px",
              display: "flex",
              flexDirection: "column",
              gap: 15,
              borderRight: "1px solid #EEF1EF",
            }}
          >
            {/* Penyaring daftar mata kuliah & kelas — tidak ikut disimpan */}
            <ProdiSemesterPicker
              prodiOptions={prodiOptions}
              prodiId={filterProdiId}
              onProdiChange={changeProdi}
              semesterList={semesterList}
              sem={filterSem}
              onSemChange={changeSem}
              prodiLocked={!p.isAdmin}
            />

            <div>
              <label style={labelStyle}>
                Kelas / rombel{" "}
                <span style={{ color: "#9AA69E", fontWeight: 500 }}>
                  ({kelasOptions.length})
                </span>
              </label>
              <Combobox
                value={form.kelasId}
                options={kelasOptions}
                onChange={pilihKelas}
                placeholder="— pilih kelas —"
              />
            </div>

            <div>
              <label style={labelStyle}>
                Mata kuliah{" "}
                <span style={{ color: "#9AA69E", fontWeight: 500 }}>
                  {form.kelasId
                    ? `(${jmlRencana} direncanakan · ${mkOptions.length} total)`
                    : `(${mkOptions.length} tersedia)`}
                </span>
              </label>
              <Combobox
                value={form.mataKuliahId}
                options={mkOptions}
                onChange={(v) => upd({ mataKuliahId: v })}
                placeholder="— pilih mata kuliah —"
              />
              {!form.kelasId && (
                <div style={hintStyle}>
                  Pilih kelas dulu — mata kuliah yang sudah direncanakan untuk kelas itu
                  muncul paling atas beserta dosennya.
                </div>
              )}
            </div>

            <div>
              <label style={labelStyle}>
                Dosen{" "}
                <span style={{ color: "#9AA69E", fontWeight: 500 }}>
                  {dosenTerkunci
                    ? "(dari Perencanaan Dosen)"
                    : "(klik “+ Tambah dosen” untuk team teaching)"}
                </span>
              </label>
              {dosenTerkunci ? (
                <>
                  <div
                    style={{
                      padding: "10px 12px",
                      background: "#F1F4F2",
                      border: "1px solid #DDE4DF",
                      borderRadius: 9,
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#17251C",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#6B776F" strokeWidth="2.4" style={{ flexShrink: 0 }}>
                      <rect x="5" y="11" width="14" height="10" rx="2" />
                      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                    </svg>
                    {dosenTerkunci.map((id) => dosenById(p.catalog, id)?.nama ?? id).join(" / ")}
                  </div>
                  <div style={hintStyle}>
                    Pengampu mengikuti Perencanaan Dosen. Untuk menggantinya, ubah di menu
                    Perencanaan Dosen (Kaprodi/Admin) — jadwal ini ikut berubah dan
                    diperiksa bentroknya.
                  </div>
                </>
              ) : (
                <>
                  <DosenPicker
                    dosen={dosenOptions}
                    selectedIds={form.dosenIds}
                    onChange={(ids) => upd({ dosenIds: ids })}
                  />
                  {form.kelasId && form.mataKuliahId && (
                    <div style={hintStyle}>
                      Mata kuliah ini belum direncanakan untuk kelas tersebut — pilih
                      dosennya di sini; setelah disimpan ia otomatis tercatat di
                      Perencanaan Dosen.
                    </div>
                  )}
                </>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Mode</label>
                <div style={{ display: "flex", background: "#F1F4F2", borderRadius: 9, padding: 3 }}>
                  <div onClick={() => upd({ mode: "offline" })} style={segStyle(form.mode === "offline")}>
                    Offline
                  </div>
                  <div
                    onClick={() => upd({ mode: "online", ruanganId: "" })}
                    style={segStyle(form.mode === "online")}
                  >
                    Online
                  </div>
                  <div
                    onClick={() => upd({ mode: "hybrid", ruanganId: "" })}
                    style={segStyle(form.mode === "hybrid")}
                  >
                    Hybrid
                  </div>
                </div>
              </div>
              {!tanpaRuangan(form.mode) ? (
                <div>
                  <label style={labelStyle}>Ruangan</label>
                  <Combobox
                    value={form.ruanganId}
                    options={ruanganOptions.map((r) => ({
                      value: r.id,
                      label: `${r.kode} — ${r.gedung}`,
                    }))}
                    onChange={(v) => upd({ ruanganId: v })}
                    placeholder="— pilih ruangan —"
                  />
                </div>
              ) : (
                <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 4 }}>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: "#6B776F",
                      background: "#F1F4F2",
                      padding: "9px 12px",
                      borderRadius: 8,
                      width: "100%",
                    }}
                  >
                    Mode {form.mode} — ruangan tidak diperlukan.
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Hari</label>
                <select
                  value={form.hari}
                  onChange={(e) => upd({ hari: Number(e.target.value) })}
                  style={selStyle}
                >
                  {form.hari === 0 && <option value={0}>— belum dijadwalkan —</option>}
                  {[1, 2, 3, 4, 5, 6].map((d) => (
                    <option key={d} value={d}>
                      {DAYS[d]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Jam mulai</label>
                <input
                  type="time"
                  value={m2hhmm(form.jamMulai)}
                  onChange={(e) => e.target.value && upd({ jamMulai: hhmm2m(e.target.value) })}
                  style={{ ...selStyle, cursor: "text" }}
                />
              </div>
              <div>
                <label style={labelStyle}>
                  Jam selesai <span style={{ color: "#9AA69E", fontWeight: 500 }}>(otomatis)</span>
                </label>
                <div
                  style={{
                    padding: "10px 12px",
                    background: "#F1F4F2",
                    borderRadius: 9,
                    fontSize: 13,
                    fontWeight: 700,
                    color: "#3A463F",
                  }}
                >
                  {mkSel ? m2t(form.jamMulai + mkSel.sks * MENIT_PER_SKS) : "—"}
                </div>
              </div>
            </div>
          </div>

          {/* Panel validasi */}
          <div
            style={{
              padding: "22px 20px",
              background: "#FAFBFA",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: "#6B776F",
                letterSpacing: ".04em",
                marginBottom: 12,
              }}
            >
              HASIL VALIDASI
            </div>
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10, overflow: "auto" }}>
              {valClean && (
                <div
                  style={{
                    padding: 13,
                    background: "#E6F3EB",
                    border: "1px solid #C4E2CE",
                    borderRadius: 10,
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1B8A43" strokeWidth="2.4" style={{ flexShrink: 0, marginTop: 1 }}>
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                  <div style={{ fontSize: 12.5, color: "#0F5D2C", fontWeight: 600, lineHeight: 1.45 }}>
                    Tidak ada bentrok. Jadwal aman disimpan.
                  </div>
                </div>
              )}
              {!val.complete && (
                <div style={{ fontSize: 12.5, color: "#A6B0A9", lineHeight: 1.5, padding: "6px 2px" }}>
                  Lengkapi mata kuliah, dosen, hari &amp; jam mulai untuk menjalankan
                  validasi.
                </div>
              )}
              {val.conflicts.map((c, i) => (
                <div
                  key={i}
                  style={{
                    padding: 12,
                    background: "#FDECEC",
                    border: "1px solid #F3C7C7",
                    borderLeft: "3px solid #D64545",
                    borderRadius: 9,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 800,
                      color: "#C4363B",
                      marginBottom: 5,
                    }}
                  >
                    <span style={{ background: "#D64545", color: "#fff", padding: "1px 6px", borderRadius: 5 }}>
                      {c.kode}
                    </span>
                    {c.judul}
                  </div>
                  <div style={{ fontSize: 12, color: "#7C2A2E", lineHeight: 1.5 }}>{c.detail}</div>
                </div>
              ))}
              {val.warnings.map((w, i) => (
                <div
                  key={i}
                  style={{
                    padding: 12,
                    background: "#FBF3E0",
                    border: "1px solid #ECDCB0",
                    borderLeft: "3px solid #E0A100",
                    borderRadius: 9,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 800,
                      color: "#A87400",
                      marginBottom: 5,
                    }}
                  >
                    <span style={{ background: "#E0A100", color: "#fff", padding: "1px 6px", borderRadius: 5 }}>
                      {w.kode}
                    </span>
                    {w.judul}
                  </div>
                  <div style={{ fontSize: 12, color: "#7A5B12", lineHeight: 1.5 }}>{w.detail}</div>
                </div>
              ))}
              {hasWarning && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 11.5,
                    color: "#7A5B12",
                    marginTop: 2,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={overrideChecked}
                    onChange={() => setOverrideChecked((v) => !v)}
                    style={{ width: 15, height: 15, accentColor: "#E0A100" }}
                  />
                  Simpan tetap &amp; catat override
                </label>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
              <button
                onClick={save}
                disabled={blocked}
                style={{
                  width: "100%",
                  padding: 12,
                  border: "none",
                  borderRadius: 9,
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: blocked ? "not-allowed" : "pointer",
                  background: blocked ? "#D5DBD7" : "#1B8A43",
                  color: blocked ? "#8A968E" : "#fff",
                  boxShadow: blocked ? "none" : "0 2px 6px rgba(27,138,67,.28)",
                }}
              >
                {val.conflicts.length > 0
                  ? "Tidak dapat disimpan — ada bentrok"
                  : p.editId
                  ? "Simpan Perubahan"
                  : "Simpan Jadwal"}
              </button>
              <HoverBox
                as="button"
                onClick={p.onClose}
                style={{
                  width: "100%",
                  padding: 11,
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
        </div>
      </div>
    </div>
  );
}
