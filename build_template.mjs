// build_template.mjs v3 - Template Isian per blok kegiatan (jumlah BK tiap kegiatan bisa beda)
// pakai: node build_template.mjs [nama-akun]
import XLSX from "xlsx";
import fs from "node:fs";
import { akunFromArgs, fileFor } from "./akun.mjs";

XLSX.set_fs(fs); // diperlukan di build ESM SheetJS untuk readFile/writeFile

const akun = akunFromArgs();
const MODALS = fileFor(akun, "modals", "json");
if (!fs.existsSync(MODALS)) {
  console.error(`File ${MODALS} tidak ada. Jalankan dulu: node login.mjs ${akun} lalu node modal_dump.mjs ${akun}`);
  process.exit(1);
}
// Nama file menyertakan tanggal & waktu generate: ddMMyyyyHHmm
const now = new Date();
const pad = (n) => String(n).padStart(2, "0");
const STAMP = `${pad(now.getDate())}${pad(now.getMonth() + 1)}${now.getFullYear()}${pad(now.getHours())}${pad(now.getMinutes())}`;
const XLSX_OUT = fileFor(akun, `template_realisasi_skp_${STAMP}`, "xlsx");
const HTML_OUT = fileFor(akun, "template_preview", "html");
const modals = JSON.parse(fs.readFileSync(MODALS, "utf8"));

const kegiatan = modals.map((m, i) => {
  const info = Object.fromEntries(m.tables[0].map(([k, v]) => [k, v]));
  const bkRows = m.tables[2] || [];
  const bkInputs = m.inputs.filter((x) => x.name.startsWith("url["));
  return {
    no: i + 1,
    uraian: info["Uraian Kegiatan"],
    jabatan: info["Jabatan"],
    target: Number(info["Target 1 Tahun"]),
    satuan: info["Satuan Hasil"],
    hasilKerja: info["Hasil Kerja"],
    bk: bkRows.map((r, j) => ({
      no: r[0], bukti: r[1], breakdown: r[2],
      field: bkInputs[j]?.name || "",
    })),
  };
});

// ---------- Sheet 1: Template Isian (blok per kegiatan) ----------
const data = [];
let baris = 1;
for (const k of kegiatan) {
  if (data.length) data.push([]);
  data.push([`KEGIATAN No. ${k.no} - ${k.uraian}`]);
  data.push([`Target 1 Tahun: ${k.target}`, `Jumlah BK: ${k.bk.length}`, `Jabatan: ${k.jabatan}`]);
  data.push([
    "Baris", "Tanggal Realisasi (YYYY-MM-DD)", "Kuantitas Realisasi",
    ...k.bk.map((b, j) => `BK ${j + 1} - ${String(b.bukti).slice(0, 70)}`),
  ]);
  const nRows = 12;
  for (let i = 0; i < nRows; i++) {
    data.push([baris++, "", "", ...Array(k.bk.length).fill("")]);
  }
}

const ws1 = XLSX.utils.aoa_to_sheet([
  ["TEMPLATE INPUT REALISASI SKP v2 - SIANITA (Tahun 2026)"],
  ["ATURAN: 1 baris = 1 kali input realisasi. Ada 4x input di bulan yang sama? Isi 4 baris dengan tanggal berbeda."],
  ["Tiap kegiatan punya blok sendiri dengan jumlah kolom BK sesuai kebutuhan kegiatan tersebut."],
  [],
  ...data,
]);
ws1["!cols"] = [
  { wch: 6 }, { wch: 17 }, { wch: 10 },
  ...Array.from({ length: Math.max(...kegiatan.map((k) => k.bk.length)) }, () => ({ wch: 14 })),
];
ws1["!merges"] = [
  { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
  { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } },
  { s: { r: 2, c: 0 }, e: { r: 2, c: 8 } },
];

// ---------- Sheet Panduan ----------
const panduan = [
  ["PANDUAN PENGISIAN"],
  [],
  ["1. Template terdiri dari blok per kegiatan. Tiap blok punya header BK sendiri sesuai jumlah BK kegiatan itu."],
  ["2. Satu baris = satu kali input realisasi (Tambah Realisasi -> isi Tanggal, Kuantitas, link BK -> Simpan)."],
  ["3. Realisasi boleh lebih dari 1x per bulan. Contoh kegiatan No. 1 Januari diisi 4 baris (06, 13, 20, 27)."],
  ["4. Tanggal Realisasi menentukan bulan pencatatan di SIANITA."],
  ["5. Kolom BK diisi link Google Drive bukti kinerja. Nama BK tiap kegiatan tertera di header blok."],
  ["6. Baris yang tidak dipakai boleh dibiarkan kosong atau dihapus."],
  ["7. Setelah template diisi, kirim file ini ke agent untuk diotomasi inputnya."],
  [],
  ["Ringkasan kegiatan:"],
  ...kegiatan.map((k) => [`   Kegiatan No. ${k.no}: ${k.bk.length} BK - ${k.uraian}`]),
];
const wsP = XLSX.utils.aoa_to_sheet(panduan);
wsP["!cols"] = [{ wch: 120 }];

