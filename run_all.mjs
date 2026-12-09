// run_all.mjs - jalankan seluruh alur sekaligus:
// modal_dump.mjs (termasuk login jika sesi invalid) -> build_template.mjs
// pakai: node run_all.mjs [nama-akun]
import { spawnSync } from "node:child_process";

const akun = process.argv[2] || "default";
const steps = ["modal_dump.mjs", "build_template.mjs"];

for (const step of steps) {
  console.log(`\n=== ${step} (akun: ${akun}) ===`);
  const r = spawnSync(process.execPath, [step, akun], { stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`\n${step} gagal (exit ${r.status}). Alur dihentikan.`);
    process.exit(r.status ?? 1);
  }
}

console.log("\nSelesai: seluruh alur berhasil.");
