import { createServer, IncomingMessage, ServerResponse } from "http";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Server, Socket } from "socket.io";

/* ================================================================
   سرویس Realtime دیجی‌استور — WebSocket (socket.io)
   - پورت 3003: socket.io (احراز هویت JWT در handshake)
   - پورت 3004: HTTP داخلی (/emit برای push رویداد از Next.js)
   - روم‌ها: user:{id} برای هر کاربر + admins برای مدیران

   ⚠️ امنیت (Phase 0):
   JWT_SECRET و WS_INTERNAL_SECRET باید از متغیر محیطی یا فایل .env
   بیایند. هیچ Secret پیش‌فرض/ثابتی در کد وجود ندارد — نبودن Secret
   یعنی این سرویس بالا نمی‌آید (fail-fast).
   ================================================================ */

/* ---------- بارگذاری .env (بدون وابستگی خارجی) ----------
   ترتیب جستجو:
   ۱) متغیر محیطی از قبل تنظیم‌شده (PM2 ecosystem / start.sh)
   ۲) ENV_FILE (مسیر صریح)
   ۳) ./.env (کنار سرویس یا کنار باندل دیپلوی)
   ۴) ../../.env (ریشه پروژه — حالت توسعه)
   ۵) ../next-service-dist/.env و ./next-service-dist/.env (چیدمان پکیج دیپلوی)
   فقط کلیدهای غایب از process.env پر می‌شوند. */
function loadEnvFile(candidates: string[]): void {
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      const content = fs.readFileSync(p, "utf8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        let value = line.slice(eq + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        if (key && (process.env[key] === undefined || process.env[key] === "")) {
          process.env[key] = value;
        }
      }
      console.log(`✅ env loaded from ${p}`);
      return;
    } catch {
      /* مسیر بعدی */
    }
  }
}

loadEnvFile([
  ...(process.env.ENV_FILE ? [process.env.ENV_FILE] : []),
  path.join(process.cwd(), ".env"),
  path.join(process.cwd(), "..", "..", ".env"),
  path.join(process.cwd(), "..", "next-service-dist", ".env"),
  path.join(process.cwd(), "next-service-dist", ".env"),
]);

/* ---------- اعتبارسنجی Secretهای الزامی (fail-fast) ---------- */
const MISSING: string[] = [];
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  MISSING.push("JWT_SECRET (حداقل ۳۲ کاراکتر — openssl rand -hex 32)");
}
if (!process.env.WS_INTERNAL_SECRET || process.env.WS_INTERNAL_SECRET.length < 16) {
  MISSING.push("WS_INTERNAL_SECRET (حداقل ۱۶ کاراکتر — openssl rand -hex 24)");
}
if (MISSING.length > 0) {
  console.error(
    "\n⛔ سرویس Realtime راه‌اندازی نشد — متغیرهای امنیتی ناقص‌اند:\n" +
      MISSING.map((m) => `  • ${m}`).join("\n") +
      "\n  این مقادیر باید با اپلیکیشن اصلی (Next.js) یکسان باشند (فایل .env مشترک).\n"
  );
  process.exit(1);
}

const WS_PORT = 3003; // کلاینت‌ها: io("/?XTransformPort=3003") — پورت قراردادی؛ تغییرش نیازمند پیکربندی Reverse Proxy است
const API_PORT = Number(process.env.REALTIME_API_PORT) || 3004; // فقط داخلی — Next.js → 127.0.0.1:3004/emit
/* آدرس Bind — پیش‌فرض همان رفتار قبلی (0.0.0.0 = همهٔ کارت‌های شبکه؛ درون
   کانتینر لازم است). اجرای Native (بدون Docker) باید REALTIME_HOST=127.0.0.1
   بدهد تا فقط localhost در دسترس باشد (امنیت شبکهٔ استقرار ویندوز). */
const HOST = process.env.REALTIME_HOST || "0.0.0.0";
const JWT_SECRET = process.env.JWT_SECRET!;
const INTERNAL_SECRET = process.env.WS_INTERNAL_SECRET!;

/* ---------- JWT HS256 verify (همان پیاده‌سازی lib/jwt.ts) ---------- */
function fromB64url(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function verifyAccessToken(token: string): { sub: string; role: string; exp: number } | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [head, body, sig] = parts;
    const expected = Buffer.from(
      crypto.createHmac("sha256", JWT_SECRET).update(`${head}.${body}`).digest()
    )
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(fromB64url(body).toString("utf8"));
    if (!payload || payload.type !== "access" || !payload.sub) return null;
    if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return { sub: payload.sub, role: payload.role, exp: payload.exp };
  } catch {
    return null;
  }
}

