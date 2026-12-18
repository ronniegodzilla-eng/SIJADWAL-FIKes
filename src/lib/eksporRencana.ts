// Ekspor Perencanaan Dosen (rencana dosen pengampu mata kuliah).
//
// PDF  — dokumen resmi berkop surat, satu tabel per semester (mata kuliah ×
//        tim pengampu × kelas), rekap beban, lalu tanda tangan Kaprodi + Dekan.
// Excel — data datar satu baris per mata kuliah × kelas, siap disaring dan
//        di-pivot. exceljs dimuat hanya saat tombol diklik supaya tidak
//        memperberat halaman.
//
// Sumber datanya entri jadwal yang sama dengan layar Perencanaan Dosen —
// entri yang belum berjam (hari = 0) ikut dihitung, karena pengampunya
// sudah ditetapkan.

import type { Jadwal, Kelas, MataKuliah, PengaturanFakultas } from "./types";
import { Catalog, dosenById, kelasById, prodiById, sudahDijadwalkan, labelRuangan } from "./catalog";
import { DAYS } from "./config";
import { m2t, fmtSks } from "./time";
import { semesterListFor } from "./mkFilter";
import {
  BASE_STYLES,
  docMetaHtml,
  escapeHtml,
  getLogoDataUrl,
  kopHtml,
  openPrintWindow,
  parsePeriode,
  signatureHtml,
} from "./exporter";

export interface CakupanRencana {
  prodiId: string;
  /** Satu semester, atau seluruh semester prodi itu. */
  semester: number | "semua";
  /** Filter layar — mata kuliah & kelas hanya berlaku untuk satu semester. */
  mkId?: string;
  kelasId?: string;
  dosenId?: string;
}

interface BarisTim {
  /** Kosong = kelas-kelas yang belum punya pengampu. */
  dosenIds: string[];
  sel: { kelas: Kelas; e?: Jadwal }[];
}
interface BlokMk {
  mk: MataKuliah;
  tim: BarisTim[];
}
interface BlokSemester {
  sem: number;
  kelas: Kelas[];
  mk: BlokMk[];
}

const kunciTim = (ids: string[]) => [...ids].sort().join("+");
const namaDosen = (cat: Catalog, ids: string[]) =>
  ids.map((id) => dosenById(cat, id)?.nama ?? id).join(" / ");

/** Susun isi dokumen — dipakai bersama oleh PDF dan Excel. */
export function susunRencana(cat: Catalog, jadwal: Jadwal[], c: CakupanRencana): BlokSemester[] {
  const satuSemester = c.semester !== "semua";
  const daftarSem = satuSemester ? [c.semester as number] : semesterListFor(cat, c.prodiId);

  const hasil: BlokSemester[] = [];
  for (const sem of daftarSem) {
    const mkList = cat.mk
      .filter((m) => m.prodiIds.includes(c.prodiId) && m.sem === sem && m.aktif !== false)
      .filter((m) => !satuSemester || !c.mkId || m.id === c.mkId)
      .sort((a, b) => a.kode.localeCompare(b.kode));
    const kelasList = cat.kelas
      .filter((k) => k.prodiId === c.prodiId && k.sem === sem && k.aktif !== false)
      .filter((k) => !satuSemester || !c.kelasId || k.id === c.kelasId)
      .sort((a, b) => a.nama.localeCompare(b.nama, "id", { numeric: true }));
    if (!mkList.length || !kelasList.length) continue;

    const blokMk: BlokMk[] = [];
    for (const mk of mkList) {
      const peta = new Map<string, BarisTim>();
      const belum: BarisTim = { dosenIds: [], sel: [] };
      for (const kelas of kelasList) {
        const e = jadwal.find((j) => j.mkId === mk.id && j.kelasId === kelas.id);
        if (!e || !e.dosenIds.length) {
          belum.sel.push({ kelas, e });
          continue;
        }
        const kunci = kunciTim(e.dosenIds);
        if (!peta.has(kunci)) peta.set(kunci, { dosenIds: [...e.dosenIds], sel: [] });
        peta.get(kunci)!.sel.push({ kelas, e });
      }
      let tim = [...peta.values()];
      if (belum.sel.length) tim.push(belum);
      if (c.dosenId) tim = tim.filter((t) => t.dosenIds.includes(c.dosenId!));
      if (tim.length) blokMk.push({ mk, tim });
    }
    if (blokMk.length) hasil.push({ sem, kelas: kelasList, mk: blokMk });
  }
  return hasil;
}

