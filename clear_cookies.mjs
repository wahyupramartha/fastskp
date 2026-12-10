// clear_cookies.mjs - hapus cookie sesi akun dari profil browser
// pakai: node clear_cookies.mjs [nama-akun]
import { chromium } from "playwright";
import { akunFromArgs, profileDir } from "./akun.mjs";

const akun = akunFromArgs();
const PROFILE = profileDir(akun);
console.log(`Akun: ${akun} | Profil: ${PROFILE}`);

let ctx;
try {
  ctx = await chromium.launchPersistentContext(PROFILE, { headless: true });
  const before = await ctx.cookies();
  await ctx.clearCookies();
  const after = await ctx.cookies();
  console.log(`Cookie dihapus: ${before.length} -> ${after.length}`);
  console.log("Sesi akun dihapus. Login ulang saat menjalankan Ambil Data / Input Otomatis.");
} catch (e) {
  console.error(`Gagal menghapus cookie: ${e.message}`);
  console.error("Tutup dulu jendela browser akun ini, lalu coba lagi.");
  process.exitCode = 1;
} finally {
  if (ctx) await ctx.close().catch(() => {});
}
