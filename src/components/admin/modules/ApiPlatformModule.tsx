"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck, Braces, Code2, Copy, KeyRound, Layers, Loader2, Lock,
  Plus, Radio, ShieldCheck, Terminal, Trash2, Webhook, Power,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { KpiCard, ModuleHeader, EmptyState, TableSkeleton, Th, Td, SectionCard } from "@/components/admin/shared";
import { toast } from "sonner";

/* ================================================================
   پلتفرم API و توسعه‌دهندگان — RESTful + OAuth2/JWT
   مستندات احراز هویت، API Keyهای نرم‌افزارهای خارجی،
   کاتالوگ endpointها (از /api/openapi) و راهنمای WebSocket/Webhook
   ================================================================ */

interface ApiKeyItem {
  id: string;
  name: string;
  keyMasked: string;
  scopes: string[];
  active: boolean;
  lastUsedAt: string | null;
  createdAt: string;
}
interface EndpointDef {
  method: string;
  path: string;
  summary: string;
  auth: string;
  authLabel: string;
  group: string;
  params?: string;
}

const METHOD_STYLE: Record<string, string> = {
  GET: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  POST: "bg-digi/10 text-digi",
  PATCH: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  DELETE: "bg-neutral-500/15 text-neutral-600 dark:text-neutral-300",
};

