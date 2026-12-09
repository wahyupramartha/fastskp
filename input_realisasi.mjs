// input_realisasi.mjs - isi otomatis form Realisasi SKP dari template Excel
// pakai: node input_realisasi.mjs [file.xlsx] [--submit] [--akun nama]
// Tanpa --submit = dry run: hanya menampilkan data yang akan diinput.
import { chromium } from "playwright";
import XLSX from "xlsx";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { profileDir } from "./akun.mjs";

XLSX.set_fs(fs); // diperlukan di build ESM SheetJS untuk readFile/writeFile

const args = process.argv.slice(2);
const submit = args.includes("--submit");
const fillOnly = args.includes("--isi-saja");
const akunArg = args.find((a) => a.startsWith("--akun="));
const akun = akunArg ? akunArg.split("=")[1] : "default";
const fileArg = args.find((a) => !a.startsWith("--"));

// ---------- pilih file template ----------
// Folder khusus: taruh template (nama bebas) di sini.
const FOLDER = "input_bukti_kinerja_otomatis";
fs.mkdirSync(FOLDER, { recursive: true });

const xlsxIn = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => /\.xlsx$/i.test(f) && !f.startsWith("~$"))
        .map((f) => path.join(dir, f))
    : [];

let FILE = fileArg;
if (FILE && !fs.existsSync(FILE) && fs.existsSync(path.join(FOLDER, FILE))) {
  FILE = path.join(FOLDER, FILE); // cukup nama filenya, tanpa path
}
if (!FILE) {
  const all = [...xlsxIn(FOLDER), ...xlsxIn(".")]
    .map((f) => ({ f, m: fs.statSync(f).mtimeMs }))
    .sort((a, b) => b.m - a.m)
    .map((x) => x.f);
  if (!all.length) {
    console.error(`Tidak ada file .xlsx di ${FOLDER}\\ (atau folder ini).`);
    process.exit(1);
  }
  if (all.length === 1) {
    FILE = all[0];
  } else {
    console.log("File .xlsx ditemukan:");
    all.forEach((f, i) => console.log(`  ${i + 1}. ${f}`));
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const ans = await rl.question("Pilih nomor file: ");
    rl.close();
    FILE = all[Number(ans) - 1];
  }
}
if (!FILE || !fs.existsSync(FILE)) {
  console.error("File template tidak ditemukan.");
  process.exit(1);
}
console.log(`File: ${FILE}`);

// ---------- baca sheet Template Isian ----------
const wb = XLSX.readFile(FILE);
const ws = wb.Sheets["Template Isian"];
if (!ws) {
  console.error('Sheet "Template Isian" tidak ada di file ini.');
  process.exit(1);
}
const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });

const entries = [];
let kegiatan = null;
for (const r of rows) {
  const c0 = String(r[0] ?? "").trim();
  const m = c0.match(/^KEGIATAN No\.\s*(\d+)/i);
  if (m) {
    kegiatan = Number(m[1]) - 1;
    continue;
  }
  if (kegiatan === null || !/^\d+$/.test(c0)) continue; // hanya baris data (kolom 0 = nomor baris)
  const tgl = String(r[1] ?? "").trim();
  const qty = String(r[2] ?? "").trim();
  const urls = r.slice(3).map((v) => String(v ?? "").trim());
  if (!tgl && !qty && urls.every((u) => !u)) continue;
  if (!tgl || !qty) {
    console.warn(`Baris ${c0}: dilewati (tanggal/kuantitas kosong).`);
    continue;
  }
  entries.push({ kegiatan, baris: c0, tgl, qty, urls });
}

if (!entries.length) {
  console.log("Tidak ada baris terisi. Isi dulu sheet Template Isian.");
  process.exit(0);
}
console.log(`${entries.length} baris realisasi siap diinput:`);
for (const e of entries) {
  console.log(
    `- kegiatan ${e.kegiatan + 1} | baris ${e.baris} | tgl ${e.tgl} | qty ${e.qty} | BK: ${e.urls.filter(Boolean).length} url`
  );
}

if (!submit && !fillOnly) {
  console.log("\nDRY RUN. Tambahkan --submit untuk benar-benar mengisi ke SIANITA.");
  process.exit(0);
}

// ---------- konversi tanggal ke format SIANITA (dd/mm/yyyy) ----------
function toDmy(s) {
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  return null;
}
for (const e of entries) {
  e.dmy = toDmy(e.tgl);
  if (!e.dmy) {
    console.error(`Tanggal tidak dikenali: "${e.tgl}" (baris ${e.baris}). Pakai YYYY-MM-DD atau dd/mm/yyyy.`);
    process.exit(1);
  }
}

// ---------- buka SIANITA ----------
const PROFILE = profileDir(akun);
const ctx = await chromium.launchPersistentContext(PROFILE, { headless: false });
const page = ctx.pages()[0] ?? (await ctx.newPage());

await page.goto("https://sianita.unud.ac.id/skp2/realisasi", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);

// tunggu login manual bila sesi tidak valid
{
  const MAX_MINUTES = 15;
  const started = Date.now();
  let warned = false;
  while (Date.now() - started < MAX_MINUTES * 60_000) {
    const hasPassword = await page
      .locator('input[type="password"]:visible')
      .count()
      .then((n) => n > 0)
      .catch(() => false);
    const isLogin = hasPassword || /ServiceLoginAuth|\/login|signin/i.test(page.url());
    if (!isLogin) break;
    if (!warned) {
      console.log("Belum login. Silakan login di jendela browser...");
      warned = true;
    }
    await page.waitForTimeout(3000);
  }
  await page.waitForTimeout(2000);
}

