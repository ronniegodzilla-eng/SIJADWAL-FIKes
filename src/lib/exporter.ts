import type { Jadwal, PengaturanFakultas } from "./types";
import {
  Catalog,
  mkById,
  kelasById,
  prodiById,
  dosenById,
  labelRuangan,
  sudahDijadwalkan,
} from "./catalog";
import { DAYS, BATAS_SKS } from "./config";
import { hitungBeban } from "./beban";
import { m2t, fmtSks } from "./time";

export type ExportKind = "prodi" | "dosen" | "ruangan";
export type ExportFormat = "pdf" | "excel";

interface Grup {
  semester: number;
  kelasNama: string;
  rows: (string | number)[][];
}
interface Section {
  title: string;
  headers: string[];
  /** Tabel datar (kind dosen/ruangan). */
  rows?: (string | number)[][];
  /** Tabel dikelompokkan, mis. per kelas (kind prodi). */
  groups?: Grup[];
  footer?: string;
  /** Hanya diisi untuk kind prodi — kaprodi prodi ini + Dekan menandatangani. */
  signature?: { prodiNama: string; kaprodiNama?: string; kaprodiNip?: string };
}

export const escapeHtml = (s: string | number) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

function jadwalRows(cat: Catalog, entries: Jadwal[], opts?: { withKelas?: boolean }) {
  const withKelas = opts?.withKelas ?? true;
  return entries
    .slice()
    .sort((a, b) => a.hari - b.hari || a.jamMulai - b.jamMulai)
    .map((e) => {
      const mk = mkById(cat, e.mkId);
      const room = labelRuangan(cat, e);
      const row: (string | number)[] = [
        DAYS[e.hari],
        `${m2t(e.jamMulai)}–${m2t(e.jamSelesai)}`,
        mk?.kode ?? "",
        mk?.nama ?? "",
      ];
      if (withKelas) row.push(kelasById(cat, e.kelasId)?.nama ?? "");
      // Nama lengkap beserta gelar; team teaching dipisah "/" (bukan koma,
      // supaya tak rancu dengan koma di dalam gelar itu sendiri).
      row.push(
        e.dosenIds.map((id) => dosenById(cat, id)?.nama ?? "").join(" / "),
        room
      );
      return row;
    });
}

const JADWAL_HEADERS = ["Hari", "Waktu", "Kode", "Mata Kuliah", "Kelas", "Dosen", "Ruang"];
const JADWAL_HEADERS_NO_KELAS = ["Hari", "Waktu", "Kode", "Mata Kuliah", "Dosen", "Ruang"];

/**
 * Bangun daftar section untuk satu jenis ekspor.
 * @param prodiId  kind "prodi" saja: batasi ke satu prodi (dipilih di UI
 *                 sebelum ekspor) — dokumen tidak lagi menggabung semua
 *                 prodi supaya bisa ditandatangani per prodi.
 */
function buildSections(cat: Catalog, jadwal: Jadwal[], kind: ExportKind, prodiId?: string): Section[] {
  if (kind === "prodi") {
    const prodiList = prodiId ? cat.prodi.filter((p) => p.id === prodiId) : cat.prodi;
    return prodiList.map((p) => {
      const entries = jadwal.filter((j) => j.prodiId === p.id);
      const kelasIds = Array.from(new Set(entries.map((j) => j.kelasId)));
      const kelasList = kelasIds
        .map((id) => kelasById(cat, id))
        .filter((k): k is NonNullable<typeof k> => !!k)
        .sort((a, b) => a.nama.localeCompare(b.nama, "id"));
      return {
        title: `${p.kode} — ${p.nama}`,
        headers: JADWAL_HEADERS_NO_KELAS,
        groups: kelasList.map((k) => ({
          semester: k.sem,
          kelasNama: k.nama,
          rows: jadwalRows(
            cat,
            entries.filter((j) => j.kelasId === k.id),
            { withKelas: false }
          ),
        })),
        signature: { prodiNama: p.nama, kaprodiNama: p.kaprodiNama, kaprodiNip: p.kaprodiNip },
      };
    });
  }
  if (kind === "dosen") {
    return cat.dosen.map((d) => {
      const entries = jadwal.filter((j) => j.dosenIds.includes(d.id));
      const totalSks = entries.reduce((s, j) => s + j.sksEff, 0);
      return {
        title: `${d.nama} · NIDN ${d.nidn}`,
        headers: JADWAL_HEADERS,
        rows: jadwalRows(cat, entries),
        footer: `Total SKS efektif: ${fmtSks(totalSks)}`,
      };
    });
  }
  return cat.ruangan.map((r) => ({
    title: `${r.kode} — ${r.nama} (${r.gedung})`,
    headers: JADWAL_HEADERS,
    rows: jadwalRows(
      cat,
      jadwal.filter((j) => j.mode === "offline" && j.ruanganId === r.id)
    ),
  }));
}

