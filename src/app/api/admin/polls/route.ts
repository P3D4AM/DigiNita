import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { logRouteError } from "@/lib/logger";

/* ===== مدیریت نظرسنجی‌ها (ادمین) ===== */

function serializePoll(p: any) {
  const options: { id: string; text: string }[] = JSON.parse(p.options);
  const votes: Record<string, number> = JSON.parse(p.votes);
  const total = p.totalVotes;
  return {
    id: p.id,
    productId: p.productId,
    productTitle: p.product?.title || null,
    question: p.question,
    options: options.map((o) => ({
      id: o.id,
      text: o.text,
      votes: votes[o.id] || 0,
      pct: total ? Math.round(((votes[o.id] || 0) / total) * 100) : 0,
    })),
    totalVotes: total,
    active: p.active,
    createdAt: p.createdAt.toISOString(),
  };
}

/** GET → آمار + لیست نظرسنجی‌ها */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const polls = await db.poll.findMany({
      include: { product: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const products = await db.product.findMany({
      select: { id: true, title: true },
      orderBy: { viewed: "desc" },
      take: 60,
    });

    const totalVotes = polls.reduce((s, p) => s + p.totalVotes, 0);
    return NextResponse.json({
      stats: {
        totalPolls: polls.length,
        activePolls: polls.filter((p) => p.active).length,
        totalVotes,
        avgVotes: polls.length ? Math.round(totalVotes / polls.length) : 0,
      },
      polls: polls.map(serializePoll),
      products,
    });
  } catch (e) {
    logRouteError("/api/admin/polls", e);
    return NextResponse.json({ error: "خطا در دریافت نظرسنجی‌ها" }, { status: 500 });
  }
}

/** POST { question, options: string[], productId? } → ایجاد نظرسنجی */
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const { question, options, productId } = await req.json();
    const cleanOptions = (options || [])
      .map((o: string) => String(o).trim())
      .filter(Boolean)
      .slice(0, 6);

    if (!question || String(question).trim().length < 5) {
      return NextResponse.json({ error: "متن سؤال حداقل ۵ کاراکتر باشد" }, { status: 400 });
    }
    if (cleanOptions.length < 2) {
      return NextResponse.json({ error: "حداقل ۲ گزینه لازم است" }, { status: 400 });
    }

    const poll = await db.poll.create({
      data: {
        question: String(question).trim(),
        productId: productId || null,
        options: JSON.stringify(cleanOptions.map((text: string, i: number) => ({ id: `o${i + 1}`, text }))),
        votes: JSON.stringify({}),
      },
      include: { product: { select: { title: true } } },
    });

    return NextResponse.json({ poll: serializePoll(poll) });
  } catch (e) {
    logRouteError("/api/admin/polls", e);
    return NextResponse.json({ error: "خطا در ایجاد نظرسنجی" }, { status: 500 });
  }
}

/** PATCH { id, active? } → فعال/غیرفعال‌سازی */
export async function PATCH(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const { id, active } = await req.json();
    if (!id) return NextResponse.json({ error: "شناسه نظرسنجی الزامی است" }, { status: 400 });
    const poll = await db.poll.update({
      where: { id },
      data: { active: !!active },
      include: { product: { select: { title: true } } },
    });
    return NextResponse.json({ poll: serializePoll(poll) });
  } catch (e) {
    logRouteError("/api/admin/polls", e);
    return NextResponse.json({ error: "خطا در تغییر وضعیت نظرسنجی" }, { status: 500 });
  }
}

/** DELETE ?id= */
export async function DELETE(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه نظرسنجی الزامی است" }, { status: 400 });
    await db.poll.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/polls", e);
    return NextResponse.json({ error: "خطا در حذف نظرسنجی" }, { status: 500 });
  }
}
