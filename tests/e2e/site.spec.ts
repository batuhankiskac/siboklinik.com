import { expect, test, type Page } from "@playwright/test";

test("ana sayfa ve temel navigasyon erişilebilir", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Bağırsak Sağlığınız Hayat Kalitenizdir",
    }),
  ).toBeVisible();
  if (isMobile) {
    await page.getByRole("button", { name: "Menü", exact: true }).click();
  }
  const navigation = page.getByRole("navigation", { name: "Ana menü" });
  await expect(navigation).toBeVisible();
  await expect(
    navigation.getByRole("link", { name: "Belirtiler", exact: true }),
  ).toBeVisible();
  await expect(
    navigation.getByRole("link", { name: "Makaleler", exact: true }),
  ).toHaveAttribute("href", "/makaleler");
  await expect(
    navigation.getByRole("link", { name: "Randevu Al", exact: true }),
  ).toBeVisible();
});

test("public içerik sayfaları yükleniyor metnine bağımlı değil", async ({
  page,
}) => {
  for (const path of [
    "/belirtiler",
    "/hizmetler",
    "/makaleler",
    "/videolar",
  ]) {
    await page.goto(path);
    await expect(page.getByText("İçerik hazırlanıyor…")).toHaveCount(0);
    await expect(page.locator("main h1")).toBeVisible();
  }
});

test("mobil menü Escape ile kapanır", async ({ page, isMobile }) => {
  test.skip(!isMobile, "Yalnız mobil projede çalışır.");
  await page.goto("/");
  const menuButton = page.locator('button[aria-controls="primary-navigation"]');
  await menuButton.click();
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
});

test("analiz tercihi saklanır", async ({ page }) => {
  await page.goto("/");
  const banner = page.getByRole("complementary", {
    name: "Çerez tercihleri",
  });
  await expect(banner).toBeVisible();
  await page.getByRole("button", { name: "Reddet" }).click();
  await expect(banner).toHaveCount(0);
  await page.reload();
  await expect(banner).toHaveCount(0);
  await page.getByRole("button", { name: "Çerez tercihleri" }).click();
  await expect(page.getByRole("dialog", { name: "Çerez tercihleri" })).toBeVisible();
});

