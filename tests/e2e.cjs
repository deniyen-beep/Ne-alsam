// Ne Alsam? uçtan uca testleri: uygulamayı telefon boyutunda açar, yapay zekâ cevaplarını taklit eder,
// ana akışları tek tek dener. Çalıştırma: node server.js & sonra node tests/e2e.cjs
const { chromium, devices } = require("playwright");
const ADRES = process.env.ADRES || "http://localhost:3000/";
const FIKIRLER = { aci: "Biraz şımartma", fikirler: [
  { ad: "Pioneer DDJ-FLX4 DJ kontrol cihazı", emoji: "🎛️", tur: "ürün", rozet: "Trend", fiyat: "9.000-11.000 ₺", neden: "Müziğe bayılan biri için.", arama: "pioneer ddj flx4", gorsel: "Pioneer DDJ-FLX4", dokunus: "Çalma listesi ekle." },
  { ad: "Montblanc Explorer Eau de Parfum", emoji: "🧴", tur: "ürün", rozet: "Lüks dokunuş", fiyat: "4.500-6.000 ₺", neden: "Şık bir koku.", arama: "montblanc explorer edp", gorsel: "Montblanc Explorer perfume", dokunus: "" },
  { ad: "İki kişilik konser bileti", emoji: "🎟️", tur: "deneyim", rozet: "Deneyim", fiyat: "2.000 ₺", neden: "Birlikte bir akşam.", arama: "konser bileti", gorsel: "concert crowd", dokunus: "" }
] };
let basarisiz = 0;
async function adim(ad, f) { try { await f(); console.log("✓", ad); } catch (e) { basarisiz++; console.log("✗", ad, "→", e.message.split("\n")[0]); } }
const esit = (a, b, m) => { if (a !== b) throw new Error(`${m}: beklenen ${b}, gelen ${a}`); };

