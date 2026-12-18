"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { Jadwal } from "@/lib/types";
import {
  Catalog,
  mkById,
  kelasById,
  ruanganById,
  prodiById,
  dosenById,
  dosenShort,
  dosenGridLabel,
  tanpaRuangan,
  labelRuangan,
  sudahDijadwalkan,
} from "@/lib/catalog";
import {
  DAYS,
  JAM_MULAI_OPERASIONAL as START,
  JAM_SELESAI_OPERASIONAL as END,
  PX_PER_MENIT as PX,
} from "@/lib/config";
import { m2t } from "@/lib/time";
import { HoverBox } from "./primitives";
import { Combobox } from "./Combobox";
import { card, greenBtn } from "@/lib/ui";

type ViewMode = "prodi" | "dosen" | "ruangan" | "kelas";

interface Props {
  catalog: Catalog;
  jadwal: Jadwal[];
  viewMode: ViewMode;
  filterValue: string;
  selectedId: string | null;
  canEdit: (e: Jadwal) => boolean;
  onSetViewMode: (v: ViewMode) => void;
  onSetFilter: (value: string) => void;
  onSelect: (id: string | null) => void;
  onOpenNewForm: () => void;
  onEdit: (e: Jadwal) => void;
  onDelete: (id: string) => void;
  /** Periode non-aktif: sembunyikan aksi tambah/edit (read-only). */
  readOnly?: boolean;
}

/**
 * Sesi yang jam-nya beririsan pada hari yang sama (mis. dua rombel beda yang
 * memang berjalan paralel) dibagi berdampingan, bukan ditumpuk saling
 * menimpa. Dikelompokkan per klaster beririsan lalu diberi kolom bergaya
 * kalender (Google Calendar-style greedy column assignment).
 */
function layoutHari<T extends { id: string; jamMulai: number; jamSelesai: number }>(
  events: T[]
): { e: T; kolom: number; totalKolom: number }[] {
  const urut = [...events].sort(
    (a, b) => a.jamMulai - b.jamMulai || a.jamSelesai - b.jamSelesai
  );
  const hasil: { e: T; kolom: number; totalKolom: number }[] = [];

  const selesaikanKlaster = (klaster: T[]) => {
    const akhirKolom: number[] = [];
    const kolomTiap = new Map<string, number>();
    for (const e of klaster) {
      let c = akhirKolom.findIndex((akhir) => akhir <= e.jamMulai);
      if (c === -1) {
        c = akhirKolom.length;
        akhirKolom.push(e.jamSelesai);
      } else {
        akhirKolom[c] = e.jamSelesai;
      }
      kolomTiap.set(e.id, c);
    }
    const totalKolom = akhirKolom.length;
    for (const e of klaster) hasil.push({ e, kolom: kolomTiap.get(e.id)!, totalKolom });
  };

  let klaster: T[] = [];
  let akhirKlaster = -Infinity;
  for (const e of urut) {
    if (klaster.length === 0 || e.jamMulai < akhirKlaster) {
      klaster.push(e);
      akhirKlaster = Math.max(akhirKlaster, e.jamSelesai);
    } else {
      selesaikanKlaster(klaster);
      klaster = [e];
      akhirKlaster = e.jamSelesai;
    }
  }
  if (klaster.length) selesaikanKlaster(klaster);

  return hasil;
}

/**
 * Satu kartu di grid: satu sesi, atau gabungan beberapa sesi "kembar" —
 * mata kuliah sama pada jam yang sama (khasnya mata kuliah umum yang
 * dijadwalkan serentak untuk banyak rombel). Tanpa penggabungan, 14 rombel
 * paralel berarti 14 kartu berdampingan dalam kolom hari selebar ±180 px:
 * hanya satu yang terlihat utuh, sisanya terpotong di tepi.
 */
interface Kartu {
  id: string;
  jamMulai: number;
  jamSelesai: number;
  /** Diurutkan menurut nama kelas. Panjang 1 = kartu sesi biasa. */
  anggota: Jadwal[];
}

