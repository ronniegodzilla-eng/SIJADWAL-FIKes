"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { Jadwal, JadwalRaw, MataKuliah, PengaturanFakultas } from "@/lib/types";
import { Catalog, dosenById, sudahDijadwalkan } from "@/lib/catalog";
import { BATAS_SKS, DAYS } from "@/lib/config";
import { m2t, fmtSks } from "@/lib/time";
import { hitungBeban } from "@/lib/beban";
import { prodiOptionsFor, semesterListFor, type SemFilter } from "@/lib/mkFilter";
import { ProdiSemesterPicker } from "./ProdiSemesterPicker";
import { DosenPicker } from "./DosenPicker";
import { Combobox, type ComboOption } from "./Combobox";
import { HoverBox } from "./primitives";
import { card, greenBtn } from "@/lib/ui";
import { eksporRencanaExcel, eksporRencanaPdf, type CakupanRencana } from "@/lib/eksporRencana";
import { validate } from "@/lib/validation";
import { GantiPengampuBentrok } from "./GantiPengampuBentrok";

// Perencanaan pengampu & tim teaching (matriks mata kuliah x kelas).
//
// Mengedit entri jadwal yang sama dengan Grid Mingguan — bukan salinan —
// sehingga beban SKS di sini, di Rekap Beban Dosen, dan di ekspor selalu
// satu angka. Entri yang dibuat dari sini belum punya jam (hari = 0);
// jamnya diisi belakangan lewat Grid Mingguan atau Cari Slot Kosong.

interface Props {
  catalog: Catalog;
  jadwal: Jadwal[];
  isAdmin: boolean;
  myProdi: string | null;
  readOnly?: boolean;
  /** Untuk judul & nama berkas ekspor. */
  periodeNama: string;
  /** Nama & NIP Dekan untuk tanda tangan PDF. */
  pengaturanFakultas: PengaturanFakultas;
  /** Dicatat pada override peringatan saat jadwal dipindah karena ganti pengampu. */
  userId: string;
  onSimpan: (entry: JadwalRaw) => Promise<void>;
  onHapus: (id: string) => Promise<void>;
}

/** Kunci identitas satu tim pengampu, tidak bergantung urutan. */
const kunciTim = (ids: string[]) => [...ids].sort().join("+");

/** "K3-1A1" -> "1A1" supaya kolom matriks tetap sempit. */
const kelasPendek = (nama: string) => nama.replace(/^[^-]*-/, "");

const th: CSSProperties = {
  padding: "7px 8px",
  fontSize: 11,
  fontWeight: 700,
  color: "#6B776F",
  borderBottom: "1px solid #E9EDEA",
  whiteSpace: "nowrap",
};
const td: CSSProperties = {
  padding: "6px 8px",
  fontSize: 12.5,
  borderBottom: "1px solid #F2F4F2",
};
const labelFilter: CSSProperties = {
  display: "block",
  fontSize: 12,
  fontWeight: 700,
  color: "#3A463F",
  marginBottom: 6,
};

