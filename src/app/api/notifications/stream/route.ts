import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/authenticate";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* ================================================================
   استریم زنده اعلان‌ها (Server-Sent Events) — Phase 1.6

   ⚠️ EventSource نمی‌تواند هدر Authorization بفرستد؛ بنابراین
   توکن JWT از پارامتر query «token» می‌آید و هویت از «همان
   توکن» استخراج می‌شود — پارامتر userId هرگز ملاک نیست:

     /api/notifications/stream?token=<JWT>

   رویدادها:
     init         → وضعیت اولیه (unread + آخرین اعلان‌ها)
     notification → اعلان جدید (به‌ازای هر رکورد جدید)
     unread       → شمارنده خوانده‌نشده
     ping         → ضربان (هر ۲۵ ثانیه)
   ================================================================ */

export async function GET(req: NextRequest) {
  // هویت فقط از توکن (هدر یا query) — userId کلاینت هرگز ملاک نیست
  const auth = await requireAuth(req, { token: req.nextUrl.searchParams.get("token") });
  if (!auth.ok) {
    return new Response("unauthorized — توکن معتبر ارائه دهید (?token=<JWT>)", { status: 401 });
  }
  const userId = auth.user.id;

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      let lastSeen = new Date(); // از لحظه اتصال، فقط اعلان‌های جدید را استریم کن

      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      const close = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      req.signal.addEventListener("abort", close);

      // وضعیت اولیه
      try {
        const [unread, latest] = await Promise.all([
          db.notification.count({ where: { userId, read: false } }),
          db.notification.findFirst({
            where: { userId },
            orderBy: { createdAt: "desc" },
          }),
        ]);
        if (latest) lastSeen = latest.createdAt;
        send("init", { unread, connectedAt: new Date().toISOString() });
      } catch {
        send("init", { unread: 0 });
      }

      // پرس‌وجوی دوره‌ای برای اعلان‌های جدید (هر ۴ ثانیه)
      timer = setInterval(async () => {
        if (closed) return;
        try {
          const fresh = await db.notification.findMany({
            where: { userId, createdAt: { gt: lastSeen } },
            orderBy: { createdAt: "asc" },
            take: 10,
          });
          for (const n of fresh) {
            lastSeen = n.createdAt;
            send("notification", {
              id: n.id,
              type: n.type,
              title: n.title,
              body: n.body,
              icon: n.icon,
              link: n.link,
              read: n.read,
              createdAt: n.createdAt.toISOString(),
            });
          }
          if (fresh.length) {
            const unread = await db.notification.count({ where: { userId, read: false } });
            send("unread", { unread });
          } else {
            send("ping", { t: Date.now() });
          }
        } catch {
          /* خطای موقت دیتابیس — تلاش در دوره بعدی */
        }
      }, 4000);

      // ضربان اضافی برای نگ‌داشتن اتصال
      const heartbeat = setInterval(() => send("ping", { t: Date.now() }), 25000);
      // پاک‌سازی ضربان هنگام بستن
      const origClose = close;
      const wrappedClose = () => {
        clearInterval(heartbeat);
        origClose();
      };
      req.signal.addEventListener("abort", wrappedClose, { once: true });
    },
    cancel() {
      if (timer) clearInterval(timer);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
