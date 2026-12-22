// Pins the rules of the endpoints that had no unit tests (bug hunt round 11).
import { NextRequest } from "next/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DELETE, POST } from "@/app/api/session/route";
import { POST as count } from "@/app/api/olcum/route";
import { uploadImage } from "@/lib/uploads";
import { proxy } from "@/proxy";

const h = vi.hoisted(() => ({
  auth: {
    verifyIdToken: vi.fn(),
    createSessionCookie: vi.fn(),
    verifySessionCookie: vi.fn(),
    revokeRefreshTokens: vi.fn(),
  },
  configured: true,
  record: vi.fn(),
  save: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/firebase-admin", () => ({
  getAdminAuth: () => (h.configured ? h.auth : null),
  getAdminStorage: () => ({
    bucket: () => ({ name: "bucket", file: () => ({ save: h.save }) }),
  }),
}));
vi.mock("@/lib/contact-stats-server", () => ({ recordContactEvent: h.record }));

const now = () => Math.floor(Date.now() / 1000);
const login = (body: string) =>
  POST(new NextRequest("https://siboklinik.com/api/session", { method: "POST", body }));

beforeEach(() => {
  vi.resetAllMocks();
  h.configured = true;
  h.auth.verifyIdToken.mockResolvedValue({ admin: true, auth_time: now() });
  h.auth.createSessionCookie.mockResolvedValue("cookie");
});

describe("POST /api/session", () => {
  it("creates a protected cookie for an administrator who has just signed in", async () => {
    const response = await login('{"idToken":"t"}');
    expect(response.status).toBe(200);
    expect(h.auth.verifyIdToken).toHaveBeenCalledWith("t", true);
    expect(h.auth.createSessionCookie).toHaveBeenCalledWith("t", { expiresIn: 432_000_000 });
    expect(response.cookies.get("admin_session")).toMatchObject({
      value: "cookie",
      httpOnly: true,
      sameSite: "strict",
      maxAge: 432_000,
    });
  });

  it.each([
    ["no administrator", { auth_time: now() }, 403],
    ["a claim that is not exactly true", { admin: "true", auth_time: now() }, 403],
    ["an old sign-in", { admin: true, auth_time: now() - 301 }, 401],
  ])("refuses %s", async (_name, token, status) => {
    h.auth.verifyIdToken.mockResolvedValue(token);
    const response = await login('{"idToken":"t"}');
    expect(response.status).toBe(status);
    expect(response.cookies.get("admin_session")).toBeUndefined();
    expect(h.auth.createSessionCookie).not.toHaveBeenCalled();
  });

  it.each([
    ["{}", 400],
    ['{"idToken":5}', 400],
    ["not json", 401],
  ])("refuses the body %s", async (body, status) => {
    expect((await login(body)).status).toBe(status);
    expect(h.auth.verifyIdToken).not.toHaveBeenCalled();
  });

  it("BH-65 stops reading an oversized body", async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        if (pulled > 1000) controller.close();
        else controller.enqueue(new Uint8Array(1024).fill(32));
      },
    });
    const response = await POST(
      new NextRequest("https://siboklinik.com/api/session", {
        method: "POST",
        body,
        duplex: "half",
      }),
    );
    expect(response.status).toBe(400);
    expect(pulled).toBeLessThan(50);
  });

  it("refuses a token that cannot be verified and a missing configuration", async () => {
    h.auth.verifyIdToken.mockRejectedValue(new Error("revoked"));
    expect((await login('{"idToken":"t"}')).status).toBe(401);
    h.configured = false;
    expect((await login('{"idToken":"t"}')).status).toBe(503);
  });
});

describe("DELETE /api/session", () => {
  const logout = () =>
    DELETE(
      new NextRequest("https://siboklinik.com/api/session", {
        method: "DELETE",
        headers: { cookie: "admin_session=c" },
      }),
    );

  it("revokes the session and clears the cookie", async () => {
    h.auth.verifySessionCookie.mockResolvedValue({ sub: "uid" });
    const response = await logout();
    expect(h.auth.revokeRefreshTokens).toHaveBeenCalledWith("uid");
    expect(response.cookies.get("admin_session")).toMatchObject({ value: "", maxAge: 0 });
  });

  it("clears the cookie also when it is no longer valid", async () => {
    h.auth.verifySessionCookie.mockRejectedValue(new Error("expired"));
    expect((await logout()).cookies.get("admin_session")).toMatchObject({ value: "", maxAge: 0 });
  });
});

it("sends visitors without a session cookie from the panel to the login page", () => {
  const visit = (headers?: Record<string, string>) =>
    proxy(new NextRequest("https://siboklinik.com/admin/makaleler", { headers }));
  expect(visit().headers.get("location")).toBe("https://siboklinik.com/login");
  expect(visit({ cookie: "admin_session=c" }).headers.get("location")).toBeNull();
});

describe("POST /api/olcum", () => {
  const send = (headers: Record<string, string>) =>
    count(
      new NextRequest("http://internal:3000/api/olcum", {
        method: "POST",
        headers,
        body: '{"event":"landing","source":"direct","path":"/"}',
      }),
    );

  it.each([
    [{ origin: "https://www.siboklinik.com" }, 1],
    [{ referer: "https://siboklinik.com/iletisim" }, 1],
    [{ origin: "https://example.com" }, 0],
    [{}, 0],
    [{ origin: "https://siboklinik.com", "user-agent": "Googlebot/2.1" }, 0],
  ])("with %j records %i event(s)", async (headers, calls) => {
    expect((await send(headers as Record<string, string>)).status).toBe(204);
    expect(h.record).toHaveBeenCalledTimes(calls);
  });
});

describe("uploadImage", () => {
  const image = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "white" } });
  const file = (data: Buffer, type = "image/png") =>
    new File([new Uint8Array(data)], "Şişkinlik Görseli.png", { type });

  it("stores a WebP of at most 1600 px and does not enlarge a small one", async () => {
    for (const [width, height, expected] of [
      [2000, 1000, [1600, 800]],
      [100, 50, [100, 50]],
    ] as const) {
      h.save.mockClear();
      const { imageUrl, imagePath } = await uploadImage(
        file(await image(width, height).png().toBuffer()),
        "articles",
      );
      const stored = await sharp(h.save.mock.calls[0][0]).metadata();
      expect([stored.format, stored.width, stored.height]).toEqual(["webp", ...expected]);
      expect(imageUrl).toContain(`/b/bucket/o/${encodeURIComponent(imagePath)}?alt=media&token=`);
    }
  });

  it("refuses a file whose content is not an allowed image", async () => {
    await expect(uploadImage(file(Buffer.from("text")), "articles")).rejects.toThrow("okunamadı");
    await expect(
      uploadImage(file(await image(10, 10).gif().toBuffer()), "articles"),
    ).rejects.toThrow();
    expect(h.save).not.toHaveBeenCalled();
  });

  it("explains a missing Storage bucket", async () => {
    h.save.mockRejectedValue(Object.assign(new Error("no bucket"), { code: 404 }));
    await expect(
      uploadImage(file(await image(10, 10).png().toBuffer()), "articles"),
    ).rejects.toThrow("Firebase Storage bu projede etkin değil");
  });
});
