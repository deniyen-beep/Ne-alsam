// Doğum günü bildirim aboneliği.
//   GET  /api/bildirim                         → { publicKey }  ya da { yok: true } (depo kurulmamış)
//   POST /api/bildirim { islem: "kaydet", cihaz, abonelik, kisiler: [{ ad, gun: "AA-GG" }] }
//   POST /api/bildirim { islem: "sil", cihaz }
// Sunucuda sadece ad ve doğum günü/ayı tutulur (yıl tutulmaz).
import webpush from "web-push";
import { depoVar, komut, vapidAnahtarlari } from "./_depo.js";

const gonder = (res, kod, o) => { res.statusCode = kod; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify(o)); };

export default async function handler(req, res) {
  if (!depoVar()) return gonder(res, 200, { yok: true });
  try {
    if (req.method === "GET") return gonder(res, 200, { publicKey: (await vapidAnahtarlari(webpush)).publicKey });
    if (req.method !== "POST") return gonder(res, 405, { hata: "Desteklenmiyor" });
    const b = req.body || {};
    const cihaz = String(b.cihaz || "").replace(/[^a-z0-9]/gi, "").slice(0, 40);
    if (cihaz.length < 8) return gonder(res, 400, { hata: "Cihaz bilgisi eksik" });
    const anahtar = `na:abone:${cihaz}`;
    if (b.islem === "sil") { await komut("DEL", anahtar); return gonder(res, 200, { tamam: true }); }
    const a = b.abonelik;
    if (!a || typeof a.endpoint !== "string" || !/^https:\/\//.test(a.endpoint) || !a.keys?.p256dh || !a.keys?.auth) return gonder(res, 400, { hata: "Abonelik geçersiz" });
    const kisiler = (Array.isArray(b.kisiler) ? b.kisiler : []).slice(0, 100)
      .map(k => ({ ad: String(k?.ad || "").replace(/\s+/g, " ").trim().slice(0, 30), gun: String(k?.gun || "") }))
      .filter(k => k.ad && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(k.gun));
    const kayit = { abonelik: { endpoint: a.endpoint.slice(0, 1000), keys: { p256dh: String(a.keys.p256dh).slice(0, 200), auth: String(a.keys.auth).slice(0, 100) } }, kisiler, guncel: Date.now() };
    // 400 gün dokunulmayan kayıt kendiliğinden silinir
    await komut("SET", anahtar, JSON.stringify(kayit), "EX", 400 * 86400);
    return gonder(res, 200, { tamam: true, kisi: kisiler.length });
  } catch (e) {
    console.error("bildirim:", e?.message);
    return gonder(res, 500, { hata: "Bildirim ayarı kaydedilemedi" });
  }
}