export function ApiPlatformModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const [tab, setTab] = useState<"keys" | "endpoints" | "auth" | "realtime">("keys");

  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [keyStats, setKeyStats] = useState({ total: 0, active: 0, usedRecently: 0 });
  const [loadingKeys, setLoadingKeys] = useState(true);

  const [endpoints, setEndpoints] = useState<EndpointDef[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [groupTab, setGroupTab] = useState("همه");
  const [loadingEp, setLoadingEp] = useState(true);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [keyScopes, setKeyScopes] = useState<string[]>(["read"]);
  const [saving, setSaving] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    if (!user) return;
    try {
      const d = await adminFetch(user)("/api/admin/apikeys");
      setKeys(d.keys || []);
      setKeyStats(d.stats);
    } catch { /* handled */ }
    finally { setLoadingKeys(false); }
  }, [user]);

  const loadEndpoints = useCallback(async () => {
    try {
      const d = await adminFetch(user)("/api/openapi");
      setEndpoints(d.endpoints || []);
      setGroups(["همه", ...(d.groups || [])]);
    } catch { /* handled */ }
    finally { setLoadingEp(false); }
  }, [user]);

  useEffect(() => { loadKeys(); loadEndpoints(); }, [loadKeys, loadEndpoints, tick]);

  const createKey = async () => {
    if (!keyName.trim()) { toast.error("نام کلید الزامی است"); return; }
    setSaving(true);
    try {
      const d = await adminFetch(user)("/api/admin/apikeys", {
        method: "POST",
        body: JSON.stringify({ action: "create", name: keyName, scopes: keyScopes }),
      });
      setNewKey(d.key.key);
      setKeyName("");
      setKeyScopes(["read"]);
      loadKeys();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const keyAction = async (payload: Record<string, unknown>, okMsg: string) => {
    try {
      await adminFetch(user)("/api/admin/apikeys", { method: "POST", body: JSON.stringify(payload) });
      toast.success(okMsg);
      loadKeys();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${label} کپی شد`),
      () => toast.error("کپی ناموفق بود")
    );
  };

  const filteredEndpoints = groupTab === "همه" ? endpoints : endpoints.filter((e) => e.group === groupTab);

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Code2}
        title="API و توسعه‌دهندگان"
        desc="پلتفرم RESTful با احراز هویت OAuth2/JWT — کلیدهای API برای نرم‌افزارهای خارجی، کاتالوگ endpointها و راهنمای اتصال"
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کلیدهای API" value={fa(keyStats.total)} icon={KeyRound} tone="digi" />
        <KpiCard title="کلیدهای فعال" value={fa(keyStats.active)} icon={BadgeCheck} tone="green" />
        <KpiCard title="استفاده در ۲۴ ساعت" value={fa(keyStats.usedRecently)} icon={Terminal} tone="violet" />
        <KpiCard title="endpointهای مستند" value={fa(endpoints.length)} icon={Braces} tone="amber" hint="RESTful v1" />
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 rounded-xl bg-muted/60 p-1 w-fit">
        {([
          ["keys", "کلیدهای API", KeyRound],
          ["endpoints", "کاتالوگ endpointها", Braces],
          ["auth", "احراز هویت OAuth2/JWT", Lock],
          ["realtime", "WebSocket و Webhook", Radio],
        ] as const).map(([k, label, Icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors", tab === k ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            <Icon className="w-3.5 h-3.5" /> {label}
          </button>
        ))}
      </div>

      {/* ===== API Keys ===== */}
      {tab === "keys" && (
        <SectionCard
          title="کلیدهای API (X-API-Key)"
          action={
            <Button onClick={() => { setNewKey(null); setDialogOpen(true); }} className="gap-1.5">
              <Plus className="w-4 h-4" /> کلید جدید
            </Button>
          }
        >
          <p className="text-xs text-muted-foreground leading-relaxed mb-3">
            نرم‌افزارهای خارجی (انبار، حسابداری، اپ موبایل…) با ارسال هدر <code dir="ltr" className="font-mono text-digi">X-API-Key</code> به
            endpointهای عمومی مانند <code dir="ltr" className="font-mono">/api/products</code> و <code dir="ltr" className="font-mono">/api/shipments</code> دسترسی می‌یابند؛
            کلید نامعتبر با کد <code dir="ltr" className="font-mono">401 INVALID_API_KEY</code> رد می‌شود.
            <br />🔒 کلیدها به‌صورت <b>هش SHA-256</b> ذخیره می‌شوند — کلید کامل فقط یک‌بار هنگام ساخت نمایش داده می‌شود و scopeها در endpoint اعمال می‌شوند (GET → read، POST → write؛ نمونه: <code dir="ltr" className="font-mono">/api/v1/products</code>).
          </p>
          {loadingKeys ? (
            <TableSkeleton rows={3} cols={4} />
          ) : keys.length === 0 ? (
            <EmptyState text="کلیدی ساخته نشده — دکمه «کلید جدید» را بزنید" />
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border text-muted-foreground">
                    <Th>نام</Th>
                    <Th>کلید</Th>
                    <Th>دسترسی</Th>
                    <Th>آخرین استفاده</Th>
                    <Th>وضعیت</Th>
                    <Th>اقدام</Th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id} className="border-b border-border/60 hover:bg-muted/30">
                      <Td><span className="font-bold">{k.name}</span></Td>
                      <Td>
                        {/* Phase 6.1 — کلید کامل فقط هنگام ساخت نمایش داده می‌شود؛ در فهرست فقط ماسک */}
                        <code dir="ltr" className="font-mono text-[11px]" title="کلید به‌صورت هش‌شده ذخیره می‌شود و قابل بازگردانی نیست">
                          {k.keyMasked}
                        </code>
                      </Td>
                      <Td>
                        <span className="flex gap-1">
                          {k.scopes.map((sc) => (
                            <span key={sc} className={cn("text-[10px] px-1.5 py-0.5 rounded font-bold font-mono", sc === "read" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400")} dir="ltr">{sc}</span>
                          ))}
                        </span>
                      </Td>
                      <Td>
                        <span className="text-muted-foreground text-[11px]">
                          {k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString("fa-IR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "هرگز"}
                        </span>
                      </Td>
                      <Td>
                        <span className={cn("text-[10px] px-2 py-0.5 rounded-full font-bold", k.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
                          {k.active ? "فعال" : "غیرفعال"}
                        </span>
                      </Td>
                      <Td>
                        <span className="flex items-center gap-1">
                          <Switch checked={k.active} onCheckedChange={() => keyAction({ action: "toggle", id: k.id }, k.active ? "کلید غیرفعال شد" : "کلید فعال شد")} />
                          <Button variant="ghost" size="icon" className="w-7 h-7 text-digi" title="حذف" onClick={() => { if (confirm(`کلید «${k.name}» حذف شود؟`)) keyAction({ action: "delete", id: k.id }, "کلید حذف شد"); }}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SectionCard>
      )}

      {/* ===== Endpoint catalog ===== */}
      {tab === "endpoints" && (
        <SectionCard
          title="کاتالوگ endpointها (RESTful v1)"
          action={
            <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5 flex-wrap">
              {groups.map((g) => (
                <button key={g} onClick={() => setGroupTab(g)} className={cn("px-2 py-1 rounded-md text-[11px] font-bold transition-colors", groupTab === g ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {g}
                </button>
              ))}
            </div>
          }
        >
          {loadingEp ? (
            <TableSkeleton rows={8} cols={4} />
          ) : (
            <div className="space-y-2">
              {filteredEndpoints.map((ep) => (
                <div key={`${ep.method}-${ep.path}`} className="rounded-xl border border-border bg-background p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <span className={cn("shrink-0 w-16 text-center text-[10px] font-black font-mono py-1 rounded-md", METHOD_STYLE[ep.method])} dir="ltr">{ep.method}</span>
                  <div className="min-w-0 flex-1">
                    <code dir="ltr" className="font-mono text-[12px] font-bold block truncate">{ep.path}</code>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{ep.summary}</p>
                    {ep.params && (
                      <p dir="ltr" className="text-[10px] text-muted-foreground/80 font-mono mt-1 truncate" title={ep.params}>? {ep.params}</p>
                    )}
                  </div>
                  <span className={cn("shrink-0 text-[10px] px-2 py-0.5 rounded-full font-bold", ep.auth === "public" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : ep.auth === "admin" || ep.auth === "seller" ? "bg-digi/10 text-digi" : "bg-amber-500/10 text-amber-600 dark:text-amber-400")}>
                    {ep.authLabel}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="text-[11px] text-muted-foreground pt-3">
            سند کامل ماشین‌خوان: <button className="text-digi font-bold" onClick={() => window.open("/api/openapi", "_blank")}>/api/openapi</button> · اندیس پلتفرم: <button className="text-digi font-bold" onClick={() => window.open("/api/v1", "_blank")}>/api/v1</button>
          </p>
        </SectionCard>
      )}

      {/* ===== OAuth2/JWT docs ===== */}
      {tab === "auth" && (
        <SectionCard title="احراز هویت OAuth2 / JWT">
          <div className="space-y-4 text-xs leading-relaxed">
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-border p-3">
                <p className="font-bold flex items-center gap-1.5 mb-1"><ShieldCheck className="w-4 h-4 text-digi" /> Password Grant</p>
                <p className="text-muted-foreground">ورود با شماره موبایل و رمز → صدور توکن (الگوی OAuth2 برای اپ‌های اولویت‌دار)</p>
              </div>
              <div className="rounded-xl border border-border p-3">
                <p className="font-bold flex items-center gap-1.5 mb-1"><Lock className="w-4 h-4 text-amber-500" /> Access Token</p>
                <p className="text-muted-foreground">JWT امضاشده HS256 — عمر ۱۵ دقیقه — هدر <code dir="ltr" className="font-mono">Authorization: Bearer</code></p>
              </div>
              <div className="rounded-xl border border-border p-3">
                <p className="font-bold flex items-center gap-1.5 mb-1"><Layers className="w-4 h-4 text-emerald-500" /> Refresh Rotation</p>
                <p className="text-muted-foreground">عمر ۳۰ روز — با هر تمدید باطل و جدید صادر می‌شود؛ استفاده مجدد = خروج اجباری همه نشست‌ها</p>
              </div>
            </div>
            <div>
              <p className="font-bold mb-2">۱) دریافت توکن:</p>
              <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto leading-5">{`curl -X POST /api/auth \\
  -H "Content-Type: application/json" \\
  -d '{"mode":"login","phone":"<شماره-موبایل>","password":"<رمز-عبور>"}'

# پاسخ:
# { "user": {...},
#   "accessToken": "eyJhbGciOiJIUzI1NiIs...",
#   "refreshToken": "dgr_a1b2c3...",
#   "tokenType": "Bearer", "expiresIn": 900 }`}</pre>
            </div>
            <div>
              <p className="font-bold mb-2">۲) فراخوانی API محافظت‌شده:</p>
              <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto leading-5">{`curl /api/admin/stats \\
  -H "Authorization: Bearer <accessToken>"`}</pre>
            </div>
            <div>
              <p className="font-bold mb-2">۳) تمدید توکن (چرخش):</p>
              <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto leading-5">{`curl -X POST /api/auth/refresh \\
  -H "Content-Type: application/json" \\
  -d '{"refreshToken":"dgr_a1b2c3..."}'
# خروج: { accessToken, refreshToken } — توکن قبلی باطل شد`}</pre>
            </div>
            <p className="text-muted-foreground">
              🔒 هدرهای قدیمی <code dir="ltr" className="font-mono">x-admin-id</code> و <code dir="ltr" className="font-mono">x-seller-user-id</code> در Production
              <b> کاملاً غیرفعال‌اند</b> و فقط در Development پذیرفته می‌شوند — احراز هویت منحصراً از طریق
              <code dir="ltr" className="font-mono"> Authorization: Bearer</code> انجام می‌شود. محدودیت نرخ: ورود ۱۰ درخواست/دقیقه با پاسخ <code dir="ltr" className="font-mono">429 RATE_LIMITED</code>.
            </p>
          </div>
        </SectionCard>
      )}

      {/* ===== Realtime + Webhook docs ===== */}
      {tab === "realtime" && (
        <SectionCard title="WebSocket زنده و Webhook رویدادها">
          <div className="space-y-4 text-xs leading-relaxed">
            <div>
              <p className="font-bold flex items-center gap-1.5 mb-2"><Radio className="w-4 h-4 text-emerald-500" /> WebSocket (socket.io) — چت، اعلان‌ها و داشبورد زنده</p>
              <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto leading-5">{`import { io } from "socket.io-client";

const socket = io("/?XTransformPort=3003", {
  auth: { token: "<accessToken>" },   // JWT handshake
  transports: ["websocket"],
});

socket.on("notification:new", (n) => console.log("اعلان جدید:", n));
socket.on("chat:message", ({ conversationId, message }) => { /* پیام زنده چت */ });
socket.on("order:created", (o) => { /* فقط روم مدیران */ });`}</pre>
              <p className="text-muted-foreground mt-1.5">
                روم‌ها: <code dir="ltr" className="font-mono">user:{`{id}`}</code> برای هر کاربر (اعلان/چت/وضعیت سفارش) و <code dir="ltr" className="font-mono">admins</code> برای رویدادهای مدیریت.
                اتصال در دسترس نبود؟ کلاینت به‌صورت خودکار به SSE و poll برمی‌گردد.
              </p>
            </div>
            <div>
              <p className="font-bold flex items-center gap-1.5 mb-2"><Webhook className="w-4 h-4 text-digi" /> Webhook — تحویل رویداد به سرور شما</p>
              <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto leading-5">{`# هر رویداد به URL ثبت‌شده POST می‌شود:
POST https://your-server.com/webhook
X-DigiStore-Event: order.placed
X-DigiStore-Signature: t=1695...,v1=hex_hmac_sha256
Content-Type: application/json

{ "id": "evt_...", "event": "order.placed",
  "createdAt": "2026-09-23T...",
  "data": { "orderId": "...", "payable": 12500000 } }`}</pre>
              <p className="text-muted-foreground mt-1.5">مدیریت endpointها و لاگ تحویل در ماژول <b>وب‌هوک‌ها</b>؛ تحویل ناموفق تا ۵ بار با backoff نمایی تلاش می‌شود.</p>
            </div>
          </div>
        </SectionCard>
      )}

      {/* create key dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>کلید API جدید</DialogTitle>
          </DialogHeader>
          {newKey ? (
            <div className="space-y-3">
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold">✓ کلید ساخته شد — همین حالا کپی کنید (فقط یک بار نمایش کامل داده می‌شود):</p>
              <div className="flex items-center gap-2 rounded-lg bg-muted/70 p-2.5">
                <code dir="ltr" className="font-mono text-[11px] break-all flex-1">{newKey}</code>
                <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px] shrink-0" onClick={() => copyText(newKey, "کلید API")}>
                  <Copy className="w-3 h-3" /> کپی
                </Button>
              </div>
              <Button className="w-full" onClick={() => setDialogOpen(false)}>تمام</Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>نام کلید</Label>
                <Input value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="مثلاً: نرم‌افزار انبار" />
              </div>
              <div className="space-y-2">
                <Label>سطح دسترسی</Label>
                <div className="flex gap-2">
                  {(["read", "write"] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setKeyScopes((s) => (s.includes(sc) ? s.filter((x) => x !== sc) : [...s, sc]))}
                      className={cn("px-3 py-1.5 rounded-lg text-xs font-bold font-mono border transition-colors", keyScopes.includes(sc) ? "bg-digi/10 border-digi/40 text-digi" : "bg-background border-border text-muted-foreground")}
                      dir="ltr"
                    >
                      {keyScopes.includes(sc) ? "✓ " : ""}{sc}
                    </button>
                  ))}
                </div>
              </div>
              <Button onClick={createKey} disabled={saving} className="w-full gap-1.5">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} ساخت کلید
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