/* ---------- socket.io روی پورت 3003 ---------- */
const wsHttp = createServer();
const io = new Server(wsHttp, {
  // مسیر / برای فوروارد درست Caddy
  path: "/",
  cors: { origin: "*", methods: ["GET", "POST"] },
  pingTimeout: 60000,
  pingInterval: 25000,
});

interface AuthedSocket extends Socket {
  data: { userId?: string; role?: string; tokenExp?: number };
}

const onlineUsers = new Map<string, Set<string>>(); // userId -> socket ids

io.use((socket: AuthedSocket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.query?.token;
  if (!token || typeof token !== "string") {
    return next(new Error("unauthorized: توکن ارائه نشده"));
  }
  const claims = verifyAccessToken(token);
  if (!claims) {
    return next(new Error("unauthorized: توکن نامعتبر یا منقضی"));
  }
  socket.data.userId = claims.sub;
  socket.data.role = claims.role;
  socket.data.tokenExp = claims.exp;
  next();
});

io.on("connection", (socket: AuthedSocket) => {
  const { userId, role } = socket.data;

  // عضویت در روم شخصی + روم مدیران
  socket.join(`user:${userId}`);
  if (role === "admin") socket.join("admins");

  /* انقضای نشست با انقضای توکن (Phase 4): توکن access کوتاه‌عمر است؛
     اتصال باید هم‌زمان با آن تمام شود تا اتصال مجدد با توکن تازه و
     راستی‌آزمایی مجدد نقش/وضعیت کاربر انجام شود — کاربر مسدودشده
     یا نقش‌سلب‌شده امکان اتصال مجدد ندارد. */
  if (socket.data.tokenExp) {
    const msLeft = socket.data.tokenExp * 1000 - Date.now();
    if (msLeft <= 0) {
      socket.disconnect(true);
    } else {
      setTimeout(() => socket.disconnect(true), msLeft + 1_000).unref?.();
    }
  }

  // ثبت آنلاین بودن
  if (!onlineUsers.has(userId!)) onlineUsers.set(userId!, new Set());
  onlineUsers.get(userId!)!.add(socket.id);
  io.to("admins").emit("presence:online", { online: onlineUsers.size });

  socket.on("presence:ping", (cb: (info: { online: number; room: string }) => void) => {
    if (typeof cb === "function") cb({ online: onlineUsers.size, room: `user:${userId}` });
  });

  socket.on("disconnect", () => {
    const set = onlineUsers.get(userId!);
    if (set) {
      set.delete(socket.id);
      if (!set.size) onlineUsers.delete(userId!);
    }
    io.to("admins").emit("presence:online", { online: onlineUsers.size });
  });

  socket.on("error", (err: Error) => console.error(`socket error (${socket.id}):`, err.message));
});

wsHttp.listen(WS_PORT, HOST, () => {
  console.log(`✅ socket.io listening on ${HOST}:${WS_PORT} (path /)`);
});

/* ---------- HTTP داخلی روی پورت 3004 ---------- */
function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const apiServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const url = (req.url || "").split("?")[0];

  if (url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, service: "digistore-realtime", uptime: Math.round(process.uptime()) }));
  }

  if (url === "/stats") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(
      JSON.stringify({
        ok: true,
        connections: io.engine.clientsCount,
        onlineUsers: onlineUsers.size,
      })
    );
  }

  if (url === "/emit" && req.method === "POST") {
    if (req.headers["x-internal-secret"] !== INTERNAL_SECRET) {
      res.writeHead(401, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "invalid internal secret" }));
    }
    try {
      const body = JSON.parse(await readBody(req));
      const { room, event, payload } = body;
      if (!room || !event) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "room and event are required" }));
      }
      io.to(room).emit(event, payload);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, room, event }));
    } catch (e: any) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: String(e?.message || e) }));
    }
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

apiServer.listen(API_PORT, HOST, () => {
  console.log(`✅ internal emit API listening on ${HOST}:${API_PORT} (/emit, /health, /stats)`);
});

process.on("SIGTERM", () => {
  wsHttp.close();
  apiServer.close(() => process.exit(0));
});
process.on("SIGINT", () => {
  wsHttp.close();
  apiServer.close(() => process.exit(0));
});
