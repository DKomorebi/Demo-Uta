import { libraryChanged } from "@/lib/library-updates";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { checkQqQrStatus, checkQqSession, createQqQrSession } from "@/lib/qqmusic";
import { prisma } from "@/lib/prisma";

interface QrSessionEntry {
  qrsig: string;
  createdAt: number;
}

const globalForQqQr = globalThis as unknown as { __qqQrStore?: Map<string, QrSessionEntry> };
const qrStore = globalForQqQr.__qqQrStore ?? new Map<string, QrSessionEntry>();
if (!globalForQqQr.__qqQrStore) globalForQqQr.__qqQrStore = qrStore;

function pruneExpiredSessions() {
  const now = Date.now();
  for (const [id, entry] of qrStore.entries()) {
    if (now - entry.createdAt > 10 * 60 * 1000) qrStore.delete(id);
  }
}

/** 未传 sessionId 时生成 QQ 音乐二维码，传入时查询扫码状态并在授权后保存会话。 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  pruneExpiredSessions();
  const sessionId = (request.nextUrl.searchParams.get("sessionId") || "").trim();

  try {
    if (!sessionId) {
      console.log("[QQ:QrLogin] 请求生成 QQ 音乐扫码二维码", { userId: user.id });
      const created = await createQqQrSession();
      if (!created) {
        console.warn("[QQ:QrLogin] 生成 QQ 二维码失败");
        return NextResponse.json({ message: "获取 QQ 二维码失败" }, { status: 502 });
      }
      const id = crypto.randomBytes(12).toString("hex");
      qrStore.set(id, { qrsig: created.qrsig, createdAt: Date.now() });
      console.log("[QQ:QrLogin] QQ 二维码生成成功", { sessionPrefix: id.slice(0, 8) });
      return NextResponse.json({ sessionId: id, qrImage: created.qrImage });
    }

    const entry = qrStore.get(sessionId);
    if (!entry) {
      console.warn("[QQ:QrLogin] 会话不存在或已过期", { sessionPrefix: sessionId.slice(0, 8) });
      return NextResponse.json({ code: 800, message: "二维码已过期，请刷新" });
    }

    const status = await checkQqQrStatus(entry.qrsig);
    console.log("[QQ:QrLogin] 轮询扫码状态", {
      sessionPrefix: sessionId.slice(0, 8),
      code: status.code,
      message: status.message,
      hasCookie: Boolean(status.cookie),
    });
    if (status.code === 800 || status.code === 804) {
      qrStore.delete(sessionId);
    }

    if (status.code === 803 && status.cookie) {
      qrStore.delete(sessionId);
      const state = await checkQqSession(status.cookie);
      if (state !== "valid") {
        const message = state === "invalid" ? "QQ 音乐登录校验未通过，请重新扫码" : "暂时无法验证 QQ 音乐登录，请稍后重试";
        return NextResponse.json({ code: 804, message });
      }
      const saved = await prisma.platformAccount.upsert({
        where: { userId_platform: { userId: user.id, platform: "qq" } },
        update: {
          cookie: status.cookie,
          externalUid: status.uid || "",
          nickname: status.nickname || "QQ音乐用户",
        },
        create: {
          userId: user.id,
          platform: "qq",
          cookie: status.cookie,
          externalUid: status.uid || "",
          nickname: status.nickname || "QQ音乐用户",
        },
        select: { platform: true, nickname: true, externalUid: true, updatedAt: true },
      });
      console.log("[QQ:QrLogin] 扫码授权成功并保存 Cookie", {
        userId: user.id,
        nickname: saved.nickname,
        externalUid: saved.externalUid,
      });
      libraryChanged(user.id);
      return NextResponse.json({ code: 803, message: "已登录并保存 Cookie", item: saved });
    }

    return NextResponse.json({ code: status.code, message: status.message });
  } catch (err) {
    console.error("[GET /api/platforms/qq/qr] error:", err);
    return NextResponse.json({ message: "QQ 扫码服务异常" }, { status: 500 });
  }
}
