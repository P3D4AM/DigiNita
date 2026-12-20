/* ================================================================
   فاز امنیتی — تست واحد: SSRF Guard (وب‌هوک)
   سناریوها:
   • IPهای داخلی/loopback/link-local/metadata/CGNAT بلاک (IPv4 و IPv6)
   • فرم‌های обход مثل 2130706433، 0x7f.1، 0177.0.0.1، 127.1
   • IPv4-mapped IPv6 و 6to4/NAT64
   • دامنه با DNS → IP واقعی اعتبارسنجی می‌شود (ضد DNS rebinding)
   • هر آدرس در پاسخ DNS ناامن باشد → بلاک
   • redirect: پیش‌فرض دنبال نمی‌شود؛ اگر دنبال شود مقصد جدید
     مجدداً اعتبارسنجی می‌شود
   • timeout رعایت می‌شود
   ================================================================ */
import { afterAll, describe, expect, test } from "bun:test";
import http from "http";
import {
  isUnsafeIp,
  isUnsafeIpv4,
  isUnsafeIpv6,
  validateOutboundUrl,
  safeFetch,
  SsrfBlockedError,
} from "../../src/lib/ssrf";

const fakeLookupPublic = async () => [{ address: "93.184.216.34", family: 4 }];
const fakeLookupPrivate = async () => [{ address: "10.0.0.5", family: 4 }];
const fakeLookupMixed = async () => [
  { address: "93.184.216.34", family: 4 },
  { address: "192.168.1.1", family: 4 },
];

describe("طبقه‌بندی IP — IPv4", () => {
  test("loopback و شبکه خصوصی بلاک", () => {
    for (const ip of ["127.0.0.1", "127.1.2.3", "10.0.0.1", "10.255.255.255", "172.16.0.1", "172.31.255.255", "192.168.0.1", "192.168.1.100"]) {
      expect(isUnsafeIpv4(ip)).toBe(true);
    }
  });

  test("metadata و link-local بلاک", () => {
    expect(isUnsafeIpv4("169.254.169.254")).toBe(true); /* AWS/GCP metadata */
    expect(isUnsafeIpv4("169.254.0.1")).toBe(true);
  });

  test("CGNAT، unspecified، multicast و رزروشده بلاک", () => {
    for (const ip of ["100.64.0.1", "0.0.0.0", "224.0.0.1", "240.0.0.1", "255.255.255.255", "198.18.0.5"]) {
      expect(isUnsafeIpv4(ip)).toBe(true);
    }
  });

  test("IP عمومی مجاز", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "93.184.216.34", "185.120.10.20"]) {
      expect(isUnsafeIpv4(ip)).toBe(false);
    }
  });

  test("IP خراب/ناقص ناامن تلقی می‌شود", () => {
    expect(isUnsafeIpv4("")).toBe(true);
    expect(isUnsafeIpv4("1.2.3")).toBe(true);
    expect(isUnsafeIpv4("999.1.1.1")).toBe(true);
  });
});