const KIND_LABEL: Record<ExportKind, string> = {
  prodi: "Jadwal per Prodi",
  dosen: "Jadwal per Dosen",
  ruangan: "Jadwal per Ruangan",
};

// ── Kop surat (kepala dokumen resmi, hanya untuk PDF) ──────────────────
let logoDataUrlCache: Promise<string> | null = null;

/** Ambil logo UIS dan ubah ke data URI — di-cache agar hanya sekali fetch per sesi. */
export function getLogoDataUrl(): Promise<string> {
  if (!logoDataUrlCache) {
    logoDataUrlCache = fetch("/logo-uis.png")
      .then((res) => res.blob())
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          })
      );
  }
  return logoDataUrlCache;
}

export function kopHtml(logoDataUrl: string): string {
  // Alamat & email ikut di dalam .kop-text (bukan sibling terpisah) supaya
  // rata tengahnya persis sejajar dengan baris yayasan/universitas/fakultas
  // di atasnya — sebelumnya dipusatkan relatif ke lebar berbeda sehingga
  // terlihat tidak sejajar.
  return `<div class="kop">
    <img src="${logoDataUrl}" class="kop-logo" alt="Logo UIS" />
    <div class="kop-text">
      <div class="kop-yayasan">YAYASAN PENDIDIKAN IBNU SINA BATAM (YAPISTA)</div>
      <div class="kop-univ">UNIVERSITAS IBNU SINA(UIS)</div>
      <div class="kop-fakultas">FAKULTAS ILMU KESEHATAN</div>
      <div class="kop-alamat">Jalan Teuku Umar, Lubuk Baja Kota Batam. Telp. (0778) 4083113</div>
      <div class="kop-email">Email : <a href="mailto:FIKes.UIS@uis.ac.id">FIKes.UIS@uis.ac.id</a></div>
    </div>
  </div>
  <div class="kop-garis"></div>`;
}

export function signatureHtml(
  sig: { prodiNama: string; kaprodiNama?: string; kaprodiNip?: string },
  dekan: PengaturanFakultas,
  tanggal: string
): string {
  const kNama = sig.kaprodiNama?.trim();
  const dNama = dekan.dekanNama?.trim();
  return `<div class="ttd-row">
    <div class="ttd-col">
      <div>Menyetujui,</div>
      <div>Kaprodi ${escapeHtml(sig.prodiNama)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-nama">${kNama ? escapeHtml(kNama) : "( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )"}</div>
      ${sig.kaprodiNip ? `<div class="ttd-nip">NIP. ${escapeHtml(sig.kaprodiNip)}</div>` : ""}
    </div>
    <div class="ttd-col">
      <div>Mengesahkan,</div>
      <div>Batam, ${escapeHtml(tanggal)}</div>
      <div>Dekan Fakultas Ilmu Kesehatan</div>
      <div class="ttd-space"></div>
      <div class="ttd-nama">${dNama ? escapeHtml(dNama) : "( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )"}</div>
      ${dekan.dekanNip ? `<div class="ttd-nip">NIP. ${escapeHtml(dekan.dekanNip)}</div>` : ""}
    </div>
  </div>`;
}

function closingSignatureHtml(dekan: PengaturanFakultas, tanggal: string): string {
  const dNama = dekan.dekanNama?.trim();
  return `<div class="ttd-row ttd-row-end">
    <div class="ttd-col">
      <div>Mengesahkan,</div>
      <div>Batam, ${escapeHtml(tanggal)}</div>
      <div>Dekan Fakultas Ilmu Kesehatan</div>
      <div class="ttd-space"></div>
      <div class="ttd-nama">${dNama ? escapeHtml(dNama) : "( &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; )"}</div>
      ${dekan.dekanNip ? `<div class="ttd-nip">NIP. ${escapeHtml(dekan.dekanNip)}</div>` : ""}
    </div>
  </div>`;
}