// navigasi lewat menu bila redirect ke /home
if (!page.url().includes("/skp2/realisasi")) {
  await page.goto("https://sianita.unud.ac.id/home", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await page.locator('a[href="https://sianita.unud.ac.id/skp2/realisasi"]').first().click({ force: true }).catch(() => {});
  await page.waitForTimeout(2500);
  if (!page.url().includes("/skp2/realisasi")) {
    await page.goto("https://sianita.unud.ac.id/skp2/realisasi", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(2500);
  }
}
console.log("Halaman:", page.url());

page.on("dialog", (d) => d.accept().catch(() => {}));

const links = page.locator('a:has-text("Tambah Realisasi")');
const nLinks = await links.count();
console.log("Jumlah kegiatan di halaman:", nLinks);
if (Math.max(...entries.map((e) => e.kegiatan)) >= nLinks) {
  console.error("Jumlah kegiatan di halaman lebih sedikit dari yang ada di template. Dibatalkan.");
  await ctx.close();
  process.exit(1);
}

// ---------- input satu per satu ----------
let ok = 0;
for (const [i, e] of entries.entries()) {
  console.log(`\n[${i + 1}/${entries.length}] kegiatan ${e.kegiatan + 1}, tgl ${e.dmy}, qty ${e.qty}`);
  try {
    const modal = page.locator("#myModal");
    let opened = false;
    for (let a = 0; a < 3 && !opened; a++) {
      await links.nth(e.kegiatan).click({ force: true });
      opened = await modal
        .waitFor({ state: "visible", timeout: 5000 })
        .then(() => true)
        .catch(() => false);
    }
    if (!opened) throw new Error("modal Tambah Realisasi tidak terbuka");

    // isi tanggal (input readonly + datepicker)
    await page.evaluate((val) => {
      const el = document.querySelector("#tgl_realisasi");
      el.value = val;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, e.dmy);
    await page.fill("#qty_realisasi", e.qty);

    const urlInputs = modal.locator('input[name^="url["]');
    const nUrl = await urlInputs.count();
    for (let j = 0; j < e.urls.length && j < nUrl; j++) {
      if (e.urls[j]) await urlInputs.nth(j).fill(e.urls[j]);
    }

    // verifikasi nilai terisi
    const filledTgl = await page.inputValue("#tgl_realisasi");
    const filledQty = await page.inputValue("#qty_realisasi");
    if (filledTgl !== e.dmy) throw new Error(`tanggal tidak terisi (dapat: "${filledTgl}")`);
    if (filledQty !== e.qty) throw new Error(`kuantitas tidak terisi (dapat: "${filledQty}")`);

    // ---- urutan wajib SIANITA: Check Realisasi -> semua indikator hijau -> Simpan ----
    console.log("  Check Realisasi...");
    await page.click("#btn-check-realisasi");

    const checkStarted = Date.now();
    let allValid = false;
    while (Date.now() - checkStarted < 90000) {
      await page.waitForTimeout(1500);
      const st = await page.evaluate(() => ({
        statuses: Array.from(document.querySelectorAll("#formRealisasi input.status")).map((i) => i.value),
        indicators: Array.from(document.querySelectorAll(".indikator-bukti_kinerja"))
          .map((d) => (d.innerText || "").trim())
          .filter(Boolean),
      }));
      const bad = st.indicators.filter((t) => /tidak valid|sudah digunakan|gagal/i.test(t));
      if (bad.length) throw new Error(`URL bukti kinerja ditolak: ${bad.join(" | ")}`);
      if (st.statuses.length && st.statuses.every((v) => v === "1")) {
        allValid = true;
        break;
      }
    }
    if (!allValid) throw new Error("Check Realisasi tidak selesai / tidak semua indikator hijau.");
    console.log("  URL valid (semua indikator hijau).");

    if (fillOnly) {
      console.log(`  terisi (uji): tgl ${filledTgl}, qty ${filledQty}, ${e.urls.filter(Boolean).length} url BK. Modal ditutup tanpa simpan.`);
      await modal.locator("button.close").click();
      await modal.waitFor({ state: "hidden", timeout: 10000 });
      await page.waitForTimeout(1000);
      ok++;
      continue;
    }

    await page.click("#btn-simpan-realisasi");

    // tunggu modal tertutup atau toast error
    const started = Date.now();
    let closed = false;
    while (Date.now() - started < 45000) {
      await page.waitForTimeout(1000);
      const visible = await modal.isVisible().catch(() => false);
      const toast = (await page.locator("#toast-container .toast-message").allInnerTexts().catch(() => [])).join(" | ");
      if (/error|gagal|429|tidak/i.test(toast)) {
        throw new Error(`SIANITA menolak: ${toast}`);
      }
      if (!visible) {
        closed = true;
        break;
      }
    }
    if (!closed) throw new Error("Modal tidak tertutup setelah simpan (cek browser).");

    ok++;
    console.log("  OK tersimpan.");
    await page.waitForTimeout(1500);
  } catch (err) {
    console.error(`  GAGAL: ${err.message}`);
    console.error("  Dihentikan. Data sebelum baris ini sudah tersimpan, sisanya belum.");
    await ctx.close();
    process.exit(1);
  }
}

console.log(`\nSelesai: ${ok}/${entries.length} realisasi berhasil diinput.`);
await ctx.close();
