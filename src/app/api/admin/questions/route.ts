import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { logRouteError } from "@/lib/logger";

/**
 * /api/admin/questions — Q&A moderation module
 *  GET    (?status=&q=&page=)  list questions with product & user
 *  PATCH  { id, answer }       answer a question
 *  DELETE ?id=                 remove a question
 */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const sp = req.nextUrl.searchParams;
    const status = sp.get("status") || "all"; // all | answered | pending
    const q = sp.get("q")?.trim();
    const page = Math.max(1, Number(sp.get("page") || 1));
    const perPage = 15;

    const where: any = {};
    if (status === "answered") where.answer = { not: null };
    if (status === "pending") where.answer = null;
    if (q) {
      where.OR = [
        { body: { contains: q } },
        { answer: { contains: q } },
        { product: { title: { contains: q } } },
      ];
    }

    const [total, questions] = await Promise.all([
      db.question.count({ where }),
      db.question.findMany({
        where,
        include: {
          user: { select: { name: true, phone: true } },
          product: { select: { id: true, title: true, images: true } },
        },
        orderBy: [{ answer: { sort: "desc" } }, { createdAt: "desc" }],
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);

    const counts = await db.question.groupBy({
      by: ["answer"],
      _count: { _all: true },
    });
    const answeredCount = counts.find((c) => c.answer !== null)?._count._all || 0;

    return Response.json({
      questions: questions.map((x) => ({
        id: x.id,
        body: x.body,
        answer: x.answer,
        answeredAt: x.answeredAt?.toISOString() || null,
        likes: x.likes,
        createdAt: x.createdAt.toISOString(),
        user: { name: x.user.name || "کاربر", phone: x.user.phone },
        product: {
          id: x.product.id,
          title: x.product.title,
          image: JSON.parse(x.product.images)[0] || "",
        },
      })),
      total,
      page,
      pages: Math.ceil(total / perPage),
      stats: { answered: answeredCount, pending: total - answeredCount },
    });
  } catch (e) {
    logRouteError("/api/admin/questions", e);
    return Response.json({ error: "خطا در دریافت پرسش‌ها" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const { id, answer } = await req.json();
    if (!id || !answer?.trim()) {
      return Response.json({ error: "متن پاسخ الزامی است" }, { status: 400 });
    }
    const updated = await db.question.update({
      where: { id },
      data: { answer: answer.trim(), answeredAt: new Date() },
    });
    return Response.json({ question: { id: updated.id, answer: updated.answer } });
  } catch (e) {
    logRouteError("/api/admin/questions", e);
    return Response.json({ error: "پرسش یافت نشد" }, { status: 404 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return Response.json({ error: "شناسه پرسش لازم است" }, { status: 400 });
    await db.question.delete({ where: { id } });
    return Response.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/questions", e);
    return Response.json({ error: "حذف پرسش ناموفق بود" }, { status: 500 });
  }
}
