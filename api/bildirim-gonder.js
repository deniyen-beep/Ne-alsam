// Her sabah Vercel Cron ile çalışır (vercel.json → crons). Doğum gününe 7 gün, 1 gün kala ve
// günün kendisinde abone telefonlara bildirim gönderir. CRON_SECRET varsa sadece Vercel çağırabilir.
import webpush from "web-push";
import { depoVar, aboneler, aboneSil, vapidAnahtarlari, bugunIlkMi } from "./_depo.js";

const SITE = "https://ne-alsam-sigma.vercel.app";
const gonder = (res, kod, o) => { res.statusCode = kod; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(o)); };

// Türkiye saatine göre bugünden itibaren kaç gün kaldı (yılı geçmişse gelecek yıl)
export function kalanGun(aaGg, simdi = new Date()) {
  const tr = new Date(simdi.getTime() + 3 * 3600e3);
  const bugun = Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate());
  const [a, g] = aaGg.split("-").map(Number);
  let t = Date.UTC(tr.getUTCFullYear(), a - 1, g);
  if (t < bugun) t = Date.UTC(tr.getUTCFullYear() + 1, a - 1, g);
  return Math.round((t - bugun) / 864e5);
}
export function mesajlar(kisiler, simdi) {
  const l = [];
  for (const k of kisiler || []) {
    const n = kalanGun(k.gun, simdi);
    if (n === 7) l.push({ baslik: `${k.ad}: doğum gününe 1 hafta kaldı`, govde: "Hediyeyi şimdiden düşünelim mi? Ne Alsam'da ona özel fikirler hazır.", n });
    else if (n === 1) l.push({ baslik: `Yarın ${k.ad} doğum günü`, govde: "Son dakika fikirleri için Ne Alsam'ı aç.", n });
    else if (n === 0) l.push({ baslik: `Bugün ${k.ad} doğum günü`, govde: "Kutlamayı unutma! Kart notunu Ne Alsam'da yazabilirsin.", n });
  }
  return l;
}

export default async function handler(req, res) {
  if (process.env.CRON_SECRET && req.headers?.authorization !== `Bearer ${process.env.CRON_SECRET}`) return gonder(res, 401, { hata: "Yetkisiz" });
  if (!depoVar()) return gonder(res, 200, { yok: true });
  // Dışarıdan tekrar tekrar çağrılsa bile aynı gün bildirimler yalnızca bir kez gider (Türkiye tarihi)
  const trGun = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  if (!(await bugunIlkMi(trGun))) return gonder(res, 200, { atlandi: "bugün zaten gönderildi" });
  const vapid = await vapidAnahtarlari(webpush);
  webpush.setVapidDetails(`${SITE}`, vapid.publicKey, vapid.privateKey);
  let gonderilen = 0, silinen = 0;
  const liste = await aboneler();
  for (const { cihaz, kayit } of liste) {
    // 400 gündür güncellenmeyen kayıtları temizle
    if (Date.now() - (kayit?.guncel || 0) > 400 * 864e5) { await aboneSil(cihaz); silinen++; continue; }
    for (const m of mesajlar(kayit?.kisiler)) {
      try {
        await webpush.sendNotification(kayit.abonelik, JSON.stringify({ baslik: m.baslik, govde: m.govde, url: "/" }), { TTL: 12 * 3600 });
        gonderilen++;
      } catch (e) {
        // Telefon aboneliği bitirmişse kaydı sil
        if (e?.statusCode === 404 || e?.statusCode === 410) { await aboneSil(cihaz); silinen++; break; }
        console.error("bildirim gönderilemedi:", e?.statusCode, e?.body?.slice?.(0, 200));
      }
    }
  }
  const abone = liste.length;
  return gonder(res, 200, { abone, gonderilen, silinen });
}
