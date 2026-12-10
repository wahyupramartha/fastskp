// modal_dump.mjs - buka form "Tambah Realisasi" tiap uraian, dump strukturnya
// pakai: node modal_dump.mjs [nama-akun]  -> modals[-akun].json
import { chromium } from "playwright";
import fs from "node:fs";
import { akunFromArgs, profileDir, fileFor } from "./akun.mjs";

const akun = akunFromArgs();
const PROFILE = profileDir(akun);
const OUT = fileFor(akun, "modals", "json");
console.log(`Akun: ${akun} | Profil: ${PROFILE} | Output: ${OUT}`);

const ctx = await chromium.launchPersistentContext(PROFILE, { headless: false });
const page = ctx.pages()[0] ?? (await ctx.newPage());

const REALISASI = "https://sianita.unud.ac.id/skp2/realisasi";
const onRealisasi = () => page.url().includes("/skp2/realisasi");
const isLoginPage = () => /ServiceLoginAuth|\/login|signin/i.test(page.url());

// Navigasi ke halaman realisasi dengan retry + fallback lewat menu.
// Penyebab umum gagal: handshake SSO melempar ke /home atau page error.
async function gotoRealisasi(maxAttempts = 5) {
  for (let a = 1; a <= maxAttempts; a++) {
    if (onRealisasi()) return true;
    try {
      await page.goto(REALISASI, { waitUntil: "domcontentloaded", timeout: 30000 });
    } catch {}
    await page.waitForTimeout(2000);
    if (onRealisasi()) return true;

    // Sesi habis: halaman login SSO -> jangan retry, langsung minta login manual.
    if (isLoginPage()) return false;

    // Fallback: buka /home lalu klik menu "SKP Realisasi".
    try {
      await page.goto("https://sianita.unud.ac.id/home", { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForTimeout(1500);
      const menu = page.locator(`a[href="${REALISASI}"]`).first();
      if (await menu.count()) {
        await menu.click({ force: true });
        await page.waitForTimeout(2500);
      }
    } catch {}
    if (onRealisasi()) return true;
    if (isLoginPage()) return false;
    console.log(`Navigasi realisasi belum berhasil (percobaan ${a}/${maxAttempts}): ${page.url()}`);
    await page.waitForTimeout(2000);
  }
  return onRealisasi();
}

await gotoRealisasi();

// Jika sesi tidak valid, halaman login SSO muncul -> tunggu user login manual.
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
      console.log("Belum login. Silakan login di jendela browser yang muncul...");
      warned = true;
    }
    await page.waitForTimeout(3000);
  }
  await page.waitForTimeout(2000);
  console.log("URL setelah login:", page.url());

  // Setelah login SSO kadang masih di /home -> retry sampai halaman realisasi terbuka.
  const ok = await gotoRealisasi();
  console.log("URL realisasi:", page.url());
  if (!ok) {
    console.error("Gagal membuka halaman SKP Realisasi. Cek koneksi / coba lagi.");
    await ctx.close();
    process.exit(1);
  }
}

const links = page.locator('a:has-text("Tambah Realisasi")');
const n = await links.count();
console.log("Jumlah uraian (link Tambah Realisasi):", n);
if (n === 0) {
  console.error("Tidak ada kegiatan ditemukan. modals.json tidak diubah. Coba jalankan ulang.");
  await ctx.close();
  process.exit(1);
}

const result = [];

for (let i = 0; i < n; i++) {
  const link = links.nth(i);
  await link.scrollIntoViewIfNeeded();
  await link.click({ force: true });
  await page.waitForTimeout(700);

  const modal = page.locator(".modal.show, .modal.in, [role=dialog]").filter({ visible: true }).last();
  if (!(await modal.count())) {
    result.push({ index: i, error: "modal tidak muncul" });
    continue;
  }

  const info = await modal.evaluate((m) => {
    const title = (m.querySelector(".modal-title")?.innerText || "").trim().replace(/\s+/g, " ");
    const labels = Array.from(m.querySelectorAll("label")).map((l) => (l.innerText || "").trim().replace(/\s+/g, " ")).filter(Boolean);
    const inputs = Array.from(m.querySelectorAll("input, select, textarea")).map((e) => ({
      tag: e.tagName.toLowerCase(), type: e.getAttribute("type"), name: e.name, id: e.id,
      placeholder: e.getAttribute("placeholder"), label: e.closest("div")?.querySelector("label")?.innerText?.trim() || "",
    })).filter((e) => e.type !== "hidden");
    const tables = Array.from(m.querySelectorAll("table")).map((t) =>
      Array.from(t.querySelectorAll("tbody tr")).map((tr) =>
        Array.from(tr.querySelectorAll("td")).map((td) => (td.innerText || "").trim().replace(/\s+/g, " ").slice(0, 100))
      )
    );
    const buttons = Array.from(m.querySelectorAll("button, a.btn")).map((b) => ({ text: (b.innerText || "").trim().slice(0, 40), cls: b.className.slice(0, 60) }));
    const headerText = (m.querySelector(".modal-header")?.innerText || "").trim().replace(/\s+/g, " ");
    return { headerText, title, labels, inputs, tables, buttons };
  });

  result.push({ index: i, ...info });

  // tutup modal
  const close = modal.locator('button:has-text("Batal"), button:has-text("Tutup"), button.close, .modal-header button').first();
  if (await close.count()) await close.click({ force: true }).catch(() => {});
  else await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
}

fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
console.log(`Tersimpan ke ${OUT}`);
console.log(JSON.stringify(result.map((r) => ({
  index: r.index, header: r.headerText, title: r.title,
  inputs: r.inputs?.length, bkRows: r.tables?.[0]?.length,
  bk: r.tables?.[0]?.map((row) => row.slice(0, 2).join(" | ")),
})), null, 2));

await ctx.close();