function gabungKembar(events: Jadwal[], cat: Catalog): Kartu[] {
  const peta = new Map<string, Jadwal[]>();
  for (const e of events) {
    const kunci = `${e.mkId}|${e.jamMulai}|${e.jamSelesai}`;
    const ada = peta.get(kunci);
    if (ada) ada.push(e);
    else peta.set(kunci, [e]);
  }
  const namaKelas = (e: Jadwal) => kelasById(cat, e.kelasId)?.nama ?? "";
  return [...peta.entries()].map(([kunci, anggota]) => {
    anggota.sort((a, b) => namaKelas(a).localeCompare(namaKelas(b), "id", { numeric: true }));
    return {
      // id sesi tunggal dipertahankan apa adanya; id gabungan diberi awalan
      // agar tidak pernah bertabrakan dengan id entri jadwal.
      id: anggota.length === 1 ? anggota[0].id : `grup:${anggota[0].hari}|${kunci}`,
      jamMulai: anggota[0].jamMulai,
      jamSelesai: anggota[0].jamSelesai,
      anggota,
    };
  });
}

/**
 * Lebar minimum tiap kartu jadwal (px) — cukup untuk nama mata kuliah,
 * kelas & dosen tetap terbaca. Saat sesi paralel pada satu hari melebihi
 * lebar kolom, kolom itu melebar dan discroll ke samping alih-alih kartu
 * menyusut sampai tidak terbaca.
 */
const LEBAR_MIN_KARTU = 158;

