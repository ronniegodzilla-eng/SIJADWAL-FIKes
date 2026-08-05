import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { getPublicSchedule, type PublicSchedule } from "@/lib/publicSchedule";
import JadwalPublik from "@/components/JadwalPublik";
import { Footer } from "@/components/Footer";

// Di-render ulang berkala, bukan tiap kunjungan — halaman tetap cepat dan
// pemakaian kuota Firestore tidak ikut naik seiring jumlah pengunjung.
// Perubahan jadwal biasanya tampil seketika lewat revalidasi on-demand
// (lihat beriTahuHalamanPublik di useAppData.ts); ini cadangan bila itu
// gagal (mis. jaringan petugas terputus tepat setelah menyimpan).
export const revalidate = 60;

export const metadata: Metadata = {
  title: "Jadwal Kuliah · FIKes UIS",
  description:
    "Jadwal kuliah Fakultas Ilmu Kesehatan Universitas Ibnu Sina — dapat dilihat per kelas, dosen, program studi, atau ruangan.",
};

export default async function JadwalPublikPage() {
  let data: PublicSchedule | null = null;
  let gagal = false;
  try {
    data = await getPublicSchedule();
  } catch (e) {
    // Jangan sampai halaman publik ikut tumbang saat sumber data bermasalah.
    console.error("Jadwal publik:", e instanceof Error ? e.message : e);
    gagal = true;
  }

  return (
    <div style={{ minHeight: "100vh", background: "#EEF1EF" }}>
      <header
        style={{
          background: "linear-gradient(155deg, #12703A 0%, #0F5D2C 60%, #0B4A24 100%)",
          color: "#EAF4EC",
          padding: "22px 16px 26px",
          marginBottom: 20,
        }}
      >
        <div style={{ maxWidth: 1180, margin: "0 auto" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
            <Image
              src="/logo-uis.png"
              alt="Universitas Ibnu Sina"
              width={38}
              height={38}
              style={{ objectFit: "contain" }}
            />
            <div style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: ".04em" }}>
              UNIVERSITAS IBNU SINA
            </div>
          </div>

          <h1
            style={{
              fontSize: 30,
              fontWeight: 800,
              margin: 0,
              letterSpacing: "-.02em",
              lineHeight: 1.15,
            }}
          >
            Jadwal Kuliah FIKes
          </h1>
          <p style={{ margin: "6px 0 0", fontSize: 14, color: "#B9D3C0" }}>
            Fakultas Ilmu Kesehatan
          </p>

          {data && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                marginTop: 14,
                padding: "6px 13px",
                borderRadius: 999,
                background: "rgba(246,201,21,.16)",
                border: "1px solid rgba(246,201,21,.4)",
                color: "#F6D64A",
                fontSize: 12.5,
                fontWeight: 700,
              }}
            >
              Periode {data.periodeNama}
            </div>
          )}
        </div>
      </header>

      {gagal ? (
        <Pesan
          judul="Jadwal sedang tidak dapat ditampilkan"
          detail="Terjadi gangguan saat memuat data. Silakan muat ulang halaman beberapa saat lagi."
        />
      ) : !data ? (
        <Pesan
          judul="Belum ada periode aktif"
          detail="Jadwal akan tampil di sini setelah admin fakultas mengaktifkan periode akademik."
        />
      ) : data.sesi.length === 0 ? (
        <Pesan
          judul={`Jadwal periode ${data.periodeNama} belum tersusun`}
          detail="Silakan cek kembali beberapa waktu lagi."
        />
      ) : (
        <JadwalPublik data={data} />
      )}

      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 16px 32px" }}>
        <Footer />
        <div style={{ textAlign: "center", marginTop: 10 }}>
          <Link href="/" style={{ fontSize: 12, color: "#6B776F" }}>
            Masuk sebagai petugas penjadwalan
          </Link>
        </div>
      </div>
    </div>
  );
}

function Pesan({ judul, detail }: { judul: string; detail: string }) {
  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "0 16px 40px" }}>
      <div
        style={{
          background: "#fff",
          border: "1px solid #E3E8E5",
          borderRadius: 14,
          padding: "44px 24px",
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 15, fontWeight: 700, color: "#3A463F" }}>{judul}</div>
        <div style={{ fontSize: 13, color: "#9AA69E", marginTop: 6 }}>{detail}</div>
      </div>
    </div>
  );
}
