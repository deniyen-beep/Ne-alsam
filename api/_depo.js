// Bildirim kayıtlarının deposu. İki seçenek, hangisi bağlıysa o kullanılır:
//   1) Vercel Blob (ücretsiz)        → BLOB_READ_WRITE_TOKEN (Vercel → Storage → Blob → projeye bağla)
//   2) Upstash Redis                 → KV_REST_API_URL + KV_REST_API_TOKEN
// Kayıtlar AES-GCM ile şifrelenir (anahtar sunucudaki gizli bilgiden türetilir): depo açık olsa bile okunamaz.
import crypto from "node:crypto";

const blobVar = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const kvUrl = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
const kvToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const kvVar = () => !!(kvUrl() && kvToken());
export const depoVar = () => blobVar() || kvVar();

// ---- şifreleme ----
const anahtar = () => crypto.createHash("sha256").update("ne-alsam:" + (process.env.BLOB_READ_WRITE_TOKEN || kvToken())).digest();
function sifrele(obj) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", anahtar(), iv);
  const veri = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), veri]).toString("base64");
}
function coz(metin) {
  const b = Buffer.from(String(metin), "base64"), d = crypto.createDecipheriv("aes-256-gcm", anahtar(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"));
}

// ---- Upstash ----
async function kv(...args) {
  const r = await fetch(kvUrl(), { method: "POST", headers: { Authorization: `Bearer ${kvToken()}`, "Content-Type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(8000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error("Depo hatası: " + (j.error || r.status));
  return j.result;
}

// ---- Vercel Blob ----
let blobModul = null;
const blob = async () => (blobModul ||= await import("@vercel/blob"));
let blobErisim = null;   // depo gizli mi açık mı: ilk yazmada öğrenilir
async function blobYaz(yol, metin) {
  const { put } = await blob();
  const sec = async access => put(yol, metin, { access, addRandomSuffix: false, allowOverwrite: true, contentType: "text/plain", cacheControlMaxAge: 60 });
  if (blobErisim) return sec(blobErisim);
  try { await sec("private"); blobErisim = "private"; }
  catch (e) { await sec("public"); blobErisim = "public"; }
}
async function blobOku(yolVeyaUrl) {
  const { get } = await blob();
  for (const access of blobErisim ? [blobErisim] : ["private", "public"]) {
    try {
      const r = await get(yolVeyaUrl, { access, useCache: false });
      if (r?.statusCode === 200) { blobErisim = access; return await new Response(r.stream).text(); }
      if (r === null) return null;
    } catch (e) { if (e?.name === "BlobNotFoundError") return null; }
  }
  return null;
}

// ---- dışarıya açık işlemler ----
export async function aboneKaydet(cihaz, kayit) {
  const metin = sifrele(kayit);
  if (blobVar()) return blobYaz(`na/abone/${cihaz}.txt`, metin);
  return kv("SET", `na:abone:${cihaz}`, metin, "EX", 400 * 86400);
}
export async function aboneSil(cihaz) {
  if (blobVar()) { const { list, del } = await blob(); const { blobs } = await list({ prefix: `na/abone/${cihaz}.txt` }); if (blobs.length) await del(blobs.map(b => b.url)); return; }
  return kv("DEL", `na:abone:${cihaz}`);
}
export async function aboneler() {
  const l = [];
  if (blobVar()) {
    const { list } = await blob(); let cursor;
    do {
      const r = await list({ prefix: "na/abone/", limit: 1000, cursor });
      for (const b of r.blobs) { const cihaz = b.pathname.replace(/^na\/abone\//, "").replace(/\.txt$/, ""); try { const m = await blobOku(b.pathname); if (m) l.push({ cihaz, kayit: coz(m) }); } catch {} }
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    return l;
  }
  let imlec = "0";
  do {
    const [sonraki, anahtarlar] = await kv("SCAN", imlec, "MATCH", "na:abone:*", "COUNT", 200); imlec = String(sonraki);
    for (const a of anahtarlar || []) { try { l.push({ cihaz: a.replace("na:abone:", ""), kayit: coz(await kv("GET", a)) }); } catch {} }
  } while (imlec !== "0");
  return l;
}

// Bildirim anahtarları (VAPID): ortamda varsa onlar, yoksa ilk seferde üretilip depoda (şifreli) saklanır
let vapidOnbellek = null;
export async function vapidAnahtarlari(webpush) {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  if (vapidOnbellek) return vapidOnbellek;
  const oku = async () => { const m = blobVar() ? await blobOku("na/vapid.txt") : await kv("GET", "na:vapid"); return m ? coz(m) : null; };
  let v = await oku();
  if (!v) {
    const yeni = webpush.generateVAPIDKeys();
    if (blobVar()) { await blobYaz("na/vapid.txt", sifrele(yeni)); v = yeni; }
    else { await kv("SET", "na:vapid", sifrele(yeni), "NX"); v = await oku(); }
  }
  return (vapidOnbellek = v);
}

// Günde bir kez çalışma kilidi: aynı gün ikinci çağrı false döner (bildirim tekrar gitmesin)
export async function bugunIlkMi(gun) {
  if (blobVar()) {
    const onceki = await blobOku("na/son-gonderim.txt");
    if (onceki === gun) return false;
    await blobYaz("na/son-gonderim.txt", gun); return true;
  }
  return (await kv("SET", "na:son-gonderim:" + gun, "1", "NX", "EX", 3 * 86400)) === "OK";
}
