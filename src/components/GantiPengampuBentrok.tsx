"use client";

import { useState } from "react";
import type { FormDraft, Jadwal, JadwalRaw } from "@/lib/types";
import { Catalog, dosenById, kelasById, labelRuangan, mkById } from "@/lib/catalog";
import { DAYS } from "@/lib/config";
import { m2t } from "@/lib/time";
import { validate } from "@/lib/validation";
import { cariSlot } from "@/lib/slot";
import { HoverBox } from "./primitives";

/**
 * Pengampu sebuah entri yang SUDAH berjam diganti di Perencanaan Dosen, dan
 * dosen baru bentrok pada jam itu. Penggantian tidak boleh tersimpan apa
 * adanya: pilih slot kosong untuk dosen baru (dosen + jam tersimpan
 * bersamaan), lepas jamnya supaya dijadwalkan ulang nanti, atau batal.
 */
export function GantiPengampuBentrok(p: {
  catalog: Catalog;
  jadwal: Jadwal[];
  entri: Jadwal;
  dosenBaru: string[];
  userId: string;
  onSimpan: (entry: JadwalRaw) => Promise<void>;
  onTutup: () => void;
}) {
  const { catalog: cat, entri } = p;
  const [sibuk, setSibuk] = useState(false);
  const mk = mkById(cat, entri.mkId);
  const kelas = kelasById(cat, entri.kelasId);
  const nama = (ids: string[]) => ids.map((id) => dosenById(cat, id)?.nama ?? id).join(" / ");

  const draft = (hari: number, jamMulai: number): FormDraft => ({
    mataKuliahId: entri.mkId,
    kelasId: entri.kelasId,
    dosenIds: p.dosenBaru,
    mode: entri.mode,
    ruanganId: entri.ruanganId ?? "",
    hari,
    jamMulai,
  });
  const valSekarang = validate(cat, p.jadwal, draft(entri.hari, entri.jamMulai), entri.id);

  // Entri ini sendiri dikeluarkan dari pembanding — kalau tidak, jam lamanya
  // dianggap "kelas sudah terisi" dan slot di sekitarnya hilang.
  const lain = p.jadwal.filter((j) => j.id !== entri.id);
  const hasil = cariSlot(cat, lain, {
    mataKuliahId: entri.mkId,
    kelasId: entri.kelasId,
    dosenIds: p.dosenBaru,
    mode: entri.mode,
    ruanganId: entri.ruanganId ?? "",
  });

  async function simpan(raw: JadwalRaw) {
    if (sibuk) return;
    setSibuk(true);
    try {
      await p.onSimpan(raw);
      p.onTutup();
    } finally {
      setSibuk(false);
    }
  }

  function pilihSlot(hari: number, jamMulai: number) {
    const v = validate(cat, p.jadwal, draft(hari, jamMulai), entri.id);
    if (v.conflicts.length) return; // tidak semestinya terjadi: cariSlot sudah menyaring C1–C3
    simpan({
      id: entri.id,
      mkId: entri.mkId,
      kelasId: entri.kelasId,
      dosenIds: [...p.dosenBaru],
      mode: entri.mode,
      ruanganId: entri.ruanganId,
      hari,
      jamMulai,
      overrideWarnings: v.warnings.map((w) => ({
        kode: w.kode,
        userId: p.userId,
        timestamp: Date.now(),
      })),
    });
  }

  function lepasJam() {
    simpan({
      id: entri.id,
      mkId: entri.mkId,
      kelasId: entri.kelasId,
      dosenIds: [...p.dosenBaru],
      mode: entri.mode,
      ruanganId: entri.ruanganId,
      hari: 0,
      jamMulai: 0,
    });
  }

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 70,
        background: "rgba(15,40,25,.42)",
        display: "flex",
        alignItems: "flex-start",
        justifyContent: "center",
        padding: "48px 20px",
        overflow: "auto",
      }}
      onClick={() => !sibuk && p.onTutup()}
    >
      <div
        role="dialog"
        aria-label="Pengampu baru bentrok"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          maxWidth: 640,
          background: "#fff",
          borderRadius: 16,
          boxShadow: "0 24px 60px rgba(0,0,0,.28)",
          overflow: "hidden",
        }}
      >
        <div style={{ padding: "18px 22px", borderBottom: "1px solid #E9EDEA" }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#C4363B" }}>
            Pengampu baru bentrok — jadwal wajib dipindah
          </div>
          <div style={{ fontSize: 12.5, color: "#3A463F", marginTop: 6, lineHeight: 1.55 }}>
            <b>{mk?.nama}</b> · {kelas?.nama} sudah dijadwalkan{" "}
            <b>
              {DAYS[entri.hari]} {m2t(entri.jamMulai)}–{m2t(entri.jamSelesai)}
            </b>{" "}
            ({labelRuangan(cat, entri)}).
            <br />
            Pengampu: <s style={{ color: "#8A968E" }}>{nama(entri.dosenIds)}</s> →{" "}
            <b>{nama(p.dosenBaru)}</b>
          </div>
        </div>

        <div style={{ padding: "16px 22px", display: "flex", flexDirection: "column", gap: 8 }}>
          {valSekarang.conflicts.map((c, i) => (
            <div
              key={i}
              style={{
                padding: "10px 12px",
                background: "#FDECEC",
                border: "1px solid #F3C7C7",
                borderLeft: "3px solid #D64545",
                borderRadius: 9,
                fontSize: 12,
                color: "#7C2A2E",
                lineHeight: 1.5,
              }}
            >
              <b style={{ color: "#C4363B" }}>
                {c.kode} · {c.judul}:
              </b>{" "}
              {c.detail}
            </div>
          ))}
        </div>

        <div style={{ padding: "0 22px 8px" }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: "#3A463F", marginBottom: 4 }}>
            Pilih slot kosong untuk pengampu baru
          </div>
          <div style={{ fontSize: 11.5, color: "#6B776F", marginBottom: 10 }}>
            Slot di bawah bebas bentrok untuk {nama(p.dosenBaru)}, kelas {kelas?.nama}
            {entri.mode === "offline" && entri.ruanganId
              ? `, dan ruang ${labelRuangan(cat, entri)}`
              : ""}
            . Klik satu slot — pengampu dan jam baru tersimpan bersamaan.
          </div>
          <div style={{ maxHeight: 300, overflow: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
            {hasil.count === 0 && (
              <div style={{ fontSize: 12.5, color: "#A87400", padding: "8px 0" }}>
                Tidak ada slot kosong sepekan untuk kombinasi ini
                {entri.mode === "offline" && entri.ruanganId ? " di ruang yang sama" : ""}. Lepas
                jamnya, lalu jadwalkan ulang lewat Cari Slot Kosong dengan ruang lain.
              </div>
            )}
            {hasil.rows
              .filter((r) => !r.empty)
              .map((r) => (
                <div key={r.hari} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <div style={{ width: 52, flexShrink: 0, fontSize: 12, fontWeight: 700, color: "#3A463F", paddingTop: 6 }}>
                    {r.day}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {r.slots.map((s) => {
                      const w = validate(cat, p.jadwal, draft(r.hari, s.start), entri.id).warnings;
                      return (
                        <HoverBox
                          key={s.start}
                          as="button"
                          onClick={() => pilihSlot(r.hari, s.start)}
                          title={w.length ? w.map((x) => `${x.kode}: ${x.detail}`).join("\n") : undefined}
                          style={{
                            padding: "5px 10px",
                            borderRadius: 7,
                            border: `1px solid ${w.length ? "#ECDCB0" : "#C4E2CE"}`,
                            background: w.length ? "#FBF3E0" : "#E6F3EB",
                            color: w.length ? "#7A5B12" : "#0F5D2C",
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: sibuk ? "wait" : "pointer",
                          }}
                          hoverStyle={{ filter: "brightness(.95)" }}
                        >
                          {s.label}
                          {w.length ? " ⚠" : ""}
                        </HoverBox>
                      );
                    })}
                  </div>
                </div>
              ))}
          </div>
          {hasil.count > 0 && (
            <div style={{ fontSize: 11, color: "#8A968E", marginTop: 8 }}>
              Slot bertanda ⚠ lolos bentrok tetapi memicu peringatan (beban SKS / sesi
              beruntun) — arahkan kursor untuk detailnya; peringatan dicatat sebagai override.
            </div>
          )}
        </div>

        <div
          style={{
            padding: "14px 22px",
            borderTop: "1px solid #E9EDEA",
            display: "flex",
            gap: 8,
            justifyContent: "flex-end",
            flexWrap: "wrap",
            marginTop: 8,
          }}
        >
          <HoverBox
            as="button"
            onClick={lepasJam}
            style={{
              padding: "9px 14px",
              borderRadius: 9,
              border: "1px solid #E0A100",
              background: "#fff",
              color: "#A87400",
              fontSize: 12.5,
              fontWeight: 700,
              cursor: sibuk ? "wait" : "pointer",
            }}
            hoverStyle={{ background: "#FBF3E0" }}
          >
            Lepas jamnya — jadwalkan ulang nanti
          </HoverBox>
          <HoverBox
            as="button"
            onClick={p.onTutup}
            style={{
              padding: "9px 14px",
              borderRadius: 9,
              border: "1px solid #DDE4DF",
              background: "#fff",
              color: "#5E6B62",
              fontSize: 12.5,
              fontWeight: 700,
              cursor: "pointer",
            }}
            hoverStyle={{ background: "#F1F4F2" }}
          >
            Batal — pengampu tidak diganti
          </HoverBox>
        </div>
      </div>
    </div>
  );
}