/** Beban per dosen dalam cakupan dokumen ini saja (SKS dibagi rata dalam tim). */
function rekapBeban(cat: Catalog, blok: BlokSemester[]) {
  const peta = new Map<string, { nama: string; kelas: number; sks: number }>();
  for (const b of blok)
    for (const m of b.mk)
      for (const t of m.tim) {
        if (!t.dosenIds.length) continue;
        const bagian = m.mk.sks / t.dosenIds.length;
        for (const id of t.dosenIds) {
          const r = peta.get(id) ?? { nama: dosenById(cat, id)?.nama ?? id, kelas: 0, sks: 0 };
          r.kelas += t.sel.length;
          r.sks += bagian * t.sel.length;
          peta.set(id, r);
        }
      }
  return [...peta.values()].sort((a, b) => b.sks - a.sks || a.nama.localeCompare(b.nama, "id"));
}

function statusJadwal(cat: Catalog, e?: Jadwal): string {
  if (!e || !e.dosenIds.length) return "—";
  if (!sudahDijadwalkan(e)) return "Belum berjam";
  return `${DAYS[e.hari]} ${m2t(e.jamMulai)}–${m2t(e.jamSelesai)} · ${labelRuangan(cat, e, "-")}`;
}

/** Keterangan filter untuk dicetak di dokumen, supaya pembaca tahu isinya tidak lengkap. */
function keteranganFilter(cat: Catalog, c: CakupanRencana): string {
  const bagian: string[] = [];
  if (c.semester !== "semua") {
    if (c.mkId) {
      const m = cat.mk.find((x) => x.id === c.mkId);
      if (m) bagian.push(`mata kuliah ${m.kode} ${m.nama}`);
    }
    if (c.kelasId) bagian.push(`kelas ${kelasById(cat, c.kelasId)?.nama ?? c.kelasId}`);
  }
  if (c.dosenId) bagian.push(`dosen ${dosenById(cat, c.dosenId)?.nama ?? c.dosenId}`);
  if (!bagian.length) return "";
  const teks = `Hanya memuat ${bagian.join(", ")}`;
  return teks.endsWith(".") ? teks : `${teks}.`; // gelar "M.K.K.K." sudah bertitik
}

const labelSemester = (c: CakupanRencana) =>
  c.semester === "semua" ? "Semua Semester" : `Semester ${c.semester}`;

const namaBerkas = (cat: Catalog, c: CakupanRencana, periodeNama: string, ext: string) =>
  [
    "sijadwal-rencana-pengampu",
    prodiById(cat, c.prodiId)?.kode,
    c.semester === "semua" ? "semua-semester" : `semester-${c.semester}`,
    periodeNama.replace(/[^\w]+/g, "-"),
  ]
    .filter(Boolean)
    .join("-") + `.${ext}`;

// ── PDF ──────────────────────────────────────────────────────────────────

const GAYA_RENCANA = `
    .rencana td{vertical-align:top;}
    .rencana td.tengah,.rencana th.tengah{text-align:center;}
    .rencana tr{page-break-inside:avoid;}
    .belum{color:#c4363b;font-style:italic;}
    .catatan{font-size:11.5px;color:#3a463f;margin:-8px 0 14px;text-align:center;font-style:italic;}
    .ringkas{font-size:11.5px;color:#3a463f;margin:6px 0 4px;}
    .rekap-judul{font-size:13px;font-weight:800;color:#17251c;margin:26px 0 4px;}
    .rekap-ket{font-size:11px;color:#6b776f;margin-bottom:6px;}
`;