export default function GridMingguan(p: Props) {
  const { catalog, jadwal, viewMode, filterValue } = p;

  const cocokFilter = jadwal.filter((j) => {
    if (viewMode === "prodi") return j.prodiId === filterValue;
    if (viewMode === "dosen") return j.dosenIds.includes(filterValue);
    if (viewMode === "ruangan") return j.ruanganId === filterValue;
    return j.kelasId === filterValue;
  });
  // Entri hasil perencanaan belum punya jam, jadi tidak punya posisi di
  // grid — disembunyikan dari kanvas, tapi didaftar di spanduk agar tetap
  // bisa dibuka dan diisi jamnya. Tanpa daftar ini entri perencanaan sama
  // sekali tak terjangkau: tidak tampil di grid, dan C4 menolak entri baru.
  const filtered = cocokFilter.filter(sudahDijadwalkan);
  const belumList = cocokFilter.filter((j) => !sudahDijadwalkan(j));
  const belumDijadwalkan = belumList.length;

  const perHari = [1, 2, 3, 4, 5, 6].map((d) =>
    layoutHari(gabungKembar(filtered.filter((e) => e.hari === d), catalog))
  );
  /** Jumlah sesi sebenarnya per hari — bukan jumlah kartu setelah digabung. */
  const sesiPerHari = [1, 2, 3, 4, 5, 6].map(
    (d) => filtered.filter((e) => e.hari === d).length
  );

  // Kartu gabungan yang sedang dibuka. Tetap terbuka saat salah satu
  // rombelnya dibuka di panel detail, sehingga menutup detail kembali ke
  // daftar rombel (alur "kembali").
  const [grupId, setGrupId] = useState<string | null>(null);
  const grupTerbuka = grupId
    ? perHari.flat().find((x) => x.e.id === grupId && x.e.anggota.length > 1)?.e ?? null
    : null;

  // Rentang jam grid biasanya sama dengan jam operasional (07.00–21.00),
  // tapi meluas otomatis kalau ada entri di luar itu (mis. salah input
  // dini hari) — supaya entri semacam itu tetap terlihat & bisa dihapus
  // dari sini, bukan hilang tanpa jejak di luar jangkauan grid.
  const semuaWaktu = filtered.flatMap((e) => [e.jamMulai, e.jamSelesai]);
  const gridStart = Math.floor(Math.min(START, ...semuaWaktu) / 60) * 60;
  const gridEnd = Math.ceil(Math.max(END, ...semuaWaktu) / 60) * 60;
  const meluas = gridStart < START || gridEnd > END;

  const gridHeight = (gridEnd - gridStart) * PX;
  const hourLines = `repeating-linear-gradient(to bottom, transparent 0, transparent ${
    60 * PX - 1
  }px, #EEF1EF ${60 * PX - 1}px, #EEF1EF ${60 * PX}px)`;

  const viewDefs: [ViewMode, string][] = [
    ["prodi", "Per Prodi"],
    ["dosen", "Per Dosen"],
    ["ruangan", "Per Ruangan"],
    ["kelas", "Per Kelas"],
  ];
  const flabels: Record<ViewMode, string> = {
    prodi: "Prodi",
    dosen: "Dosen",
    ruangan: "Ruangan",
    kelas: "Kelas",
  };

  let fopts: { value: string; label: string }[] = [];
  if (viewMode === "prodi")
    fopts = catalog.prodi.map((x) => ({ value: x.id, label: `${x.kode} — ${x.nama}` }));
  else if (viewMode === "dosen")
    fopts = catalog.dosen.map((x) => ({ value: x.id, label: x.nama }));
  else if (viewMode === "ruangan")
    fopts = catalog.ruangan.map((x) => ({ value: x.id, label: `${x.kode} — ${x.gedung}` }));
  else fopts = catalog.kelas.map((x) => ({ value: x.id, label: x.nama }));

  const timeLabels = [];
  for (let h = gridStart / 60; h <= gridEnd / 60; h++) {
    timeLabels.push({
      label: `${String(h).padStart(2, "0")}.00`,
      top: (h * 60 - gridStart) * PX,
    });
  }

  const sel = p.selectedId ? jadwal.find((j) => j.id === p.selectedId) : null;

  return (
    <>
      {/* Toolbar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          marginBottom: 16,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", ...card, borderRadius: 10, padding: 4 }}>
          {viewDefs.map(([id, label]) => (
            <div
              key={id}
              onClick={() => p.onSetViewMode(id)}
              style={{
                padding: "8px 15px",
                borderRadius: 7,
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                color: viewMode === id ? "#0F5D2C" : "#7A867E",
                background: viewMode === id ? "#E6F3EB" : "transparent",
              }}
            >
              {label}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12.5, color: "#6B776F", fontWeight: 600 }}>
            {flabels[viewMode]}
          </span>
          <Combobox
            value={filterValue}
            options={fopts}
            onChange={(v) => p.onSetFilter(v)}
            style={{ minWidth: 240 }}
            placeholder={`— pilih ${flabels[viewMode].toLowerCase()} —`}
          />
        </div>
        <div style={{ flex: 1 }} />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 12,
            fontSize: 11.5,
            color: "#6B776F",
          }}
        >
          {catalog.prodi.map((pr) => (
            <div key={pr.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span
                style={{ width: 11, height: 11, borderRadius: 3, background: pr.color }}
              />
              {pr.kode}
            </div>
          ))}
        </div>
        {p.readOnly ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 13px",
              background: "#FBF3E0",
              border: "1px solid #ECDCB0",
              borderRadius: 9,
              fontSize: 12.5,
              fontWeight: 700,
              color: "#A87400",
            }}
          >
            Periode non-aktif · read-only
          </div>
        ) : (
          <HoverBox
            as="button"
            onClick={p.onOpenNewForm}
            style={greenBtn}
            hoverStyle={{ background: "#167C3C" }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Jadwal
          </HoverBox>
        )}
      </div>

      {belumDijadwalkan > 0 && (
        <PanelBelumDijadwalkan
          catalog={catalog}
          daftar={belumList}
          onPilih={p.onEdit}
        />
      )}

      {meluas && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "9px 13px",
            marginBottom: 14,
            background: "#FBF3E0",
            border: "1px solid #ECDCB0",
            borderRadius: 9,
            fontSize: 12.5,
            fontWeight: 600,
            color: "#A87400",
          }}
        >
          ⚠ Menampilkan jam di luar jadwal operasional normal (
          {String(START / 60).padStart(2, "0")}.00–{String(END / 60).padStart(2, "0")}.00) karena ada
          entri di luar rentang itu — kemungkinan salah input. Klik untuk memeriksa & menghapusnya.
        </div>
      )}

      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 0, ...card, overflow: "hidden" }}>
          {/* Header hari */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "58px repeat(6, 1fr)",
              borderBottom: "1px solid #E9EDEA",
              background: "#FAFBFA",
            }}
          >
            <div />
            {[1, 2, 3, 4, 5, 6].map((d) => {
              const count = sesiPerHari[d - 1];
              return (
                <div
                  key={d}
                  style={{
                    padding: "12px 8px",
                    textAlign: "center",
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#3A463F",
                    borderLeft: "1px solid #EEF1EF",
                  }}
                >
                  {DAYS[d]}
                  <div style={{ fontSize: 10.5, fontWeight: 600, color: "#9AA69E", marginTop: 1 }}>
                    {count} sesi
                  </div>
                </div>
              );
            })}
          </div>

          {/* Grid body */}
          <div style={{ maxHeight: 620, overflow: "auto" }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "58px repeat(6, 1fr)",
                position: "relative",
              }}
            >
              <div style={{ position: "relative", height: gridHeight }}>
                {timeLabels.map((t) => (
                  <div
                    key={t.label}
                    style={{
                      position: "absolute",
                      right: 8,
                      top: t.top,
                      fontSize: 10.5,
                      color: "#9AA69E",
                      fontWeight: 600,
                      transform: "translateY(-6px)",
                    }}
                  >
                    {t.label}
                  </div>
                ))}
              </div>
              {[1, 2, 3, 4, 5, 6].map((d) => {
                const items = perHari[d - 1];
                const maxKolom = items.reduce((m, x) => Math.max(m, x.totalKolom), 1);
                return (
                  <div
                    key={d}
                    style={{
                      position: "relative",
                      minWidth: 0,
                      borderLeft: "1px solid #EEF1EF",
                      height: gridHeight,
                      overflowX: maxKolom > 1 ? "auto" : "hidden",
                    }}
                  >
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        minWidth: maxKolom > 1 ? maxKolom * LEBAR_MIN_KARTU : undefined,
                        height: gridHeight,
                        backgroundImage: hourLines,
                      }}
                    >
                      {items.map(({ e: k, kolom, totalKolom }) => {
                        const e = k.anggota[0];
                        const gabungan = k.anggota.length > 1;
                        const pr = prodiById(catalog, e.prodiId)!;
                        const mk = mkById(catalog, e.mkId);
                        const top = (k.jamMulai - gridStart) * PX;
                        const h = (k.jamSelesai - k.jamMulai) * PX;
                        const terbuka = gabungan && grupId === k.id;
                        const blockStyle: CSSProperties = {
                          position: "absolute",
                          left: `calc(${(kolom / totalKolom) * 100}% + 3px)`,
                          width: `calc(${(1 / totalKolom) * 100}% - ${gabungan ? 9 : 6}px)`,
                          top,
                          height: Math.max(h - (gabungan ? 6 : 3), 34),
                          background: pr.bg,
                          borderLeft: `3px solid ${pr.color}`,
                          borderRadius: 7,
                          padding: "5px 7px",
                          overflow: "hidden",
                          cursor: "pointer",
                          // Kartu gabungan diberi bayangan bertumpuk — isyarat
                          // bahwa di baliknya ada beberapa sesi.
                          boxShadow: gabungan
                            ? `3px 3px 0 -1px ${pr.bg}, 3px 3px 0 0 ${pr.color}55, 0 1px 2px rgba(0,0,0,.06)`
                            : "0 1px 2px rgba(0,0,0,.06)",
                          outline: terbuka ? `2px solid ${pr.color}` : undefined,
                          zIndex: kolom + 1,
                        };

                        if (!gabungan) {
                          const kelasNama = kelasById(catalog, e.kelasId)?.nama;
                          const dosenNama = e.dosenIds
                            .map((id) => dosenGridLabel(catalog, id))
                            .join(", ");
                          const room = labelRuangan(catalog, e, "");
                          return (
                            <div
                              key={k.id}
                              onClick={() => {
                                setGrupId(null);
                                p.onSelect(e.id);
                              }}
                              style={blockStyle}
                              title={`${mk?.nama ?? ""} (${mk?.kode ?? ""}) · ${kelasNama ?? ""} · ${dosenNama}`}
                            >
                              <div style={ellipsis(11, 800, "#17251C")}>{mk?.nama}</div>
                              <div style={ellipsis(9.5, 600, "#5E6B62")}>
                                {mk?.kode} · {kelasNama}
                              </div>
                              <div style={ellipsis(9.5, 400, "#5E6B62")}>{dosenNama}</div>
                              <div
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 600,
                                  marginTop: 1,
                                  color: tanpaRuangan(e.mode) ? "#8A3FB8" : "#5E6B62",
                                }}
                              >
                                {room}
                              </div>
                            </div>
                          );
                        }

                        const kelasNama = k.anggota
                          .map((a) => kelasById(catalog, a.kelasId)?.nama ?? "?")
                          .join(", ");
                        const ruang = ringkasRuang(catalog, k.anggota);
                        return (
                          <div
                            key={k.id}
                            onClick={() => {
                              setGrupId(k.id);
                              p.onSelect(null);
                            }}
                            style={blockStyle}
                            title={`${mk?.nama ?? ""} (${mk?.kode ?? ""}) · ${k.anggota.length} rombel: ${kelasNama} — klik untuk melihat tiap rombel`}
                          >
                            <div style={ellipsis(11, 800, "#17251C")}>{mk?.nama}</div>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 5,
                                marginTop: 1,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: 9.5,
                                  fontWeight: 800,
                                  color: "#fff",
                                  background: pr.color,
                                  borderRadius: 999,
                                  padding: "0 6px",
                                  lineHeight: "15px",
                                  flexShrink: 0,
                                }}
                              >
                                {k.anggota.length} rombel
                              </span>
                              <span style={ellipsis(9.5, 600, "#5E6B62")}>{mk?.kode}</span>
                            </div>
                            <div style={ellipsis(9.5, 400, "#5E6B62")}>{kelasNama}</div>
                            <div
                              style={{
                                fontSize: 9.5,
                                fontWeight: 600,
                                marginTop: 1,
                                color: ruang.tanpaRuang ? "#8A3FB8" : "#5E6B62",
                              }}
                            >
                              {ruang.label}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Panel daftar rombel untuk kartu gabungan */}
        {!sel && grupTerbuka && (
          <PanelGrup
            catalog={catalog}
            kartu={grupTerbuka}
            onClose={() => setGrupId(null)}
            onPilih={(id) => p.onSelect(id)}
          />
        )}

        {/* Panel detail */}
        {sel && (
          <DetailPanel
            catalog={catalog}
            sel={sel}
            canEdit={p.canEdit(sel)}
            periodeReadOnly={!!p.readOnly}
            onClose={() => {
              setGrupId(null);
              p.onSelect(null);
            }}
            onEdit={() => p.onEdit(sel)}
            onDelete={() => p.onDelete(sel.id)}
            kembali={
              grupTerbuka?.anggota.some((a) => a.id === sel.id)
                ? {
                    label: `Kembali ke ${grupTerbuka.anggota.length} rombel`,
                    onClick: () => p.onSelect(null),
                  }
                : undefined
            }
          />
        )}
      </div>
    </>
  );
}