export const BASE_STYLES = `
    @page{size:portrait;margin:16mm;}
    body{font-family:'Plus Jakarta Sans',Arial,sans-serif;color:#17251c;padding:28px;}
    /* Logo mengambang di kiri (position:absolute) supaya TIDAK memakan
       lebar baris — blok teks jadi bisa rata tengah terhadap lebar penuh
       halaman (sejajar dengan tabel/isi surat di bawahnya), bukan rata
       tengah terhadap sisa lebar setelah logo. */
    .kop{position:relative;min-height:96px;}
    .kop-logo{position:absolute;left:0;top:0;width:96px;height:96px;object-fit:contain;}
    .kop-text{font-family:'Times New Roman',Georgia,serif;text-align:center;}
    .kop-yayasan{font-size:14px;font-weight:700;color:#0f5d2c;letter-spacing:.02em;}
    .kop-univ{font-size:28px;font-weight:700;color:#0f5d2c;margin-top:2px;}
    .kop-fakultas{font-size:25px;font-weight:700;color:#111;margin-top:2px;}
    .kop-alamat,.kop-email{text-align:center;font-size:12.5px;color:#222;margin-top:3px;}
    .kop-email a{color:#1a4fba;text-decoration:underline;}
    .kop-garis{margin-top:8px;margin-bottom:16px;border-top:3px solid #0f5d2c;border-bottom:1px solid #0f5d2c;}
    .doc-head{border-bottom:2px solid #0f5d2c;padding-bottom:12px;margin-bottom:18px;}
    .doc-head h1{margin:0;font-size:18px;color:#0f5d2c;}
    .doc-meta{text-align:center;margin:2px 0 20px;}
    .doc-meta-judul{font-size:14.5px;font-weight:800;color:#17251c;}
    .doc-meta-sub{font-size:13px;font-weight:700;color:#17251c;margin-top:3px;}
    .doc-meta-baris{font-size:12.5px;color:#3a463f;margin-top:2px;}
    .doc-footer-cetak{text-align:center;font-size:11px;color:#9aa69e;margin-top:28px;}
    h2{font-size:14px;margin:22px 0 8px;color:#17251c;}
    .grup-info{font-size:12.5px;font-weight:700;color:#3a463f;margin:16px 0 6px;line-height:1.6;}
    table{width:100%;border-collapse:collapse;font-size:12px;}
    th,td{border:1px solid #d8ded9;padding:6px 9px;text-align:left;}
    th{background:#e6f3eb;color:#0f5d2c;font-weight:700;}
    .sec-footer{font-size:12px;font-weight:700;margin:6px 0 0;color:#0f5d2c;}
    .kosong{color:#999;font-style:italic;font-size:12px;margin:6px 0 18px;}
    .ttd-row{display:flex;justify-content:space-between;margin-top:30px;font-size:12px;}
    .ttd-row-end{justify-content:flex-end;}
    .ttd-col{width:44%;text-align:center;}
    .ttd-row-end .ttd-col{width:44%;}
    .ttd-space{height:56px;}
    .ttd-nama{font-weight:700;text-decoration:underline;}
    .ttd-nip{font-size:11px;color:#444;margin-top:1px;}
    *{-webkit-print-color-adjust:exact;print-color-adjust:exact;color-adjust:exact;}
    @media print{body{padding:0;}}
`;

const FAKULTAS_LABEL = "Fakultas Ilmu Kesehatan · Universitas Ibnu Sina";

