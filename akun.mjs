// akun.mjs - helper penamaan profil & file per akun
import path from "node:path";

// Akun "default" memakai folder lama agar sesi yang sudah ada tetap jalan.
export function profileDir(akun = "default") {
  return path.resolve(akun === "default" ? "profile" : `profile-${akun}`);
}

// default: base.ext | akun lain: base-<akun>.ext
export function fileFor(akun, base, ext) {
  return akun === "default" ? `${base}.${ext}` : `${base}-${akun}.${ext}`;
}

export function akunFromArgs() {
  return process.argv[2] || "default";
}