describe("طبقه‌بندی IP — IPv6", () => {
  test("loopback و unspecified و link-local و ULA بلاک", () => {
    for (const ip of ["::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "[::1]"]) {
      expect(isUnsafeIpv6(ip)).toBe(true);
    }
  });

  test("IPv4-mapped IPv6 آدرس داخلی را می‌بیند", () => {
    expect(isUnsafeIpv6("::ffff:127.0.0.1")).toBe(true);
    expect(isUnsafeIpv6("::ffff:169.254.169.254")).toBe(true);
    expect(isUnsafeIpv6("::ffff:10.0.0.1")).toBe(true);
    expect(isUnsafeIpv6("::ffff:8.8.8.8")).toBe(false);
  });

  test("isUnsafeIp هر دو خانواده را می‌فهمد", () => {
    expect(isUnsafeIp("127.0.0.1")).toBe(true);
    expect(isUnsafeIp("::1")).toBe(true);
    expect(isUnsafeIp("::ffff:127.0.0.1")).toBe(true);
    expect(isUnsafeIp("8.8.8.8")).toBe(false);
    expect(isUnsafeIp("2606:4700:4700::1111")).toBe(false);
  });
});

describe("validateOutboundUrl — literalها و bypassها", () => {
  test("فرم‌های عددی/اکتال/هکس IPv4 لوکال‌هاست بلاک می‌شوند", async () => {
    for (const url of [
      "http://127.0.0.1/x",
      "http://2130706433/x", /* 127.0.0.1 دسیمال */
      "http://0x7f.0.0.1/x", /* هگز */
      "http://0177.0.0.1/x", /* اکتال */
      "http://127.1/x", /* کوتاه */
    ]) {
      const r = await validateOutboundUrl(url);
      expect(r.ok).toBe(false);
      expect(r.reason).toBe("IP_UNSAFE");
    }
  });

  test("IPv6 literal داخلی بلاک", async () => {
    for (const url of ["http://[::1]/x", "http://[::ffff:127.0.0.1]/x", "http://[fe80::1]/x"]) {
      const r = await validateOutboundUrl(url);
      expect(r.ok).toBe(false);
    }
  });

  test("0.0.0.0 و 169.254.169.254 (metadata) بلاک", async () => {
    const zero = await validateOutboundUrl("http://0.0.0.0/");
    expect(zero.ok).toBe(false);
    expect(["IP_UNSAFE", "HOSTNAME_UNSAFE"]).toContain(zero.reason ?? "");
    const meta = await validateOutboundUrl("http://169.254.169.254/latest/meta-data/");
    expect(meta.ok).toBe(false);
    expect(["IP_UNSAFE", "HOSTNAME_UNSAFE"]).toContain(meta.reason ?? "");
  });

  test("پروتکل غیر http/https و userinfo بلاک", async () => {
    expect((await validateOutboundUrl("javascript:alert(1)")).reason).toBe("PROTOCOL_FORBIDDEN");
    expect((await validateOutboundUrl("file:///etc/passwd")).reason).toBe("PROTOCOL_FORBIDDEN");
    expect((await validateOutboundUrl("http://user:pass@example.com/")).reason).toBe("URL_CREDENTIALS_FORBIDDEN");
  });

  test("localhost و نام‌های داخلی بلاک (بدون نیاز به DNS)", async () => {
    for (const host of ["http://localhost:3000/x", "http://sub.localhost/x", "http://metadata.google.internal/x"]) {
      const r = await validateOutboundUrl(host);
      expect(r.ok).toBe(false);
    }
  });
});

describe("validateOutboundUrl — دامنه و DNS", () => {
  test("دامنه عمومی با lookup عمومی مجاز و pin می‌شود", async () => {
    const r = await validateOutboundUrl("https://example.com/hook", { lookup: fakeLookupPublic });
    expect(r.ok).toBe(true);
    expect(r.pinned?.address).toBe("93.184.216.34");
  });

  test("دامنه بی‌ضرر که به IP خصوصی resolve می‌شود → بلاک (DNS rebinding)", async () => {
    const r = await validateOutboundUrl("https://attacker.example/hook", { lookup: fakeLookupPrivate });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("IP_UNSAFE");
  });

  test("هر آدرس در پاسخ DNS ناامن باشد → بلاک (multi-record)", async () => {
    const r = await validateOutboundUrl("https://example.com/hook", { lookup: fakeLookupMixed });
    expect(r.ok).toBe(false);
  });

  test("DNS خراب → بلاک fail-closed", async () => {
    const lookup = async () => {
      throw new Error("NXDOMAIN");
    };
    const r = await validateOutboundUrl("https://nope.example/", { lookup });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("DNS_RESOLUTION_FAILED");
  });
});

describe("safeFetch — رفتار شبکه", () => {
  let server: http.Server | null = null;
  let port = 0;

  afterAll(() => {
    server?.close();
  });

  test("آدرس داخلی پیش از هر اتصال بلاک می‌شود", async () => {
    let connected = false;
    server = http.createServer((req, res) => {
      connected = true;
      res.writeHead(200);
      res.end("hi");
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as { port: number }).port;

    await expect(safeFetch(`http://127.0.0.1:${port}/hook`)).rejects.toThrow(SsrfBlockedError);
    expect(connected).toBe(false);
    server.close();
  });

  test("پیش‌فرض: redirect دنبال نمی‌شود (پاسخ 3xx برمی‌گردد)", async () => {
    server = http.createServer((req, res) => {
      if (req.url === "/start") {
        res.writeHead(302, { location: "/final" });
        res.end();
      } else {
        res.writeHead(200);
        res.end("final");
      }
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as { port: number }).port;

    const res = await safeFetch(`http://127.0.0.1:${port}/start`, {
      allowPrivateNetwork: true,
    });
    expect(res.status).toBe(302);
    server.close();
  });

  test("redirect به مقصد ناامن با re-validation بلاک می‌شود (دور زدن SSRF ممکن نیست)", async () => {
    server = http.createServer((req, res) => {
      /* مقصد اول لوکال است؛ redirect به localhost:9999 → باید بلاک شود */
      if (req.url === "/start") {
        res.writeHead(302, { location: "http://localhost:9999/steal" });
        res.end();
      } else {
        res.writeHead(200);
        res.end("should-not-reach");
      }
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as { port: number }).port;

    await expect(
      safeFetch(`http://127.0.0.1:${port}/start`, {
        allowPrivateNetwork: true,
        followRedirects: true,
      })
    ).rejects.toThrow(SsrfBlockedError);
    server.close();
  });

  test("timeout رعایت می‌شود (سرور بی‌پاسخ)", async () => {
    server = http.createServer(() => {
      /* هیچ پاسخی نمی‌دهد */
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as { port: number }).port;

    await expect(
      safeFetch(`http://127.0.0.1:${port}/hang`, {
        allowPrivateNetwork: true,
        timeoutMs: 500,
      })
    ).rejects.toThrow(/TIMEOUT/);
    server.close();
  });

  test("سقف حجم پاسخ اعمال می‌شود", async () => {
    server = http.createServer((_req, res) => {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("x".repeat(100));
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", () => r()));
    port = (server.address() as { port: number }).port;

    const res = await safeFetch(`http://127.0.0.1:${port}/big`, {
      allowPrivateNetwork: true,
      maxBytes: 10,
    });
    expect(res.truncated).toBe(true);
    expect(res.body.length).toBeLessThanOrEqual(10);
    server.close();
  });
});
