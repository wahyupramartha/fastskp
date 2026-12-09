// login.mjs - Buka iMISSU, tunggu user login manual, sesi disimpan per akun
// pakai: node login.mjs [nama-akun]
import { chromium } from "playwright";
import fs from "node:fs";
import { akunFromArgs, profileDir } from "./akun.mjs";

const akun = akunFromArgs();
const URL = "https://imissu.unud.ac.id";
const PROFILE = profileDir(akun);
const MAX_MINUTES = 30;

fs.mkdirSync(PROFILE, { recursive: true });
console.log(`Akun: ${akun} | Profil: ${PROFILE}`);

const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: false,
  viewport: { width: 1366, height: 850 },
  args: ["--start-maximized"],
});
const page = ctx.pages()[0] ?? (await ctx.newPage());

await page.goto(URL, { waitUntil: "domcontentloaded" }).catch((e) => {
  console.log("Goto warning:", e.message);
});

console.log("Halaman terbuka. Silakan login di jendela browser yang muncul.");
console.log("Script otomatis mendeteksi setelah login berhasil...");

const started = Date.now();
let noPasswordStreak = 0;
let lastUrl = "";
let loggedIn = false;

while (Date.now() - started < MAX_MINUTES * 60_000) {
  await new Promise((r) => setTimeout(r, 3000));
  const pages = ctx.pages();
  const p = pages[pages.length - 1] ?? page;
  let hasPassword = false;
  let url = "";
  try {
    url = p.url();
    hasPassword = await p
      .locator('input[type="password"]:visible')
      .count()
      .then((n) => n > 0);
  } catch {
    continue;
  }
  if (url !== lastUrl) {
    console.log("URL:", url);
    lastUrl = url;
  }
  // Setelah login, URL bisa masih mengandung "auth"/"authentication",
  // jadi patokan utama: field password sudah tidak ada selama beberapa cek.
  if (!hasPassword) {
    noPasswordStreak++;
  } else {
    noPasswordStreak = 0;
  }
  if (noPasswordStreak >= 3) {
    loggedIn = true;
    break;
  }
}

if (loggedIn) {
  console.log("LOGIN TERDETEKSI. Menyimpan sesi...");
  await new Promise((r) => setTimeout(r, 2000));
} else {
  console.log("Waktu habis tanpa deteksi login. Sesi tetap disimpan apa adanya.");
}

await ctx.close();
console.log("Selesai. Profil tersimpan di:", PROFILE);