(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ ...devices["iPhone 13"] });
  await c.addInitScript(() => { localStorage.setItem("na-tanitim", "true"); });
  const p = await c.newPage(); const hatalar = [];
  p.on("pageerror", e => hatalar.push(e.message));
  await p.route("**/api/hediye", r => r.fulfill({ contentType: "application/json", body: JSON.stringify(FIKIRLER) }));
  await p.route("**/api/kart", r => r.fulfill({ contentType: "application/json", body: JSON.stringify({ mesaj: "İyi ki varsın!" }) }));
  await p.route(/wikipedia\.org|wikimedia\.org|openverse\.org|_vercel/, r => r.fulfill({ status: 404, body: "" }));
  await p.goto(ADRES); await p.waitForTimeout(1600);

  await adim("Ana sayfa açılıyor", async () => { esit(await p.locator(".cta").count(), 1, "Hediye bul kartı"); esit(await p.locator(".coll").count() >= 8, true, "koleksiyonlar"); });
  await adim("Adım adım hediye bulma", async () => {
    await p.click(".cta"); await p.click('.opt:has-text("Baba")'); await p.waitForTimeout(300);
    await p.fill("#fYas", "50"); await p.click("[data-act=ileri]");
    await p.click('.opt:has-text("Doğum günü")'); await p.waitForTimeout(300);
    await p.click('.opt:has-text("Fark etmez")'); await p.waitForTimeout(300);
    await p.click('.pill:has-text("Kahve")'); await p.click("[data-act=ileri]"); await p.click("[data-act=ileri]");
    await p.click("[data-act=ara]"); await p.waitForSelector(".item");
    esit(await p.locator(".item").count(), 3, "fikir sayısı");
    esit(await p.locator(".rz").count(), 3, "rozet sayısı");
  });
  await adim("Uzman mağaza linkleri (DJ → Pioneer DJ, parfüm → Sephora)", async () => {
    await p.click(".item [data-act=detay] >> nth=0"); await p.waitForSelector(".sheet.on .shops");
    const dj = await p.$$eval(".sheet .shops a", a => a.map(x => x.textContent));
    esit(dj.some(x => x.includes("Pioneer DJ")), true, "Pioneer DJ"); esit(dj.some(x => x.includes("Thomann")), true, "Thomann");
    await p.click("[data-act=kapat]"); await p.click(".item [data-act=detay] >> nth=1"); await p.waitForSelector(".sheet.on .shops");
    const href = await p.getAttribute('.sheet .shops a:has-text("Sephora")', "href");
    esit(decodeURIComponent(href).includes("site:sephora.com.tr"), true, "Sephora sitede arama");
    await p.click("[data-act=kapat]");
  });
  await adim("Kaydetme ve Listelerim", async () => {
    await p.click(".item [data-act=fav] >> nth=0"); await p.click(".tabbar button[data-v=kayit]");
    esit(await p.locator("#v-kayit .item").count(), 1, "kaydedilen"); await p.click(".tabbar button[data-v=bul]");
  });
  await adim("Beğenmedim: fikir listeden çıkar, sebep hatırlanır", async () => {
    await p.click(".item [data-act=detay] >> nth=2"); await p.click("[data-act=begenmedim]"); await p.click('[data-act=begenmeSebep] >> nth=0');
    esit(await p.locator("#v-bul .item").count(), 2, "kalan fikir");
    esit((await p.evaluate(() => JSON.parse(localStorage.getItem("na-begenmedi"))))[0].sebep, "çok pahalı", "sebep");
  });
  await adim("Kart notu", async () => {
    await p.click(".item [data-act=detay] >> nth=0"); await p.click("[data-act=kart]");
    await p.waitForFunction(() => document.querySelector("#not")?.textContent.includes("İyi ki")); await p.click("[data-act=kapat]");
  });
  await adim("Kişi ekleme ve yaklaşan doğum günü kartı", async () => {
    const d = new Date(Date.now() + 3 * 864e5), g = `1990-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    await p.click(".tabbar button[data-v=kisi]"); await p.click("[data-act=kisiForm]");
    await p.fill("#kAd", "Elif"); await p.fill("#kDogum", g); await p.click("[data-act=kisiKaydet]");
    await p.click(".tabbar button[data-v=home]"); esit(await p.locator(".hatir").count(), 1, "hatırlatma kartı");
  });
  await adim("İstek listesi linki açılıyor", async () => {
    await p.evaluate(() => { localStorage.setItem("na-istek", JSON.stringify([{ id: "a", ad: "Kulaklık", fiyat: "1.500 ₺", link: "", not: "", emoji: "🎧" }])); });
    const url = await p.evaluate(() => location.origin + "/#liste=" + b64e({ a: "Deniz", i: [["Kulaklık", "1.500 ₺", "", "", "🎧"]] }));
    const p2 = await c.newPage(); await p2.goto(url); await p2.waitForSelector("#wlEkran"); esit(await p2.locator("#wlEkran .item").count(), 1, "liste öğesi"); await p2.close();
  });
  await adim("Koleksiyona dokununca soru sormadan doğrudan sonuç gelir", async () => {
    let not = "";
    await p.unroute("**/api/hediye");
    await p.route("**/api/hediye", r => { not = JSON.parse(r.request().postData()).notlar || ""; r.fulfill({ contentType: "application/json", body: JSON.stringify(FIKIRLER) }); });
    await p.click(".tabbar button[data-v=home]");
    await p.evaluate(() => { const b = [...document.querySelectorAll(".coll")].find(x => x.textContent.includes("Futbol")); b.click(); });
    await p.waitForSelector("#v-bul .item");
    esit(not.includes("krampon"), true, "futbol tarifi gönderildi");
    esit(await p.locator("#v-bul .step").count(), 0, "soru adımı yok");
  });
  await adim("Sayfa yana taşmıyor", async () => esit(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "genişlik"));
  await adim("Sayfada JavaScript hatası yok", async () => esit(hatalar.length, 0, "hatalar: " + hatalar.join(" | ")));
  await b.close();
  console.log(basarisiz ? `\n${basarisiz} test başarısız` : "\nTüm testler geçti");
  process.exit(basarisiz ? 1 : 0);
})();
