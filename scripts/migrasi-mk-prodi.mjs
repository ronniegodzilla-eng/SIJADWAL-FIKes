// Migrasi satu kali: mataKuliah.prodiId (string) → prodiIds (array).
// Aman dijalankan berulang. `node scripts/migrasi-mk-prodi.mjs --apply`
// tanpa --apply hanya melaporkan (dry-run).
import { readFileSync } from "node:fs";
import admin from "firebase-admin";

const key = JSON.parse(readFileSync(".secrets/serviceAccountKey.json", "utf8"));
admin.initializeApp({ credential: admin.credential.cert(key) });
const db = admin.firestore();
const APPLY = process.argv.includes("--apply");
const hapus = admin.firestore.FieldValue.delete();

const snap = await db.collection("mataKuliah").get();
const batch = db.batch();
let perlu = 0,
  sudah = 0,
  tanpaProdi = 0;

for (const d of snap.docs) {
  const x = d.data();
  if (Array.isArray(x.prodiIds) && x.prodiIds.length) {
    sudah++;
    if (x.prodiId !== undefined && APPLY) batch.update(d.ref, { prodiId: hapus });
  } else if (typeof x.prodiId === "string" && x.prodiId) {
    perlu++;
    if (APPLY) batch.update(d.ref, { prodiIds: [x.prodiId], prodiId: hapus });
  } else {
    tanpaProdi++;
    console.log("  tanpa prodi:", d.id, JSON.stringify(x));
  }
}

if (APPLY) await batch.commit();
console.log(
  `total=${snap.size} perlu-migrasi=${perlu} sudah-array=${sudah} tanpa-prodi=${tanpaProdi} ${
    APPLY ? "(DITERAPKAN)" : "(dry-run)"
  }`
);
process.exit(0);