test("çerez paneli Escape ile kapanır ve odağı geri verir", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("analytics-consent", "rejected"));
  await page.reload();
  const trigger = page.getByRole("button", { name: "Çerez tercihleri" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Çerez tercihleri" });
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.getByRole("button", { name: "Kapat" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("içeriğe atla bağlantısı ana içeriğe odaklanır", async ({ page }) => {
  await page.goto("/hizmetler");
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "İçeriğe atla" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toHaveAttribute("href", "#main-content");
});

test("gizlilik sayfası KVKK metnini ve veri sorumlusunu gösterir", async ({
  page,
}) => {
  await page.goto("/gizlilik");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Gizlilik ve Çerez Politikası / KVKK Aydınlatma Metni",
    }),
  ).toBeVisible();
  await expect(page.getByText("Bu metin bir şablondur.")).toHaveCount(0);
  await expect(page.getByText("kampanyasının numarası")).toBeVisible();
});

test("consent varsayılanı reddedilmiş başlar; GTM kabul edilene kadar yüklenmez", async ({
  page,
}) => {
  await page.goto("/iletisim");
  await page.waitForFunction(() =>
    (window.dataLayer ?? []).some(
      (entry) =>
        typeof entry === "object" &&
        entry !== null &&
        (entry as ArrayLike<unknown>)[0] === "consent" &&
        (entry as ArrayLike<unknown>)[1] === "default",
    ),
  );
  await expect(
    page.locator('script[src*="googletagmanager.com/gtm.js"]'),
  ).toHaveCount(0);
  const consentDefault = await page.evaluate(() => {
    const entry = (window.dataLayer ?? []).find(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        (item as ArrayLike<unknown>)[0] === "consent" &&
        (item as ArrayLike<unknown>)[1] === "default",
    ) as ArrayLike<unknown> | undefined;
    return entry?.[2];
  });
  expect(consentDefault).toMatchObject({ ad_storage: "denied" });

  // Bağlantının açılmasını engelleyip yalnız olayı doğrula.
  await page.evaluate(() =>
    document.addEventListener("click", (event) => event.preventDefault()),
  );
  await page
    .getByRole("main")
    .getByRole("link", { name: "WhatsApp üzerinden yaz" })
    .click();
  const events = await page.evaluate(() =>
    (window.dataLayer ?? []).filter(
      (entry) => (entry as { event?: string }).event === "contact_click",
    ),
  );
  expect(events).toContainEqual(
    expect.objectContaining({ contact_method: "whatsapp" }),
  );
});

test("kabul edilene kadar GTM betiği eklenmez, kabulden sonra eklenir", async ({
  page,
}) => {
  await page.goto("/");
  const gtmScript = page.locator('script[src*="googletagmanager.com/gtm.js"]');
  await expect(page.getByRole("button", { name: "Kabul Et" })).toBeVisible();
  await expect(gtmScript).toHaveCount(0);
  await page.getByRole("button", { name: "Kabul Et" }).click();
  await expect(gtmScript).toHaveCount(1);
});

test("aktif sayfa bağlantısı işaretlenir", async ({ page, isMobile }) => {
  await page.goto("/belirtiler");
  if (isMobile) {
    await page.getByRole("button", { name: "Menü", exact: true }).click();
  }
  const navigation = page.getByRole("navigation", { name: "Ana menü" });
  await expect(
    navigation.getByRole("link", { name: "Belirtiler", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(
    navigation.getByRole("link", { name: "SIBO Nedir?", exact: true }),
  ).not.toHaveAttribute("aria-current", "page");
});

test("sabit belirti ve hizmet sayfaları açılır, bilinmeyen kimlik 404 döner", async ({
  page,
  request,
}) => {
  await page.goto("/belirtiler/siskinlik");
  await expect(
    page.getByRole("heading", { level: 1, name: "Aşırı Şişkinlik (Distansiyon)" }),
  ).toBeVisible();
  await page.goto("/hizmetler/sibo-nefes-testi");
  await expect(
    page.getByRole("heading", { level: 1, name: "SIBO Nefes Testi" }),
  ).toBeVisible();

  const missingSymptom = await page.goto("/belirtiler/olmayan-belirti");
  expect(missingSymptom?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Sayfa bulunamadı" })).toBeVisible();

  for (const path of ["/hizmetler/olmayan-hizmet", "/makaleler/olmayan-makale"]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(404);
  }
});

test("makaleler sayfası yönlendirilmez", async ({ request }) => {
  const response = await request.get("/makaleler", { maxRedirects: 0 });
  expect(response.status()).toBe(200);
});

test("kaldırılan rotalar 404 döner, eski html adresleri yönlenir", async ({
  request,
}) => {
  for (const path of ["/hakkinda", "/admin/hizmetler"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    // /hakkinda ana sayfaya kalıcı yönlenir; /admin/hizmetler girişsiz isteği
    // giriş sayfasına yönlendirir.
    expect([301, 307, 308, 404], path).toContain(response.status());
  }

  const redirect = await request.get("/index.html", { maxRedirects: 0 });
  expect(redirect.status()).toBeGreaterThanOrEqual(300);
  expect(redirect.status()).toBeLessThan(400);
  expect(redirect.headers()["location"]).toMatch(/\/$/);
});

test("anonim admin isteği login sayfasına yönlenir", async ({ page }) => {
  await page.goto("/admin/makaleler");
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "Admin Girişi" }),
  ).toBeVisible();
});

test("sahte admin cookie'si sunucu doğrulamasını geçemez", async ({
  context,
  page,
}) => {
  await context.addCookies([
    {
      name: "admin_session",
      value: "sahte-session",
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Strict",
    },
  ]);
  await page.goto("/admin/makaleler");
  await expect(page).toHaveURL(/\/login$/);
});

test("sitemap olmayan video detay rotaları üretmez", async ({ request }) => {
  const response = await request.get("/sitemap.xml");
  expect(response.ok()).toBeTruthy();
  const body = await response.text();
  expect(body).not.toMatch(/\/videolar\/[^<]+/);
  expect(body).toContain("/belirtiler/siskinlik");
  expect(body).toContain("/hizmetler/sibo-nefes-testi");
  expect(body).toMatch(/\/makaleler<\/loc>/);
});

test("temel güvenlik başlıkları gönderilir", async ({ request }) => {
  const response = await request.get("/");
  expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  expect(response.headers()["x-frame-options"]).toBe("SAMEORIGIN");
  expect(response.headers()["content-security-policy"]).toContain(
    "default-src 'self'",
  );
});

const adminCredentialsAvailable = Boolean(
  process.env.E2E_ADMIN_EMAIL && process.env.E2E_ADMIN_PASSWORD,
);

// Test yarıda kalsa bile oluşturulan geçici makaleler arayüzden silinir.
async function deleteArticlesMatching(page: Page, title: string) {
  await page.goto("/admin/makaleler");
  if (!/\/admin\/makaleler$/.test(page.url())) return;
  const items = page.getByRole("article").filter({ hasText: title });
  for (let attempt = 0; attempt < 5 && (await items.count()) > 0; attempt++) {
    const remaining = await items.count();
    page.once("dialog", (dialog) => dialog.accept());
    await items.first().getByRole("button", { name: "Sil" }).click();
    await expect(items).toHaveCount(remaining - 1);
  }
}

test("admin login, makale CRUD ve logout akışı", async ({ page }, testInfo) => {
  test.skip(
    testInfo.project.name !== "desktop",
    "Paylaşılan veriyi değiştirdiği için yalnız desktop projesinde çalışır.",
  );
  test.skip(
    !adminCredentialsAvailable,
    "Firebase admin E2E bilgileri tanımlı değil.",
  );

  const uniqueTitle = `E2E Makale ${Date.now()}`;
  const updatedTitle = `${uniqueTitle} Güncel`;

  await page.goto("/login");
  await page.getByLabel("E-posta").fill(process.env.E2E_ADMIN_EMAIL!);
  await page.getByLabel("Şifre").fill(process.env.E2E_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Giriş Yap" }).click();
  await expect(page).toHaveURL(/\/admin\/makaleler$/);

  const adminNavigation = page.getByRole("navigation", { name: "Admin menüsü" });
  await expect(adminNavigation.getByRole("link")).toHaveText([
    "Makaleler",
    "Videolar",
  ]);

  try {
    await page.getByRole("link", { name: "Yeni Makale Ekle" }).click();
    await page.getByLabel("Başlık").fill(uniqueTitle);
    await page
      .getByLabel("Özet")
      .fill("Playwright tarafından oluşturulan geçici makale.");
    await page
      .getByLabel("İçerik (Markdown)")
      .fill("Playwright tarafından oluşturulan geçici makale içeriği.");
    await page.getByRole("button", { name: "Kaydet" }).click();
    await expect(page.getByRole("heading", { name: uniqueTitle })).toBeVisible();

    const createdItem = page
      .getByRole("article")
      .filter({ hasText: uniqueTitle });
    await createdItem.getByRole("link", { name: "Düzenle" }).click();
    await page.getByLabel("Başlık").fill(updatedTitle);
    await page.getByRole("button", { name: "Güncelle" }).click();
    await expect(
      page.getByRole("heading", { name: updatedTitle }),
    ).toBeVisible();

    const updatedItem = page
      .getByRole("article")
      .filter({ hasText: updatedTitle });
    page.once("dialog", (dialog) => dialog.accept());
    await updatedItem.getByRole("button", { name: "Sil" }).click();
    await expect(
      page.getByRole("heading", { name: updatedTitle }),
    ).toHaveCount(0);
  } finally {
    // Güncellenmiş başlık da benzersiz öneki içerir.
    await deleteArticlesMatching(page, uniqueTitle);
  }

  await page.getByRole("button", { name: "Çıkış Yap" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("BH-12: kök 404 sayfasında çerez tercihleri açılır", async ({ page }) => {
  await page.goto("/boyle-bir-sayfa-yok");
  await page.getByRole("button", { name: "Çerez tercihleri" }).click();
  await expect(page.getByRole("dialog", { name: "Çerez tercihleri" })).toBeVisible();
});

test("BH-13: başka sekmede verilen izin GTM'den önce iletilir", async ({ page, context }) => {
  await context.route(/googletagmanager\.com/, (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Kabul Et" })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/belirtiler");
  await other.getByRole("button", { name: "Kabul Et" }).click();

  const order = () =>
    page.evaluate(() =>
      (window.dataLayer ?? []).flatMap((entry) => {
        const item = entry as { event?: string } & ArrayLike<unknown>;
        if (item.event === "gtm.js") return ["gtm"];
        return item[0] === "consent" && item[1] === "update" ? ["update"] : [];
      }),
    );
  await expect.poll(order).toEqual(["update", "gtm"]);
});

test("BH-27: çerez panelindeki politika bağlantısı paneli kapatır", async ({ page }) => {
  await page.goto("/iletisim");
  await page.getByRole("button", { name: "Reddet" }).click();
  await page.getByRole("button", { name: "Çerez tercihleri" }).click();
  await page.getByRole("dialog").getByRole("link").click();
  await expect(page).toHaveURL(/\/gizlilik$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("BH-37: politika sayfasındaki çerez seçimi sayfayı aşağı kaydırmaz", async ({ page }) => {
  await page.goto("/iletisim");
  await page.getByRole("button", { name: "Çerez tercihleri" }).click();
  await page.getByRole("dialog").getByRole("link").click();
  await expect(page).toHaveURL(/\/gizlilik$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Reddet" }).click();
  await expect(page.getByRole("button", { name: "Çerez tercihleri" })).not.toBeFocused();
});

test("BH-35: liste sayfaları JavaScript olmadan da içeriği gösterir", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/hizmetler");
  await expect(page.locator('main a[href^="/hizmetler/"]').first()).toBeVisible();
  for (const path of ["/hizmetler", "/makaleler", "/videolar"]) {
    await page.goto(path);
    await expect(page.getByText("İçerik hazırlanıyor")).toHaveCount(0);
  }
  await context.close();
});

test("BH-41: yazdırılan sayfada kaydırılmamış bölümler de görünür", async ({ page }) => {
  await page.goto("/");
  const hidden = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll("[data-reveal]")].filter(
          (element) => getComputedStyle(element).opacity === "0",
        ).length,
    );
  await expect.poll(hidden).toBeGreaterThan(0);
  await page.pdf();
  expect(await hidden()).toBe(0);

  await page.setViewportSize({ width: 390, height: 800 });
  const fixed = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll("body *")].filter((element) => {
          const { position, display, visibility } = getComputedStyle(element);
          return position === "fixed" && display !== "none" && visibility !== "hidden";
        }).length,
    );
  expect(await fixed()).toBeGreaterThan(0);
  await page.emulateMedia({ media: "print" });
  await expect.poll(fixed).toBe(0);
});

test("BH-42: menü düğmesi yüksek karşıtlık modunda görünür", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 800 });
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  const [bar, background] = await page
    .getByRole("button", { name: "Menü" })
    .locator("span")
    .first()
    .evaluate((element) => [
      getComputedStyle(element).backgroundColor,
      getComputedStyle(document.body).backgroundColor,
    ]);
  expect(bar).not.toBe(background);
});

test("BH-43: dar ekranda tablo sözcükleri bölmek yerine kayar", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/hizmetler/sibo-nefes-testi");
  const [table, wrapper] = await page
    .locator('main [class*="_content"] p')
    .first()
    .evaluate((paragraph) => {
      const element = document.createElement("div");
      element.style.overflowX = "auto";
      const cells = ["Hazırlık", "Hidrojen", "Yalancı", "Değerlendirme", "Karşılaştırma"];
      element.innerHTML = `<table><tr>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr></table>`;
      paragraph.after(element);
      return [element.scrollWidth, element.clientWidth];
    });
  expect(table).toBeGreaterThan(wrapper);
});

test("BH-44: mobil menü tarayıcının geri düğmesiyle kapanır", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Reddet" }).click();
  const menu = page.getByRole("button", { name: "Menü" });
  await menu.click();
  await page.getByRole("navigation", { name: "Ana menü" }).getByText("SIBO Nedir?").click();
  await expect(page).toHaveURL(/#/);
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.goBack();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("BH-45: ekrandan çok uzun bir bölüm de kaydırınca görünür", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto("/gizlilik");
  await page.locator("main").evaluate((main) => {
    const section = document.createElement("section");
    section.id = "uzun";
    section.dataset.reveal = "";
    section.style.height = "9000px";
    main.append(section);
  });
  const section = page.locator("#uzun");
  await expect(section).toHaveCSS("opacity", "0");
  await section.evaluate((element) =>
    window.scrollTo({ top: element.getBoundingClientRect().top + scrollY, behavior: "instant" }),
  );
  await expect(section).toHaveCSS("opacity", "1");
});

test("BH-53: bulunamayan makale sayfasında da consent varsayılanı GTM'den önce yazılır", async ({
  page,
  context,
}) => {
  await context.route(/googletagmanager\.com/, (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem("analytics-consent", "accepted"));
  await page.goto("/makaleler/boyle-bir-makale-yok");
  const order = () =>
    page.evaluate(() =>
      (window.dataLayer ?? []).flatMap((entry) => {
        const item = entry as { event?: string } & ArrayLike<unknown>;
        if (item.event === "gtm.js") return ["gtm"];
        return item[0] === "consent" ? [item[1]] : [];
      }),
    );
  await expect.poll(order).toEqual(["default", "update", "gtm"]);
});

test("BH-54: WhatsApp bağlantısına orta tuşla tıklama da sayılır", async ({ page, context }) => {
  await context.route(/wa\.me|whatsapp\.com/, (route) => route.abort());
  await page.goto("/iletisim");
  await page.getByRole("button", { name: "Reddet" }).click();
  const clicks = () =>
    page.evaluate(
      () =>
        (window.dataLayer ?? []).filter(
          (entry) => (entry as { event?: string }).event === "contact_click",
        ).length,
    );
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("link", { name: "Telefonla ara" }).click({ button: "middle" });
  expect(await clicks()).toBe(0);
  await footer.getByRole("link", { name: /WhatsApp/ }).click({ button: "middle" });
  await expect.poll(clicks).toBe(1);
});

test("BH-57: çerez paneli tarayıcının geri düğmesiyle kapanır", async ({ page }) => {
  await page.goto("/hizmetler");
  await page.getByRole("contentinfo").getByRole("link", { name: "İletişim" }).click();
  await expect(page).toHaveURL(/\/iletisim$/);
  await page.getByRole("button", { name: "Çerez tercihleri" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/hizmetler$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Reddet" }).click();
  await expect(page.getByRole("button", { name: "Çerez tercihleri" })).not.toBeFocused();
});

test("BH-62: çerez paneli açıkken arkadaki menü açılamaz", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/iletisim");
  await page.getByRole("button", { name: "Reddet" }).click();
  await page.getByRole("button", { name: "Çerez tercihleri" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1);
  const menu = page.locator('button[aria-label="Menü"]');
  const box = (await menu.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("dialog").getByRole("button", { name: "Kapat" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Çerez tercihleri" })).toBeFocused();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
});

test("BH-63: adres zaten o bölümdeyken bölüm bağlantısı yeniden kaydırır", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Reddet" }).click();
  const top = () =>
    page.locator("#nedir").evaluate((element) => Math.abs(element.getBoundingClientRect().top));
  const open = async () => {
    await page.getByRole("button", { name: "Menü" }).click();
    await page.getByRole("navigation", { name: "Ana menü" }).getByText("SIBO Nedir?").click();
  };
  await open();
  await expect(page).toHaveURL(/#nedir$/);
  await expect.poll(top).toBeLessThan(200);
  await page.evaluate(() => window.scrollTo({ top: 3000, behavior: "instant" }));
  await expect.poll(top).toBeGreaterThan(1000);
  await open();
  await expect.poll(top).toBeLessThan(200);
});

test("BH-64: büyütülmüş yazıda düğmeler ekrandan taşmaz", async ({ playwright, baseURL }) => {
  const browser = await playwright.chromium.launch({
    args: ["--blink-settings=defaultFontSize=32"],
  });
  const page = await browser.newPage({ baseURL, viewport: { width: 360, height: 740 } });
  for (const path of ["/", "/iletisim", "/belirtiler/siskinlik"]) {
    await page.goto(path);
    const right = await page.evaluate(() =>
      Math.max(
        ...[...document.querySelectorAll("main a, footer a")].map(
          (element) => element.getBoundingClientRect().right,
        ),
      ),
    );
    expect(right, path).toBeLessThanOrEqual(360);
  }
  await browser.close();
});

test("BH-66: bilinmeyen belirti adresleri önbelleğe alınmaz", async ({ request }) => {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await request.get("/belirtiler/boyle-bir-belirti-yok");
    expect(response.status()).toBe(404);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