function renderTable(headers: string[], rows: (string | number)[][]): string {
  const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const body = rows.length
    ? rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${headers.length}" style="color:#999;font-style:italic">Tidak ada jadwal</td></tr>`;
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Pisah "Ganjil 2026/2027" -> kata semester + tahun akademik. */
export function parsePeriode(periodeNama: string): { semesterKata: string; tahunAkademik: string } {
  const m = periodeNama.match(/^(Ganjil|Genap)\s+(.+)$/i);
  if (m) return { semesterKata: m[1], tahunAkademik: m[2] };
  return { semesterKata: "", tahunAkademik: periodeNama };
}

/**
 * Info awal dokumen — rata tengah, berurutan: judul1 (mis. "Jadwal
 * Perkuliahan Semester Ganjil"), judul2 (mis. "Program Studi X"), nama
 * fakultas, nama universitas, tahun akademik.
 */
export function docMetaHtml(judul1: string, judul2: string, periodeNama: string): string {
  const { tahunAkademik } = parsePeriode(periodeNama);
  return `<div class="doc-meta">
    <div class="doc-meta-judul">${escapeHtml(judul1)}</div>
    ${judul2 ? `<div class="doc-meta-sub">${escapeHtml(judul2)}</div>` : ""}
    <div class="doc-meta-baris">Fakultas Ilmu Kesehatan (FIKes)</div>
    <div class="doc-meta-baris">Universitas Ibnu Sina</div>
    <div class="doc-meta-baris">${escapeHtml(tahunAkademik)}</div>
  </div>`;
}

function documentHtml(
  sections: Section[],
  judulKedua: string,
  docTitle: string,
  periodeNama: string,
  tanggalCetak: string,
  format: ExportFormat,
  logoDataUrl: string,
  dekan: PengaturanFakultas,
  closingSignature: boolean
): string {
  const pdf = format === "pdf";

  const body = sections
    .map((sec) => {
      let tablesHtml: string;
      if (sec.groups) {
        tablesHtml = sec.groups.length
          ? sec.groups
              .map(
                (g) =>
                  `<div class="grup-info"><div>Semester: ${escapeHtml(g.semester)}</div><div>Kelas: ${escapeHtml(
                    g.kelasNama
                  )}</div></div>${renderTable(sec.headers, g.rows)}`
              )
              .join("")
          : `<div class="kosong">Tidak ada jadwal untuk prodi ini.</div>`;
      } else {
        tablesHtml = renderTable(sec.headers, sec.rows ?? []);
      }
      const footer = sec.footer ? `<div class="sec-footer">${escapeHtml(sec.footer)}</div>` : "";
      const ttd = pdf && sec.signature ? signatureHtml(sec.signature, dekan, tanggalCetak) : "";
      // Saat hanya satu section (ekspor per prodi, kini selalu satu prodi
      // per dokumen), judulnya sudah tampil di info awal — jangan diulang.
      const judul = sections.length > 1 ? `<h2>${escapeHtml(sec.title)}</h2>` : "";
      return `${judul}${tablesHtml}${footer}${ttd}`;
    })
    .join("");

  const head = pdf
    ? kopHtml(logoDataUrl)
    : `<div class="doc-head"><h1>${escapeHtml(FAKULTAS_LABEL)}</h1></div>`;
  const closingTtd = pdf && closingSignature ? closingSignatureHtml(dekan, tanggalCetak) : "";
  const footerCetak = pdf
    ? `<div class="doc-footer-cetak">Dicetak ${escapeHtml(tanggalCetak)}</div>`
    : "";
  const { semesterKata } = parsePeriode(periodeNama);
  const judul1 = semesterKata ? `Jadwal Perkuliahan Semester ${semesterKata}` : "Jadwal Perkuliahan";

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(
    docTitle
  )}</title><style>${BASE_STYLES}</style></head>
  <body>
    ${head}
    ${docMetaHtml(judul1, judulKedua, periodeNama)}
    ${body}
    ${closingTtd}
    ${footerCetak}
  </body></html>`;
}

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openPrintWindow(html: string) {
  const w = window.open("", "_blank");
  if (!w) {
    alert("Popup diblokir. Izinkan popup untuk mencetak PDF.");
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}

/**
 * Ekspor jadwal ke PDF (print dialog, dengan kop surat resmi & tanda
 * tangan pengesahan) atau Excel (.xls, data saja).
 * Ekspor per prodi dikelompokkan per kelas/rombel, dan ditandatangani
 * Kaprodi prodi itu + Dekan. Ekspor per dosen/ruangan ditutup dengan
 * satu tanda tangan Dekan di akhir dokumen (lintas prodi).
 */
export async function exportJadwal(
  cat: Catalog,
  jadwal: Jadwal[],
  kind: ExportKind,
  format: ExportFormat,
  periodeNama: string,
  tanggalCetak: string,
  dekan: PengaturanFakultas,
  /** kind "prodi" saja: prodi terpilih — dokumen hanya berisi prodi itu. */
  prodiId?: string
) {
  const prodi = kind === "prodi" && prodiId ? prodiById(cat, prodiId) : undefined;
  // judulKedua = baris kedua pada info awal dokumen ("Program Studi X" bila
  // ekspor per prodi, atau label umum untuk ekspor lintas prodi); docTitle =
  // judul tab/berkas cetak, sedikit lebih deskriptif.
  const judulKedua = prodi ? `Program Studi ${prodi.nama}` : KIND_LABEL[kind];
  const docTitle = prodi ? `Jadwal ${prodi.kode} — ${prodi.nama}` : KIND_LABEL[kind];
  // Dokumen jadwal hanya memuat entri yang sudah punya hari & jam; entri
  // perencanaan tetap ikut di Rekap Beban Dosen karena bebannya nyata.
  const sections = buildSections(cat, jadwal.filter(sudahDijadwalkan), kind, prodiId);
  const slugParts = ["sijadwal", kind, prodi?.kode, periodeNama.replace(/[^\w]+/g, "-")].filter(Boolean);
  const slug = slugParts.join("-");
  const closingSignature = kind !== "prodi";

  if (format === "excel") {
    const html = documentHtml(sections, judulKedua, docTitle, periodeNama, tanggalCetak, "excel", "", dekan, false);
    triggerDownload(html, `${slug}.xls`, "application/vnd.ms-excel");
    return;
  }

  const logoDataUrl = await getLogoDataUrl();
  const html = documentHtml(
    sections,
    judulKedua,
    docTitle,
    periodeNama,
    tanggalCetak,
    "pdf",
    logoDataUrl,
    dekan,
    closingSignature
  );
  openPrintWindow(html);
}

/**
 * Ekspor Rekap Beban Mengajar Dosen ke PDF — satu baris per dosen, SKS
 * efektif dikelompokkan per kolom prodi, plus kolom total. Beban di atas
 * batas ditandai merah, mengikuti tampilan pada layar.
 */
export async function exportRekapBeban(
  cat: Catalog,
  jadwal: Jadwal[],
  periodeNama: string,
  tanggalCetak: string
) {
  const rekap = hitungBeban(cat, jadwal).map((b) => ({
    b,
    perProdi: cat.prodi.map((p) => b.perProdi[p.id] ?? 0),
  }));

  const headers = [
    "#",
    "Dosen",
    "NIDN",
    ...cat.prodi.map((p) => p.kode),
    "Total SKS",
    "Jika Sendiri",
  ];
  const head = headers
    .map((h, i) => `<th style="${i >= 3 ? "text-align:center;" : ""}">${escapeHtml(h)}</th>`)
    .join("");
  const body = rekap.length
    ? rekap
        .map((r, i) => {
          const cells = [
            String(i + 1),
            r.b.nama,
            r.b.nidn,
            ...r.perProdi.map((v) => (v > 0 ? fmtSks(v) : "—")),
          ];
          const over = r.b.dibagi > BATAS_SKS;
          const totalCell =
            `<td style="text-align:center;font-weight:700;${over ? "color:#c4363b;" : ""}">` +
            `${escapeHtml(fmtSks(r.b.dibagi))} SKS</td>` +
            `<td style="text-align:center;color:#666;">${escapeHtml(fmtSks(r.b.sendiri))} SKS</td>`;
          return `<tr>${cells
            .map((c, ci) => `<td style="${ci >= 3 ? "text-align:center;" : ""}">${escapeHtml(c)}</td>`)
            .join("")}${totalCell}</tr>`;
        })
        .join("")
    : `<tr><td colspan="${headers.length}" style="color:#999;font-style:italic">Belum ada dosen aktif</td></tr>`;

  const logoDataUrl = await getLogoDataUrl();
  const title = "Rekap Beban Mengajar Dosen";
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(
    title
  )}</title><style>${BASE_STYLES}</style></head>
  <body>
    ${kopHtml(logoDataUrl)}
    ${docMetaHtml(title, "", periodeNama)}
    <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
    <div class="doc-footer-cetak">Dicetak ${escapeHtml(tanggalCetak)}</div>
  </body></html>`;

  openPrintWindow(html);
}
