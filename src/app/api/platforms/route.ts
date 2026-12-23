import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { verifyNeteaseCookie } from "@/lib/netease";
import { checkQqSession, verifyQqCookie } from "@/lib/qqmusic";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const accounts = await prisma.platformAccount.findMany({
    where: { userId: user.id },
    select: { platform: true, nickname: true, externalUid: true, updatedAt: true },
  });
  return NextResponse.json({ items: accounts });
}

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录后绑定平台账号" }, { status: 401 });

  try {
    const body = (await request.json()) as { platform?: string; cookie?: string };
    const platform = body.platform === "qq" ? "qq" : body.platform === "netease" ? "netease" : null;
    const cookie = (body.cookie || "").trim();

    if (!platform || !cookie) {
      return NextResponse.json({ message: "请选择平台并填入有效 Cookie" }, { status: 400 });
    }

    console.log("[Platform:ManualCookie] 开始校验手动 Cookie", {
      userId: user.id,
      platform,
      cookieLength: cookie.length,
    });
    let verified: { uid: string; nickname: string } | null = null;
    if (platform === "netease") {
      verified = await verifyNeteaseCookie(cookie);
      if (!verified) {
        console.warn("[Platform:ManualCookie] 网易云 Cookie 校验失败", { userId: user.id });
        return NextResponse.json(
          { message: "网易云 Cookie 无效或已过期，请确认包含 MUSIC_U 字段" },
          { status: 400 }
        );
      }
    } else {
      verified = verifyQqCookie(cookie);
      if (!verified) {
        console.warn("[Platform:ManualCookie] QQ 音乐 Cookie 校验失败", { userId: user.id });
        return NextResponse.json(
          { message: "QQ 音乐 Cookie 格式无效，请确认包含 uin 与 qqmusic_key/qm_keyst" },
          { status: 400 }
        );
      }
      const state = await checkQqSession(cookie);
      if (state === "invalid") {
        return NextResponse.json({ message: "QQ 音乐登录校验未通过，请重新扫码绑定" }, { status: 400 });
      }
      if (state === "unknown") {
        return NextResponse.json({ message: "暂时无法验证 QQ 音乐登录，请稍后重试" }, { status: 503 });
      }
    }

    const saved = await prisma.platformAccount.upsert({
      where: { userId_platform: { userId: user.id, platform } },
      update: {
        cookie,
        externalUid: verified.uid,
        nickname: verified.nickname,
      },
      create: {
        userId: user.id,
        platform,
        cookie,
        externalUid: verified.uid,
        nickname: verified.nickname,
      },
      select: { platform: true, nickname: true, externalUid: true, updatedAt: true },
    });

    console.log("[Platform:ManualCookie] 手动 Cookie 保存成功", {
      userId: user.id,
      platform,
      nickname: saved.nickname,
      externalUid: saved.externalUid,
    });
    libraryChanged(user.id);
    return NextResponse.json({ item: saved }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/platforms] error:", err);
    return NextResponse.json({ message: "绑定失败，请稍后重试" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录" }, { status: 401 });

  const platform = (request.nextUrl.searchParams.get("platform") || "").trim();
  if (platform !== "netease" && platform !== "qq") {
    return NextResponse.json({ message: "无效音乐平台" }, { status: 400 });
  }
  const version = request.nextUrl.searchParams.get("updatedAt");
  const updatedAt = version === null ? undefined : new Date(version);
  if (updatedAt && !Number.isFinite(updatedAt.getTime())) {
    return NextResponse.json({ message: "无效的平台绑定时间" }, { status: 400 });
  }

  // 若确认框带有绑定时间，只解除当时的绑定，避免误删其他页面刚更新的账号。
  const deleted = await prisma.platformAccount.deleteMany({
    where: { userId: user.id, platform, updatedAt },
  });
  if (updatedAt && !deleted.count) {
    return NextResponse.json({ message: "平台绑定已变更，请关闭确认框并检查最新状态" }, { status: 409 });
  }
  if (deleted.count) libraryChanged(user.id);
  return NextResponse.json({ ok: true });
}