export async function eksporRencanaPdf(
  cat: Catalog,
  jadwal: Jadwal[],
  c: CakupanRencana,
  periodeNama: string,
  dekan: PengaturanFakultas
) {
  const prodi = prodiById(cat, c.prodiId);
  if (!prodi) return;
  const blok = susunRencana(cat, jadwal, c);
  const tanggal = new Date().toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });

  const tabelSemester = blok
    .map((b) => {
      let no = 0;
      const baris = b.mk
        .map((m) =>
          m.tim
            .map((t, i) => {
              const sel = m.tim.length;
              const kepala =
                i === 0
                  ? `<td class="tengah" rowspan="${sel}">${++no}</td>
                     <td rowspan="${sel}">${escapeHtml(m.mk.kode)}</td>
                     <td rowspan="${sel}">${escapeHtml(m.mk.nama)}</td>
                     <td class="tengah" rowspan="${sel}">${m.mk.sks}</td>`
                  : "";
              const dosen = t.dosenIds.length
                ? escapeHtml(namaDosen(cat, t.dosenIds))
                : `<span class="belum">Belum ditetapkan</span>`;
              const kelas = t.sel.map((s) => escapeHtml(s.kelas.nama)).join(", ");
              return `<tr>${kepala}<td>${dosen}</td><td>${kelas}</td><td class="tengah">${t.sel.length}</td></tr>`;
            })
            .join("")
        )
        .join("");

      const totalSel = b.mk.reduce((s, m) => s + m.tim.reduce((x, t) => x + t.sel.length, 0), 0);
      const terisi = b.mk.reduce(
        (s, m) => s + m.tim.filter((t) => t.dosenIds.length).reduce((x, t) => x + t.sel.length, 0),
        0
      );
      return `<div class="grup-info"><div>Semester ${b.sem}</div><div>Kelas: ${escapeHtml(
        b.kelas.map((k) => k.nama).join(", ")
      )}</div></div>
      <table class="rencana"><thead><tr>
        <th class="tengah">No</th><th>Kode</th><th>Mata Kuliah</th><th class="tengah">SKS</th>
        <th>Dosen Pengampu</th><th>Kelas</th><th class="tengah">Jml Kelas</th>
      </tr></thead><tbody>${baris}</tbody></table>
      <div class="ringkas">${b.mk.length} mata kuliah · ${terisi} dari ${totalSel} kelas sudah punya pengampu</div>`;
    })
    .join("");

  const rekap = rekapBeban(cat, blok);
  const tabelRekap = rekap.length
    ? `<div class="rekap-judul">Rekap Beban Dosen dalam Rencana Ini</div>
       <div class="rekap-ket">Dihitung hanya dari mata kuliah di dokumen ini; SKS tim teaching dibagi rata. Beban total lintas prodi ada di Rekap Beban Dosen.</div>
       <table class="rencana"><thead><tr><th class="tengah">No</th><th>Dosen</th><th class="tengah">Jumlah Kelas</th><th class="tengah">SKS</th></tr></thead>
       <tbody>${rekap
         .map(
           (r, i) =>
             `<tr><td class="tengah">${i + 1}</td><td>${escapeHtml(r.nama)}</td><td class="tengah">${r.kelas}</td><td class="tengah">${escapeHtml(fmtSks(r.sks))}</td></tr>`
         )
         .join("")}</tbody></table>`
    : "";

  const { semesterKata } = parsePeriode(periodeNama);
  const judul1 = `Rencana Dosen Pengampu Mata Kuliah${semesterKata ? ` Semester ${semesterKata}` : ""}`;
  const judul2 = `Program Studi ${prodi.nama} · ${labelSemester(c)}`;
  const filter = keteranganFilter(cat, c);
  const isi = blok.length
    ? tabelSemester + tabelRekap
    : `<div class="kosong">Belum ada mata kuliah atau kelas pada cakupan ini.</div>`;

  const logo = await getLogoDataUrl();
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(
    `Rencana Pengampu ${prodi.kode} — ${labelSemester(c)}`
  )}</title><style>${BASE_STYLES}${GAYA_RENCANA}</style></head>
  <body>
    ${kopHtml(logo)}
    ${docMetaHtml(judul1, judul2, periodeNama)}
    ${filter ? `<div class="catatan">${escapeHtml(filter)}</div>` : ""}
    ${isi}
    ${signatureHtml({ prodiNama: prodi.nama, kaprodiNama: prodi.kaprodiNama, kaprodiNip: prodi.kaprodiNip }, dekan, tanggal)}
    <div class="doc-footer-cetak">Dicetak ${escapeHtml(tanggal)}</div>
  </body></html>`;
  openPrintWindow(html);
}

// ── Excel ────────────────────────────────────────────────────────────────

export async function eksporRencanaExcel(
  cat: Catalog,
  jadwal: Jadwal[],
  c: CakupanRencana,
  periodeNama: string
) {
  const prodi = prodiById(cat, c.prodiId);
  if (!prodi) return;
  const blok = susunRencana(cat, jadwal, c);
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIJADWAL·FIKes";
  wb.created = new Date();

  const HIJAU = "FF0F5D2C";
  const HIJAU_MUDA = "FFE6F3EB";
  const gayaKepala = (row: import("exceljs").Row) => {
    row.font = { bold: true, color: { argb: HIJAU } };
    row.alignment = { vertical: "middle", wrapText: true };
    row.eachCell((cell) => {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HIJAU_MUDA } };
      cell.border = { bottom: { style: "thin", color: { argb: HIJAU } } };
    });
  };
  const judulLembar = (ws: import("exceljs").Worksheet, judul: string, lebar: number) => {
    ws.mergeCells(1, 1, 1, lebar);
    ws.getCell(1, 1).value = judul;
    ws.getCell(1, 1).font = { bold: true, size: 13, color: { argb: HIJAU } };
    ws.mergeCells(2, 1, 2, lebar);
    const filter = keteranganFilter(cat, c);
    ws.getCell(2, 1).value =
      `Program Studi ${prodi.nama} · ${labelSemester(c)} · ${periodeNama}` + (filter ? ` · ${filter}` : "");
    ws.getCell(2, 1).font = { italic: true, color: { argb: "FF3A463F" } };
  };

  // Lembar 1 — data datar, satu baris per mata kuliah × kelas.
  const ws = wb.addWorksheet("Rencana Pengampu");
  const kolom = [
    { header: "Semester", width: 10 },
    { header: "Kode", width: 15 },
    { header: "Mata Kuliah", width: 38 },
    { header: "SKS", width: 6 },
    { header: "Kelas", width: 14 },
    { header: "Dosen Pengampu", width: 44 },
    { header: "Jml Dosen", width: 10 },
    { header: "SKS per Dosen", width: 13 },
    { header: "Jadwal", width: 34 },
  ];
  judulLembar(ws, "Rencana Dosen Pengampu Mata Kuliah", kolom.length);
  kolom.forEach((k, i) => (ws.getColumn(i + 1).width = k.width));
  const BARIS_KEPALA = 4;
  ws.getRow(BARIS_KEPALA).values = kolom.map((k) => k.header);
  gayaKepala(ws.getRow(BARIS_KEPALA));

  for (const b of blok)
    for (const m of b.mk)
      for (const t of m.tim)
        for (const s of t.sel) {
          const n = t.dosenIds.length;
          ws.addRow([
            b.sem,
            m.mk.kode,
            m.mk.nama,
            m.mk.sks,
            s.kelas.nama,
            n ? namaDosen(cat, t.dosenIds) : "— belum ditetapkan —",
            n || null,
            n ? Math.round((m.mk.sks / n) * 100) / 100 : null,
            statusJadwal(cat, s.e),
          ]);
        }
  const barisAkhir = ws.rowCount;
  if (barisAkhir > BARIS_KEPALA)
    ws.autoFilter = { from: { row: BARIS_KEPALA, column: 1 }, to: { row: barisAkhir, column: kolom.length } };
  ws.views = [{ state: "frozen", ySplit: BARIS_KEPALA }];
  [1, 4, 7, 8].forEach((i) => (ws.getColumn(i).alignment = { horizontal: "center" }));

  // Lembar 2 — rekap beban dalam cakupan ini.
  const wr = wb.addWorksheet("Rekap Beban");
  judulLembar(wr, "Rekap Beban Dosen dalam Rencana Ini", 4);
  [6, 44, 14, 10].forEach((w, i) => (wr.getColumn(i + 1).width = w));
  wr.getRow(BARIS_KEPALA).values = ["No", "Dosen", "Jumlah Kelas", "SKS"];
  gayaKepala(wr.getRow(BARIS_KEPALA));
  rekapBeban(cat, blok).forEach((r, i) =>
    wr.addRow([i + 1, r.nama, r.kelas, Math.round(r.sks * 100) / 100])
  );
  wr.views = [{ state: "frozen", ySplit: BARIS_KEPALA }];
  [1, 3, 4].forEach((i) => (wr.getColumn(i).alignment = { horizontal: "center" }));

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaBerkas(cat, c, periodeNama, "xlsx");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