// ---------- Sheet Detail BK ----------
const rows2 = [["No Kegiatan", "Uraian Kegiatan", "BK No", "Nama Bukti Kinerja", "Breakdown Aktivitas", "Field Form"]];
for (const k of kegiatan) for (const b of k.bk) rows2.push([k.no, k.uraian, Number(b.no), b.bukti, b.breakdown, b.field]);
const ws2 = XLSX.utils.aoa_to_sheet(rows2);
ws2["!cols"] = [{ wch: 8 }, { wch: 40 }, { wch: 5 }, { wch: 60 }, { wch: 60 }, { wch: 12 }];

// ---------- Sheet Info Kegiatan ----------
const rows3 = [["No", "Jabatan", "Uraian Kegiatan", "Target 1 Tahun", "Satuan Hasil", "Hasil Kerja", "Jumlah BK"]];
for (const k of kegiatan) rows3.push([k.no, k.jabatan, k.uraian, k.target, k.satuan, k.hasilKerja, k.bk.length]);
const ws3 = XLSX.utils.aoa_to_sheet(rows3);
ws3["!cols"] = [{ wch: 5 }, { wch: 24 }, { wch: 45 }, { wch: 8 }, { wch: 14 }, { wch: 50 }, { wch: 8 }];

const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, ws1, "Template Isian");
XLSX.utils.book_append_sheet(wb, wsP, "Panduan");
XLSX.utils.book_append_sheet(wb, ws2, "Detail Bukti Kinerja");
XLSX.utils.book_append_sheet(wb, ws3, "Info Kegiatan");

try {
  XLSX.writeFile(wb, XLSX_OUT);
  console.log(`${XLSX_OUT} dibuat:`, kegiatan.length, "kegiatan,", baris - 1, "baris data");
} catch (e) {
  if (e.code === "EBUSY" || e.code === "EPERM") {
    const alt = XLSX_OUT.replace(/\.xlsx$/, `-${Date.now()}.xlsx`);
    XLSX.writeFile(wb, alt);
    console.warn(`PERINGATAN: ${XLSX_OUT} terkunci (mungkin sedang dibuka di Excel).`);
    console.warn(`File disimpan sebagai ${alt} - tutup Excel lalu jalankan ulang untuk menimpa file utama.`);
  } else throw e;
}

// ---------- HTML preview ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const blocks = kegiatan.map((k) => `
  <section class="keg">
    <h2>Kegiatan No. ${k.no} <span class="target">Target ${k.target} &middot; ${k.bk.length} BK</span></h2>
    <p class="sub">${esc(k.uraian)}</p>
    <table>
      <tr><th>Baris</th><th>Tanggal Realisasi</th><th>Kuantitas</th>${k.bk.map((b, j) => `<th>BK ${j + 1}<div class="desc">${esc(String(b.bukti).slice(0, 60))}</div></th>`).join("")}</tr>
      ${Array.from({ length: 3 }, (_, i) => `<tr>
        <td>${i + 1}</td>
        <td><input type="date"></td>
        <td><input type="text" class="q"></td>
        ${k.bk.map(() => `<td><input type="text" placeholder="Link Drive"></td>`).join("")}
      </tr>`).join("")}
      <tr><td colspan="${3 + k.bk.length}" class="dots">&hellip; ${k.no === 1 ? 15 : 12} baris per kegiatan &hellip;</td></tr>
    </table>
  </section>`).join("");

const html = `<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>Template Realisasi SKP v2 - per kegiatan</title>
<style>
  body{font-family:Segoe UI,Arial,sans-serif;background:#f3f5f7;margin:24px;color:#222}
  h1{font-size:20px;margin:0 0 4px}
  .meta{color:#666;margin-bottom:14px;font-size:13px}
  .note{background:#fff8e1;border:1px solid #e6d48a;border-radius:6px;padding:10px 12px;font-size:13px;max-width:1000px;margin-bottom:16px}
  .keg{background:#fff;border:1px solid #d5dbe1;border-radius:8px;margin-bottom:18px;padding:14px 16px;box-shadow:0 1px 2px rgba(0,0,0,.05);max-width:1100px;overflow-x:auto}
  .keg h2{font-size:15px;margin:0;color:#1a5f2e}
  .keg h2 .target{font-weight:400;color:#555;font-size:13px;margin-left:10px}
  .sub{margin:4px 0 10px;color:#333;font-size:13px}
  table{border-collapse:collapse;width:100%;font-size:12.5px;min-width:640px}
  th{background:#e8f1e9;color:#1a5f2e;border:1px solid #c9d6cb;padding:5px 7px;text-align:left}
  th .desc{font-weight:400;color:#558;font-size:10.5px;max-width:160px}
  td{border:1px solid #dde3e8;padding:4px 6px}
  td.dots{color:#888;font-style:italic;text-align:center}
  input{width:95%;padding:4px 6px;border:1px solid #b9c2cb;border-radius:4px;font-size:12px}
  input.q{width:55px}
</style></head><body>
<h1>Template Input Realisasi SKP v2 &mdash; per blok kegiatan</h1>
<div class="meta">Tiap kegiatan punya header BK sendiri &middot; 1 baris = 1 kali input realisasi</div>
<div class="note"><b>Aturan:</b> jika realisasi 4 kali di bulan yang sama, buat <b>4 baris</b> dengan tanggal berbeda. Jumlah kolom BK mengikuti kebutuhan tiap kegiatan.</div>
${blocks}
</body></html>`;
fs.writeFileSync(HTML_OUT, html);
console.log(`${HTML_OUT} dibuat`);
