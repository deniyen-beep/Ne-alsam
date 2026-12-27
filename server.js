// Yerel test sunucusu: `GEMINI_API_KEY=... npm run dev` → http://localhost:3000
// (Canlıda Vercel kullanılır; bu dosya sadece bilgisayarında denemek için.)
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import hediye from "./api/hediye.js";
import kart from "./api/kart.js";
import ilgi from "./api/ilgi.js";
import takvim from "./api/takvim.js";
import gorsel from "./api/gorsel.js";
import bildirim from "./api/bildirim.js";
import bildirimGonder from "./api/bildirim-gonder.js";

const PORT = process.env.PORT || 3000;
const TYPES = { ".jpg": "image/jpeg", ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".png": "image/png" };

http.createServer(async (req, res) => {
  const api = req.url.startsWith("/api/hediye") ? hediye : req.url.startsWith("/api/kart") ? kart : req.url.startsWith("/api/ilgi") ? ilgi : req.url.startsWith("/api/takvim") ? takvim : req.url.startsWith("/api/gorsel") ? gorsel : req.url.startsWith("/api/bildirim-gonder") ? bildirimGonder : req.url.startsWith("/api/bildirim") ? bildirim : null;
  if (api) {
    req.query = Object.fromEntries(new URL(req.url, "http://x").searchParams);
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
    res.status = code => { res.statusCode = code; return res; };
    res.json = obj => { res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(obj)); };
    return api(req, res);
  }
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = join(process.cwd(), path === "/" ? "index.html" : path);
  try {
    const data = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404); res.end("Bulunamadı");
  }
}).listen(PORT, () => console.log(`Ne Alsam? → http://localhost:${PORT}`));