export default function PerencanaanDosen(p: Props) {
  const { catalog, jadwal } = p;
  const bisaUbah = !p.readOnly;

  const prodiOptions = prodiOptionsFor(catalog, p.isAdmin, p.myProdi);
  const [prodiId, setProdiId] = useState(p.myProdi ?? catalog.prodi[0]?.id ?? "");
  const semesterList = semesterListFor(catalog, prodiId);
  const [sem, setSem] = useState<SemFilter>(semesterList[0] ?? "");
  const [cariDosen, setCariDosen] = useState("");
  const [tambahUntukMk, setTambahUntukMk] = useState<MataKuliah | null>(null);
  const [sibuk, setSibuk] = useState(false);
  /** Tim yang baru ditambahkan tapi belum punya satu pun kelas. */
  const [timDraf, setTimDraf] = useState<Record<string, string[][]>>({});

  // Penyaring tambahan di dalam prodi & semester terpilih. "" = semua.
  // Ketiganya saling mempersempit matriks yang sama: mata kuliah memangkas
  // baris, kelas memangkas kolom, dosen memangkas keduanya (hanya mata
  // kuliah yang ia ampu, dan hanya baris timnya).
  const [fMk, setFMk] = useState("");
  const [fKelas, setFKelas] = useState("");
  const [fDosen, setFDosen] = useState("");
  const adaFilter = !!(fMk || fKelas || fDosen);
  const bersihkanFilter = () => {
    setFMk("");
    setFKelas("");
    setFDosen("");
  };

  // Ekspor: "ini" = semester terpilih apa adanya di layar (termasuk filter);
  // "semua" = seluruh semester prodi — filter mata kuliah & kelas tidak
  // berlaku di sana karena keduanya milik satu semester, filter dosen tetap.
  const [cakupanEkspor, setCakupanEkspor] = useState<"ini" | "semua">("ini");
  const [sibukEkspor, setSibukEkspor] = useState<"" | "pdf" | "excel">("");

  async function ekspor(format: "pdf" | "excel") {
    if (sem === "" || sibukEkspor) return;
    const c: CakupanRencana =
      cakupanEkspor === "semua"
        ? { prodiId, semester: "semua", dosenId: fDosen || undefined }
        : {
            prodiId,
            semester: sem,
            mkId: fMk || undefined,
            kelasId: fKelas || undefined,
            dosenId: fDosen || undefined,
          };
    setSibukEkspor(format);
    try {
      if (format === "pdf")
        await eksporRencanaPdf(catalog, jadwal, c, p.periodeNama, p.pengaturanFakultas);
      else await eksporRencanaExcel(catalog, jadwal, c, p.periodeNama);
    } catch (err) {
      window.alert(`Ekspor gagal: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSibukEkspor("");
    }
  }

  function gantiProdi(v: string) {
    setProdiId(v);
    const daftar = semesterListFor(catalog, v);
    setSem(daftar[0] ?? "");
    setTimDraf({});
    bersihkanFilter();
  }

  function gantiSem(s: SemFilter) {
    setSem(s);
    // Mata kuliah & kelas terpilih belum tentu ada di semester baru.
    setFMk("");
    setFKelas("");
  }

  const mkList = useMemo(
    () =>
      catalog.mk
        .filter((m) => m.prodiIds.includes(prodiId))
        .filter((m) => sem === "" || m.sem === sem)
        .filter((m) => m.aktif !== false)
        .sort((a, b) => a.kode.localeCompare(b.kode)),
    [catalog.mk, prodiId, sem]
  );
  const kelasList = useMemo(
    () =>
      catalog.kelas
        .filter((k) => k.prodiId === prodiId)
        .filter((k) => sem === "" || k.sem === sem)
        .filter((k) => k.aktif !== false)
        .sort((a, b) => a.nama.localeCompare(b.nama, "id", { numeric: true })),
    [catalog.kelas, prodiId, sem]
  );

  /** Kolom matriks setelah filter kelas. */
  const kelasTampil = useMemo(
    () => kelasList.filter((k) => !fKelas || k.id === fKelas),
    [kelasList, fKelas]
  );

  const semuaOpsi = (daftar: ComboOption[], labelSemua: string): ComboOption[] => [
    { value: "", label: labelSemua },
    ...daftar,
  ];
  const mkOptions = semuaOpsi(
    mkList.map((m) => ({ value: m.id, label: `${m.kode} — ${m.nama}` })),
    "— Semua mata kuliah —"
  );
  const kelasOptions = semuaOpsi(
    kelasList.map((k) => ({ value: k.id, label: k.nama })),
    "— Semua kelas —"
  );
  // Seluruh dosen aktif fakultas: tim teaching boleh lintas prodi.
  const dosenOptions = semuaOpsi(
    catalog.dosen
      .filter((d) => d.aktif !== false)
      .map((d) => ({ value: d.id, label: d.nama }))
      .sort((a, b) => a.label.localeCompare(b.label, "id")),
    "— Semua dosen —"
  );

  const beban = useMemo(() => hitungBeban(catalog, jadwal), [catalog, jadwal]);
  const bebanTampil = beban
    .filter((b) => !fDosen || b.id === fDosen)
    .filter((b) => b.entri > 0 || b.nama.toLowerCase().includes(cariDosen.toLowerCase()))
    .filter((b) => !cariDosen || b.nama.toLowerCase().includes(cariDosen.toLowerCase()));
  const jumlahLewat = beban.filter((b) => b.dibagi > BATAS_SKS).length;

  /** Entri untuk satu sel matriks (satu mata kuliah pada satu kelas). */
  const entriSel = (mkId: string, kelasId: string) =>
    jadwal.find((j) => j.mkId === mkId && j.kelasId === kelasId);

  /** Baris pengampu untuk satu mata kuliah: dari entri + tim draf. */
  function barisTim(m: MataKuliah) {
    const peta = new Map<string, { ids: string[]; kelas: Map<string, Jadwal> }>();
    for (const k of kelasTampil) {
      const e = entriSel(m.id, k.id);
      if (!e || !e.dosenIds.length) continue;
      const kunci = kunciTim(e.dosenIds);
      if (!peta.has(kunci)) peta.set(kunci, { ids: [...e.dosenIds], kelas: new Map() });
      peta.get(kunci)!.kelas.set(k.id, e);
    }
    for (const ids of timDraf[m.id] ?? []) {
      const kunci = kunciTim(ids);
      if (!peta.has(kunci)) peta.set(kunci, { ids, kelas: new Map() });
    }
    // Filter dosen: hanya baris tim yang memuat dosen itu.
    const semua = [...peta.values()];
    return fDosen ? semua.filter((t) => t.ids.includes(fDosen)) : semua;
  }

  /**
   * Baris matriks setelah filter mata kuliah & dosen. Menyaring dosen berarti
   * menyembunyikan mata kuliah yang tidak ia ampu sama sekali — pertanyaan
   * yang dijawab layar ini adalah "dosen itu mengampu apa saja".
   */
  const mkTampil = mkList
    .filter((m) => !fMk || m.id === fMk)
    .filter((m) => !fDosen || barisTim(m).length > 0);

  // Ganti pengampu yang bentrok dengan jam entri → wajib pindah slot dulu.
  const [gantiBentrok, setGantiBentrok] = useState<{ entri: Jadwal; dosenBaru: string[] } | null>(
    null
  );

  async function klikSel(m: MataKuliah, timIds: string[], kelasId: string) {
    if (!bisaUbah || sibuk) return;
    const ada = entriSel(m.id, kelasId);
    const milikTimIni = ada && kunciTim(ada.dosenIds) === kunciTim(timIds);

    if (ada && milikTimIni) {
      if (sudahDijadwalkan(ada)) {
        const ok = window.confirm(
          `Entri ini sudah dijadwalkan ${DAYS[ada.hari]} ${m2t(ada.jamMulai)}–${m2t(
            ada.jamSelesai
          )}.\n\nMelepas pengampunya berarti menghapus entri itu beserta jamnya. Lanjutkan?`
        );
        if (!ok) return;
      }
      setSibuk(true);
      try {
        await p.onHapus(ada.id);
      } finally {
        setSibuk(false);
      }
      return;
    }

    // Entri sudah berjam dan pengampunya diganti: jadwal ikut berubah, jadi
    // periksa dulu apakah pengampu baru bentrok pada jam itu. Bila ya,
    // penggantian ditahan sampai slot baru dipilih (atau jamnya dilepas).
    if (ada && sudahDijadwalkan(ada)) {
      const v = validate(
        catalog,
        jadwal,
        {
          mataKuliahId: ada.mkId,
          kelasId: ada.kelasId,
          dosenIds: timIds,
          mode: ada.mode,
          ruanganId: ada.ruanganId ?? "",
          hari: ada.hari,
          jamMulai: ada.jamMulai,
        },
        ada.id
      );
      if (v.conflicts.length) {
        setGantiBentrok({ entri: ada, dosenBaru: [...timIds] });
        return;
      }
    }

    setSibuk(true);
    try {
      const raw: JadwalRaw = ada
        ? {
            // Pindah pengampu — hari, jam, ruangan dipertahankan apa adanya.
            id: ada.id,
            mkId: ada.mkId,
            kelasId: ada.kelasId,
            dosenIds: [...timIds],
            mode: ada.mode,
            ruanganId: ada.ruanganId,
            hari: ada.hari,
            jamMulai: ada.jamMulai,
            overrideWarnings: ada.overrideWarnings,
          }
        : {
            // Entri baru: pengampu sudah jelas, jamnya menyusul.
            id: `j${Date.now()}`,
            mkId: m.id,
            kelasId,
            dosenIds: [...timIds],
            mode: "offline",
            ruanganId: null,
            hari: 0,
            jamMulai: 0,
          };
      await p.onSimpan(raw);
    } finally {
      setSibuk(false);
    }
  }

  const belumPilihSemester = sem === "";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 320px", gap: 18, alignItems: "start" }}>
      {/* ── Matriks ─────────────────────────────────────────────── */}
      <div style={{ minWidth: 0 }}>
        <div style={{ ...card, padding: 16, marginBottom: 16 }}>
          <ProdiSemesterPicker
            prodiOptions={prodiOptions}
            prodiId={prodiId}
            onProdiChange={gantiProdi}
            semesterList={semesterList}
            sem={sem}
            onSemChange={gantiSem}
            prodiLocked={!p.isAdmin}
          />

          {!belumPilihSemester && (
            <>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr 1fr",
                  gap: 12,
                  marginTop: 12,
                }}
              >
                <div>
                  <label style={labelFilter}>Mata kuliah</label>
                  <Combobox value={fMk} options={mkOptions} onChange={setFMk} />
                </div>
                <div>
                  <label style={labelFilter}>Kelas</label>
                  <Combobox value={fKelas} options={kelasOptions} onChange={setFKelas} />
                </div>
                <div>
                  <label style={labelFilter}>Dosen</label>
                  <Combobox value={fDosen} options={dosenOptions} onChange={setFDosen} />
                </div>
              </div>

              {adaFilter && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    marginTop: 10,
                    fontSize: 12,
                    color: "#6B776F",
                  }}
                >
                  <span>
                    Menampilkan {mkTampil.length} dari {mkList.length} mata kuliah
                    {fKelas ? ` · 1 dari ${kelasList.length} kelas` : ""}
                  </span>
                  <HoverBox
                    as="button"
                    onClick={bersihkanFilter}
                    style={{
                      padding: "5px 10px",
                      borderRadius: 7,
                      border: "1px solid #DDE4DF",
                      background: "#fff",
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: "#3A463F",
                      cursor: "pointer",
                    }}
                    hoverStyle={{ borderColor: "#1B8A43" }}
                  >
                    Bersihkan filter
                  </HoverBox>
                </div>
              )}
            </>
          )}

          {!belumPilihSemester && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 12,
                paddingTop: 12,
                borderTop: "1px solid #EEF1EF",
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: "#3A463F" }}>Ekspor</span>
              <select
                value={cakupanEkspor}
                onChange={(ev) => setCakupanEkspor(ev.target.value as "ini" | "semua")}
                style={{
                  padding: "6px 9px",
                  borderRadius: 7,
                  border: "1px solid #DDE4DF",
                  background: "#fff",
                  fontSize: 12,
                  color: "#17251C",
                }}
              >
                <option value="ini">
                  Semester {sem}
                  {adaFilter ? " — sesuai filter" : ""}
                </option>
                <option value="semua">
                  Semua semester prodi ini{fDosen ? " — dosen terpilih" : ""}
                </option>
              </select>
              {(["pdf", "excel"] as const).map((f) => (
                <HoverBox
                  key={f}
                  as="button"
                  onClick={() => ekspor(f)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "6px 12px",
                    borderRadius: 7,
                    border: "1px solid #1B8A43",
                    background: "#fff",
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#1B8A43",
                    cursor: sibukEkspor ? "wait" : "pointer",
                    opacity: sibukEkspor && sibukEkspor !== f ? 0.5 : 1,
                  }}
                  hoverStyle={{ background: "#E6F3EB" }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M12 3v13m0 0-4-4m4 4 4-4M5 21h14" />
                  </svg>
                  {sibukEkspor === f ? "Menyiapkan…" : f === "pdf" ? "PDF" : "Excel"}
                </HoverBox>
              ))}
              {cakupanEkspor === "semua" && (fMk || fKelas) && (
                <span style={{ fontSize: 11.5, color: "#A87400" }}>
                  Filter mata kuliah &amp; kelas tidak berlaku untuk semua semester.
                </span>
              )}
            </div>
          )}

          <div style={{ fontSize: 12, color: "#6B776F", marginTop: 12, lineHeight: 1.5 }}>
            Klik kotak untuk menetapkan pengampu pada kelas itu. Kotak bertanda ✓ milik baris
            tersebut — klik lagi untuk melepas. Kotak bertitik berarti kelas itu sudah diampu
            tim lain; mengkliknya memindahkan kelas tersebut ke baris ini.
          </div>
        </div>

        {p.readOnly && (
          <div
            style={{
              ...card,
              padding: "10px 14px",
              marginBottom: 14,
              fontSize: 12.5,
              fontWeight: 600,
              color: "#A87400",
              background: "#FBF3E0",
              border: "1px solid #ECDCB0",
            }}
          >
            Periode non-aktif — perencanaan hanya bisa dilihat.
          </div>
        )}

        {belumPilihSemester ? (
          <div style={{ ...card, padding: 40, textAlign: "center", color: "#9AA69E", fontSize: 13 }}>
            Pilih semester dulu — matriks seluruh semester sekaligus terlalu lebar untuk dibaca.
          </div>
        ) : mkList.length === 0 || kelasList.length === 0 ? (
          <div style={{ ...card, padding: 40, textAlign: "center", color: "#9AA69E", fontSize: 13 }}>
            Belum ada mata kuliah atau kelas pada prodi &amp; semester ini.
          </div>
        ) : mkTampil.length === 0 ? (
          <div style={{ ...card, padding: 40, textAlign: "center", color: "#9AA69E", fontSize: 13 }}>
            Tidak ada yang cocok dengan filter ini.
            {fDosen && " Dosen itu belum mengampu mata kuliah apa pun di semester ini."}
          </div>
        ) : (
          mkTampil.map((m) => {
            const tim = barisTim(m);
            const terisi = kelasTampil.filter((k) => entriSel(m.id, k.id)).length;
            return (
              <div key={m.id} style={{ ...card, marginBottom: 14, overflow: "hidden" }}>
                {/* Ringkasan mata kuliah — angka yang diminta di perencanaan */}
                <div
                  style={{
                    padding: "12px 16px",
                    background: "#FAFBFA",
                    borderBottom: "1px solid #E9EDEA",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800 }}>{m.nama}</div>
                    <div style={{ fontSize: 11.5, color: "#9AA69E", marginTop: 1 }}>
                      {m.kode} · {m.sks} SKS
                    </div>
                  </div>
                  <Angka label="Kelas" nilai={`${terisi}/${kelasTampil.length}`} />
                  <Angka label="Total SKS" nilai={fmtSks(terisi * m.sks)} />
                  <Angka label="Pengampu" nilai={String(tim.length)} />
                  {bisaUbah && (
                    <HoverBox
                      as="button"
                      onClick={() => setTambahUntukMk(m)}
                      style={{ ...greenBtn, padding: "7px 12px", fontSize: 12 }}
                      hoverStyle={{ background: "#167C3C" }}
                    >
                      + Pengampu
                    </HoverBox>
                  )}
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead>
                      <tr>
                        <th style={{ ...th, textAlign: "left", minWidth: 210 }}>DOSEN / TIM</th>
                        <th style={{ ...th, textAlign: "center" }}>SKS</th>
                        {kelasTampil.map((k) => (
                          <th key={k.id} style={{ ...th, textAlign: "center", minWidth: 44 }} title={k.nama}>
                            {kelasPendek(k.nama)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {tim.length === 0 && (
                        <tr>
                          <td
                            style={{ ...td, color: "#B0B9B2", fontStyle: "italic" }}
                            colSpan={kelasTampil.length + 2}
                          >
                            Belum ada pengampu — tekan “+ Pengampu” lalu klik kelasnya.
                          </td>
                        </tr>
                      )}
                      {tim.map((t) => {
                        const sksTim = t.kelas.size * (m.sks / Math.max(t.ids.length, 1));
                        return (
                          <tr key={kunciTim(t.ids)}>
                            <td style={{ ...td, fontWeight: 600 }}>
                              {t.ids.map((id) => dosenById(catalog, id)?.nama ?? id).join(" / ")}
                              {t.ids.length > 1 && (
                                <span style={{ color: "#8A3FB8", fontSize: 11, fontWeight: 700 }}>
                                  {" "}
                                  · tim
                                </span>
                              )}
                            </td>
                            <td style={{ ...td, textAlign: "center", fontWeight: 800 }}>
                              {fmtSks(sksTim)}
                            </td>
                            {kelasTampil.map((k) => {
                              const ada = entriSel(m.id, k.id);
                              const milik = ada && kunciTim(ada.dosenIds) === kunciTim(t.ids);
                              const lain = ada && !milik;
                              const terjadwal = ada ? sudahDijadwalkan(ada) : false;
                              return (
                                <td key={k.id} style={{ ...td, textAlign: "center", padding: 3 }}>
                                  <HoverBox
                                    onClick={() => klikSel(m, t.ids, k.id)}
                                    title={
                                      milik
                                        ? terjadwal
                                          ? `${k.nama} · sudah dijadwalkan ${DAYS[ada!.hari]} ${m2t(
                                              ada!.jamMulai
                                            )} — klik untuk melepas`
                                          : `${k.nama} · belum dijadwalkan — klik untuk melepas`
                                        : lain
                                        ? `${k.nama} diampu ${ada!.dosenIds
                                            .map((id) => dosenById(catalog, id)?.nama ?? id)
                                            .join(" / ")} — klik untuk memindahkan ke baris ini`
                                        : `${k.nama} belum ada pengampu — klik untuk menugaskan`
                                    }
                                    style={{
                                      height: 26,
                                      borderRadius: 6,
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontSize: 12,
                                      fontWeight: 800,
                                      cursor: bisaUbah ? "pointer" : "default",
                                      // Dipisah (bukan shorthand `border`) karena
                                      // hoverStyle hanya mengubah borderColor —
                                      // mencampur keduanya bikin React protes.
                                      borderWidth: 1,
                                      borderStyle: "solid",
                                      borderColor: milik ? "#C4E2CE" : "#E9EDEA",
                                      background: milik ? "#E6F3EB" : "#fff",
                                      color: milik ? "#0F5D2C" : "#C6D0C9",
                                    }}
                                    hoverStyle={bisaUbah ? { borderColor: "#1B8A43" } : {}}
                                  >
                                    {milik ? (terjadwal ? "✓" : "◍") : lain ? "·" : ""}
                                  </HoverBox>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ── Panel beban ─────────────────────────────────────────── */}
      <div style={{ ...card, padding: 16, position: "sticky", top: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>Beban Dosen</div>
        <div style={{ fontSize: 11.5, color: "#6B776F", marginTop: 2, lineHeight: 1.5 }}>
          Lintas prodi, termasuk yang belum dijadwalkan. Batas {BATAS_SKS} SKS.
        </div>
        <div
          style={{
            margin: "10px 0 12px",
            padding: "8px 11px",
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 700,
            background: jumlahLewat ? "#FDECEC" : "#E6F3EB",
            color: jumlahLewat ? "#C4363B" : "#0F5D2C",
          }}
        >
          {jumlahLewat
            ? `${jumlahLewat} dosen melebihi ${BATAS_SKS} SKS`
            : `Semua dosen dalam batas ${BATAS_SKS} SKS`}
        </div>

        <input
          value={cariDosen}
          onChange={(e) => setCariDosen(e.target.value)}
          placeholder="Cari dosen…"
          style={{
            width: "100%",
            padding: "8px 11px",
            border: "1px solid #DDE4DF",
            borderRadius: 8,
            fontSize: 12.5,
            outline: "none",
            marginBottom: 10,
          }}
        />

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 46px 46px",
            gap: 4,
            fontSize: 10,
            fontWeight: 700,
            color: "#9AA69E",
            padding: "0 2px 6px",
          }}
        >
          <div>DOSEN</div>
          <div style={{ textAlign: "right" }}>DIBAGI</div>
          <div style={{ textAlign: "right" }}>SENDIRI</div>
        </div>

        <div style={{ maxHeight: 520, overflowY: "auto" }}>
          {bebanTampil.length === 0 && (
            <div style={{ fontSize: 12, color: "#B0B9B2", padding: "8px 2px" }}>
              Tidak ada dosen cocok.
            </div>
          )}
          {bebanTampil.map((b) => {
            const lewat = b.dibagi > BATAS_SKS;
            const hemat = b.sendiri - b.dibagi;
            return (
              <div
                key={b.id}
                title={
                  hemat > 0
                    ? `Tim teaching menurunkan beban ${fmtSks(hemat)} SKS (${b.entri} kelas)`
                    : `${b.entri} kelas, diampu sendiri`
                }
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 46px 46px",
                  gap: 4,
                  alignItems: "center",
                  padding: "6px 2px",
                  borderBottom: "1px solid #F2F4F2",
                  fontSize: 12,
                }}
              >
                <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {b.nama}
                </div>
                <div
                  style={{
                    textAlign: "right",
                    fontWeight: 800,
                    color: lewat ? "#C4363B" : "#17251C",
                  }}
                >
                  {fmtSks(b.dibagi)}
                </div>
                <div style={{ textAlign: "right", color: "#9AA69E" }}>{fmtSks(b.sendiri)}</div>
              </div>
            );
          })}
        </div>
      </div>

      {tambahUntukMk && (
        <ModalTambahPengampu
          mk={tambahUntukMk}
          catalog={catalog}
          onClose={() => setTambahUntukMk(null)}
          onTambah={(ids) => {
            setTimDraf((s) => ({
              ...s,
              [tambahUntukMk.id]: [...(s[tambahUntukMk.id] ?? []), ids],
            }));
            setTambahUntukMk(null);
          }}
        />
      )}
      {gantiBentrok && (
        <GantiPengampuBentrok
          catalog={catalog}
          jadwal={jadwal}
          entri={gantiBentrok.entri}
          dosenBaru={gantiBentrok.dosenBaru}
          userId={p.userId}
          onSimpan={p.onSimpan}
          onTutup={() => setGantiBentrok(null)}
        />
      )}
    </div>
  );
}

function Angka({ label, nilai }: { label: string; nilai: string }) {
  return (
    <div style={{ textAlign: "center", minWidth: 62 }}>
      <div style={{ fontSize: 10, fontWeight: 700, color: "#9AA69E" }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 800, marginTop: 1 }}>{nilai}</div>
    </div>
  );
}

function ModalTambahPengampu({
  mk,
  catalog,
  onClose,
  onTambah,
}: {
  mk: MataKuliah;
  catalog: Catalog;
  onClose: () => void;
  onTambah: (ids: string[]) => void;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const dosenAktif = catalog.dosen.filter((d) => d.aktif !== false);

  return (
    <div
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        background: "rgba(15,40,25,.42)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "70px 20px",
        overflow: "auto",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 460, background: "#fff", borderRadius: 16, padding: 22 }}
      >
        <div style={{ fontSize: 16, fontWeight: 800 }}>Tambah pengampu</div>
        <div style={{ fontSize: 12, color: "#6B776F", margin: "2px 0 16px" }}>
          {mk.nama} · {mk.sks} SKS. Pilih lebih dari satu dosen untuk tim teaching — SKS-nya
          dibagi rata antar anggota.
        </div>

        <DosenPicker dosen={dosenAktif} selectedIds={ids} onChange={setIds} />

        <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
          <HoverBox
            as="button"
            onClick={() => ids.length && onTambah(ids)}
            style={{
              ...greenBtn,
              flex: 1,
              justifyContent: "center",
              opacity: ids.length ? 1 : 0.5,
              cursor: ids.length ? "pointer" : "not-allowed",
            }}
            hoverStyle={ids.length ? { background: "#167C3C" } : {}}
          >
            Tambahkan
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
    </div>
  );
}