/**
 * Entri perencanaan yang menunggu jam. Jumlahnya bisa ratusan (satu mata
 * kuliah umum dikali semua rombel), jadi daftarnya TIDAK boleh dicetak
 * terbuka: versi pertama menampilkan semuanya sekaligus dan mendorong grid
 * keluar layar. Ringkas secara baku, kelompokkan per mata kuliah, dan
 * sediakan pencarian — yang dicari orang biasanya "mata kuliah X sisa
 * rombel mana" atau "entri si dosen Y".
 */
function PanelBelumDijadwalkan(p: {
  catalog: Catalog;
  daftar: Jadwal[];
  onPilih: (e: Jadwal) => void;
}) {
  const { catalog, daftar } = p;
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState("");

  const teksEntri = (e: Jadwal) =>
    [
      mkById(catalog, e.mkId)?.nama,
      mkById(catalog, e.mkId)?.kode,
      kelasById(catalog, e.kelasId)?.nama,
      ...e.dosenIds.map((d) => dosenShort(catalog, d)),
    ]
      .join(" ")
      .toLowerCase();

  const cocok = useMemo(() => {
    const q = cari.trim().toLowerCase();
    return q ? daftar.filter((e) => teksEntri(e).includes(q)) : daftar;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daftar, cari, catalog]);

  /** Kelompokkan per mata kuliah — 266 entri biasanya cuma ~25 mata kuliah. */
  const grup = useMemo(() => {
    const peta = new Map<string, Jadwal[]>();
    for (const e of cocok) {
      const ada = peta.get(e.mkId);
      if (ada) ada.push(e);
      else peta.set(e.mkId, [e]);
    }
    return [...peta.entries()]
      .map(([mkId, entri]) => ({
        mkId,
        mk: mkById(catalog, mkId),
        entri: entri.sort((a, b) =>
          (kelasById(catalog, a.kelasId)?.nama ?? "").localeCompare(
            kelasById(catalog, b.kelasId)?.nama ?? "",
            "id"
          )
        ),
      }))
      .sort((a, b) => (a.mk?.kode ?? "").localeCompare(b.mk?.kode ?? "", "id"));
  }, [cocok, catalog]);

  return (
    <div
      style={{
        padding: "10px 13px",
        marginBottom: 14,
        background: "#EEF2FB",
        border: "1px solid #CBD9F2",
        borderRadius: 9,
        fontSize: 12.5,
        color: "#2A4D8F",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ fontWeight: 600, flex: 1 }}>
          {daftar.length} entri sudah punya dosen tapi belum punya jam.
        </div>
        <HoverBox
          as="button"
          onClick={() => setBuka((v) => !v)}
          style={{
            padding: "6px 13px",
            background: buka ? "#2A4D8F" : "#fff",
            borderWidth: 1,
            borderStyle: "solid",
            borderColor: "#2A4D8F",
            borderRadius: 7,
            fontSize: 12,
            fontWeight: 700,
            color: buka ? "#fff" : "#2A4D8F",
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
          hoverStyle={{ background: buka ? "#223E73" : "#DCE6F7" }}
        >
          {buka ? "Tutup daftar" : "Atur jamnya"}
        </HoverBox>
      </div>

      {buka && (
        <div style={{ marginTop: 11 }}>
          <input
            value={cari}
            onChange={(ev) => setCari(ev.target.value)}
            placeholder="Cari mata kuliah, kelas, atau dosen…"
            style={{
              width: "100%",
              padding: "8px 11px",
              border: "1px solid #CBD9F2",
              borderRadius: 7,
              fontSize: 12.5,
              outline: "none",
              marginBottom: 10,
            }}
          />

          {grup.length === 0 ? (
            <div style={{ padding: "14px 2px", color: "#6B7F9E" }}>
              Tidak ada yang cocok dengan pencarian itu.
            </div>
          ) : (
            <div
              style={{
                maxHeight: 300,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: 13,
                paddingRight: 4,
              }}
            >
              {grup.map((g) => (
                <div key={g.mkId}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      gap: 7,
                      marginBottom: 6,
                    }}
                  >
                    <span style={{ fontWeight: 800, color: "#17251C" }}>
                      {g.mk?.nama ?? g.mkId}
                    </span>
                    <span style={{ fontSize: 11, color: "#6B7F9E" }}>
                      {g.mk?.kode} · {g.entri.length} rombel
                    </span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {g.entri.map((e) => {
                      const dosen = e.dosenIds
                        .map((d) => dosenGridLabel(catalog, d))
                        .join(" / ");
                      return (
                        <HoverBox
                          as="button"
                          key={e.id}
                          onClick={() => p.onPilih(e)}
                          title={`${g.mk?.nama ?? ""} · ${
                            kelasById(catalog, e.kelasId)?.nama ?? ""
                          } · ${e.dosenIds
                            .map((d) => dosenShort(catalog, d))
                            .join(" / ")} — klik untuk mengisi hari & jamnya`}
                          style={{
                            padding: "5px 10px",
                            background: "#fff",
                            borderWidth: 1,
                            borderStyle: "solid",
                            borderColor: "#CBD9F2",
                            borderRadius: 7,
                            fontSize: 11.5,
                            color: "#2A4D8F",
                            cursor: "pointer",
                            textAlign: "left",
                            lineHeight: 1.35,
                          }}
                          hoverStyle={{ borderColor: "#2A4D8F", background: "#F7F9FD" }}
                        >
                          <span style={{ fontWeight: 700 }}>
                            {kelasById(catalog, e.kelasId)?.nama ?? "?"}
                          </span>
                          {dosen && (
                            <span style={{ color: "#6B7F9E" }}> · {dosen}</span>
                          )}
                        </HoverBox>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ellipsis(size: number, weight: number, color: string): CSSProperties {
  return {
    fontSize: size,
    fontWeight: weight,
    color,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  };
}

/**
 * Baris ruang pada kartu gabungan: satu label bila semua rombel di tempat
 * yang sama (mis. semuanya ONLINE), selain itu jumlah ruang/mode berbeda.
 */
function ringkasRuang(cat: Catalog, anggota: Jadwal[]): { label: string; tanpaRuang: boolean } {
  const label = [...new Set(anggota.map((a) => labelRuangan(cat, a, "")))];
  const tanpaRuang = anggota.every((a) => tanpaRuangan(a.mode));
  if (label.length === 1) return { label: label[0], tanpaRuang };
  return { label: `${label.length} ruang/mode berbeda`, tanpaRuang };
}

/** Daftar rombel di balik satu kartu gabungan. Klik rombel → panel detail. */
function PanelGrup({
  catalog,
  kartu,
  onClose,
  onPilih,
}: {
  catalog: Catalog;
  kartu: Kartu;
  onClose: () => void;
  onPilih: (id: string) => void;
}) {
  const e0 = kartu.anggota[0];
  const pr = prodiById(catalog, e0.prodiId)!;
  const mk = mkById(catalog, e0.mkId);
  return (
    <div
      style={{
        width: 296,
        flexShrink: 0,
        ...card,
        padding: 18,
        animation: "sjDrawer .18s ease",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 14,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "4px 10px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            background: pr.bg,
            color: pr.color,
          }}
        >
          {kartu.anggota.length} rombel serentak
        </div>
        <HoverBox
          onClick={onClose}
          style={{ cursor: "pointer", color: "#9AA69E", display: "flex" }}
          hoverStyle={{ color: "#17251C" }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </HoverBox>
      </div>
      <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.01em", marginBottom: 2 }}>
        {mk?.nama}
      </div>
      <div style={{ fontSize: 12, color: "#6B776F", marginBottom: 4 }}>
        {mk?.kode} · {mk?.sks} SKS
      </div>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#3A463F", marginBottom: 14 }}>
        {DAYS[e0.hari]}, {m2t(kartu.jamMulai)}–{m2t(kartu.jamSelesai)}
      </div>
      <div style={{ fontSize: 11.5, color: "#6B776F", marginBottom: 8 }}>
        Klik rombel untuk melihat rincian, mengubah, atau menghapusnya.
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          maxHeight: 420,
          overflowY: "auto",
          paddingRight: 2,
        }}
      >
        {kartu.anggota.map((a) => (
          <HoverBox
            key={a.id}
            as="button"
            onClick={() => onPilih(a.id)}
            style={{
              display: "block",
              width: "100%",
              textAlign: "left",
              padding: "8px 10px",
              background: "#fff",
              borderWidth: 1,
              borderStyle: "solid",
              borderColor: "#E3E8E5",
              borderRadius: 8,
              cursor: "pointer",
            }}
            hoverStyle={{ borderColor: pr.color, background: pr.bg }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 800, color: "#17251C" }}>
              {kelasById(catalog, a.kelasId)?.nama ?? "?"}
            </div>
            <div style={{ fontSize: 11.5, color: "#3A463F", marginTop: 1 }}>
              {a.dosenIds.map((id) => dosenShort(catalog, id)).join(" / ") || "—"}
            </div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                marginTop: 1,
                color: tanpaRuangan(a.mode) ? "#8A3FB8" : "#6B776F",
              }}
            >
              {labelRuangan(catalog, a, "—")}
            </div>
          </HoverBox>
        ))}
      </div>
    </div>
  );
}

function DetailPanel({
  catalog,
  sel,
  canEdit,
  periodeReadOnly,
  onClose,
  onEdit,
  onDelete,
  kembali,
}: {
  catalog: Catalog;
  sel: Jadwal;
  canEdit: boolean;
  periodeReadOnly: boolean;
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** Diisi bila entri ini dibuka dari daftar rombel sebuah kartu gabungan. */
  kembali?: { label: string; onClick: () => void };
}) {
  const pr = prodiById(catalog, sel.prodiId)!;
  const mk = mkById(catalog, sel.mkId);
  const r = ruanganById(catalog, sel.ruanganId);
  const room = tanpaRuangan(sel.mode) ? "—" : r ? `${r.nama} · ${r.gedung}` : "—";
  const modeLabel: Record<typeof sel.mode, string> = {
    offline: "Offline (tatap muka)",
    online: "Online",
    hybrid: "Hybrid",
  };

  const rows: [string, string][] = [
    ["Kelas", kelasById(catalog, sel.kelasId)?.nama ?? ""],
    ["Dosen", sel.dosenIds.map((id) => dosenById(catalog, id)?.nama).join(", ")],
    ["Waktu", `${DAYS[sel.hari]}, ${m2t(sel.jamMulai)}–${m2t(sel.jamSelesai)}`],
    ["Mode", modeLabel[sel.mode]],
    ["Ruang", room],
  ];

  return (
    <div
      style={{
        width: 296,
        flexShrink: 0,
        ...card,
        padding: 18,
        animation: "sjDrawer .18s ease",
      }}
    >
      {kembali && (
        <HoverBox
          as="button"
          onClick={kembali.onClick}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            marginBottom: 12,
            padding: 0,
            background: "none",
            border: "none",
            fontSize: 12,
            fontWeight: 700,
            color: "#2A6B45",
            cursor: "pointer",
          }}
          hoverStyle={{ color: "#17251C" }}
        >
          ← {kembali.label}
        </HoverBox>
      )}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 14,
        }}
      >
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "4px 10px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            background: pr.bg,
            color: pr.color,
          }}
        >
          {pr.kode}
        </div>
        <HoverBox
          onClick={onClose}
          style={{ cursor: "pointer", color: "#9AA69E", display: "flex" }}
          hoverStyle={{ color: "#17251C" }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </HoverBox>
      </div>
      <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.01em", marginBottom: 2 }}>
        {mk?.nama}
      </div>
      <div style={{ fontSize: 12, color: "#6B776F", marginBottom: 16 }}>
        {mk?.kode} · {mk?.sks} SKS
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 11, fontSize: 13 }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "flex", gap: 10 }}>
            <span
              style={{
                color: "#9AA69E",
                width: 68,
                flexShrink: 0,
                fontWeight: 600,
                fontSize: 12,
              }}
            >
              {k}
            </span>
            <span style={{ fontWeight: 600 }}>{v}</span>
          </div>
        ))}
      </div>

      {canEdit ? (
        <div
          style={{
            display: "flex",
            gap: 8,
            marginTop: 20,
            paddingTop: 16,
            borderTop: "1px solid #EEF1EF",
          }}
        >
          <HoverBox
            as="button"
            onClick={onEdit}
            style={{
              flex: 1,
              padding: 9,
              background: "#E6F3EB",
              color: "#0F5D2C",
              border: "1px solid #C4E2CE",
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
            hoverStyle={{ background: "#D8ECE0" }}
          >
            Edit
          </HoverBox>
          <HoverBox
            as="button"
            onClick={onDelete}
            style={{
              flex: 1,
              padding: 9,
              background: "#FDECEC",
              color: "#C4363B",
              border: "1px solid #F5CACA",
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
            hoverStyle={{ background: "#FBDDDD" }}
          >
            Hapus
          </HoverBox>
        </div>
      ) : (
        <div
          style={{
            marginTop: 18,
            padding: "10px 12px",
            background: "#F7F4E9",
            border: "1px solid #ECE2C4",
            borderRadius: 8,
            fontSize: 11.5,
            color: "#8A6D1E",
            lineHeight: 1.45,
          }}
        >
          {periodeReadOnly
            ? "Read-only — periode non-aktif. Jadwal periode lama hanya dapat dilihat & diekspor."
            : "Read-only — entri milik prodi lain. Anda dapat melihat okupansi tetapi tidak mengubahnya."}
        </div>
      )}
    </div>
  );
}
