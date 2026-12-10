// server.mjs - web UI lokal untuk alur otomasi realisasi SKP
// pakai: node server.mjs  ->  http://127.0.0.1:3077
import http from "node:http";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import XLSX from "xlsx";

XLSX.set_fs(fs); // diperlukan di build ESM SheetJS untuk readFile/writeFile

const HOST = "127.0.0.1";
const PORT = 3077;
const ROOT = process.cwd();
const FOLDER = path.join(ROOT, "input_bukti_kinerja_otomatis");
fs.mkdirSync(FOLDER, { recursive: true });

// ---------- state proses (satu job sekaligus) ----------
const job = { running: false, done: false, ok: false, logs: [], outputFile: null, error: null };

const newestTemplate = () =>
  fs
    .readdirSync(ROOT)
    .filter((f) => /^template_realisasi_skp.*\.xlsx$/i.test(f) && !/copy/i.test(f))
    .map((f) => ({ f, m: fs.statSync(path.join(ROOT, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m)[0]?.f || null;

function startJob(script, args = []) {
  if (job.running) return { error: "Proses lain sedang berjalan. Tunggu selesai." };
  Object.assign(job, {
    running: true,
    done: false,
    ok: false,
    error: null,
    outputFile: null,
    logs: [`> node ${script}${args.length ? " " + args.join(" ") : ""}\n`],
  });
  const child = spawn(process.execPath, [script, ...args], { cwd: ROOT });
  const push = (s) => {
    job.logs.push(String(s));
    if (job.logs.length > 800) job.logs.shift();
  };
  child.stdout.on("data", (d) => push(d));
  child.stderr.on("data", (d) => push(d));
  child.on("error", (e) => {
    job.running = false;
    job.done = true;
    job.error = e.message;
  });
  child.on("close", (code) => {
    job.running = false;
    job.done = true;
    job.ok = code === 0;
    if (code !== 0) job.error = job.error || `exit code ${code}`;
    if (code === 0 && script === "run_all.mjs") job.outputFile = newestTemplate();
  });
  return {};
}

// ---------- baca template Excel ----------
function parseTemplate(file) {
  const wb = XLSX.readFile(file);
  const ws = wb.Sheets["Template Isian"];
  if (!ws) return { entries: [], error: 'Sheet "Template Isian" tidak ada di file ini.' };
  const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
  const entries = [];
  let kegiatan = null;
  for (const r of rows) {
    const c0 = String(r[0] ?? "").trim();
    const m = c0.match(/^KEGIATAN No\.\s*(\d+)\s*-\s*(.*)$/i);
    if (m) {
      kegiatan = { no: Number(m[1]), uraian: m[2] };
      continue;
    }
    if (!kegiatan || !/^\d+$/.test(c0)) continue; // hanya baris data
    const tgl = String(r[1] ?? "").trim();
    const qty = String(r[2] ?? "").trim();
    const urls = r.slice(3).map((v) => String(v ?? "").trim()).filter(Boolean);
    if (!tgl && !qty && !urls.length) continue;
    entries.push({ baris: c0, kegiatan: kegiatan.no, uraian: kegiatan.uraian, tgl, qty, urls });
  }
  return { entries };
}

// ---------- helper HTTP ----------
const json = (res, code, obj) => {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

const readJson = async (req) => {
  const raw = (await readBody(req)).toString();
  return raw ? JSON.parse(raw) : {};
};

const safeName = (name) => name && path.basename(name) === name;

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const p = url.pathname;
  try {
    if (p === "/" || p === "/index.html") {
      const html = fs.readFileSync(path.join(ROOT, "public", "index.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(html);
    }

    if (p === "/api/job") return json(res, 200, job);

    if (p === "/api/ambil-data" && req.method === "POST") {
      return json(res, 200, startJob("run_all.mjs"));
    }

    if (p === "/api/input-otomatis" && req.method === "POST") {
      const body = await readJson(req);
      if (!safeName(body.file)) return json(res, 400, { error: "File belum dipilih / tidak valid." });
      const args = [body.file];
      args.push(body.submit ? "--submit" : "--isi-saja");
      return json(res, 200, startJob("input_realisasi.mjs", args));
    }

    if (p === "/api/hapus-cookie" && req.method === "POST") {
      const body = await readJson(req);
      const akun = String(body.akun || "default");
      if (!/^[a-zA-Z0-9_-]+$/.test(akun)) return json(res, 400, { error: "Nama akun tidak valid." });
      return json(res, 200, startJob("clear_cookies.mjs", akun === "default" ? [] : [akun]));
    }

    if (p === "/api/files") {
      const files = fs
        .readdirSync(FOLDER)
        .filter((f) => /\.xlsx$/i.test(f) && !f.startsWith("~$"))
        .map((f) => ({ name: f, mtime: fs.statSync(path.join(FOLDER, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime);
      return json(res, 200, { files });
    }

    if (p === "/api/file") {
      const name = url.searchParams.get("name") || "";
      if (!safeName(name)) return json(res, 400, { error: "Nama file tidak valid." });
      const loc = [path.join(ROOT, name), path.join(FOLDER, name)].find(
        (f) => fs.existsSync(f) && fs.statSync(f).isFile()
      );
      if (!loc) return json(res, 404, { error: "File tidak ditemukan." });
      res.writeHead(200, {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${name}"`,
      });
      return fs.createReadStream(loc).pipe(res);
    }

    if (p === "/api/upload" && req.method === "POST") {
      const body = await readJson(req);
      const name = path.basename(String(body.name || ""));
      if (!name || !/\.xlsx$/i.test(name)) return json(res, 400, { error: "Hanya file .xlsx yang didukung." });
      if (!body.data) return json(res, 400, { error: "Isi file kosong." });
      const buf = Buffer.from(body.data, "base64");
      const dest = path.join(FOLDER, name);
      fs.writeFileSync(dest, buf);
      const parsed = parseTemplate(dest);
      return json(res, 200, { file: name, size: buf.length, ...parsed });
    }

    if (p === "/api/parse") {
      const name = url.searchParams.get("name") || "";
      if (!safeName(name)) return json(res, 400, { error: "Nama file tidak valid." });
      const loc = path.join(FOLDER, name);
      if (!fs.existsSync(loc)) return json(res, 404, { error: "File tidak ditemukan." });
      return json(res, 200, { file: name, ...parseTemplate(loc) });
    }

    return json(res, 404, { error: "Tidak ditemukan." });
  } catch (e) {
    return json(res, 500, { error: e.message });
  }
});

server.listen(PORT, HOST, () => console.log(`Web: http://${HOST}:${PORT}`));
