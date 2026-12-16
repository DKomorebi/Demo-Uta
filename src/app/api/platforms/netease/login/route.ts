import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { loginNeteaseByCellphone, verifyNeteaseCookie } from "@/lib/netease";
import { prisma } from "@/lib/prisma";

/** 代替用户通过手机号+密码向网易云登录并自动提取 Cookie 存入本系统 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录本系统账号" }, { status: 401 });

  try {
    const body = (await request.json()) as { phone?: string; password?: string; countrycode?: string };
    const phone = (body.phone || "").trim();
    const password = body.password || "";
    if (!phone || !password) {
      return NextResponse.json({ message: "请输入手机号与密码" }, { status: 400 });
    }

    const maskedPhone = phone.length >= 7 ? `${phone.slice(0, 3)}****${phone.slice(-4)}` : "***";
    console.log("[Netease:AccountLogin] 开始代登网易云", { userId: user.id, phone: maskedPhone });

    const res = await loginNeteaseByCellphone(phone, password, body.countrycode || "86");
    console.log("[Netease:AccountLogin] 网易云登录接口返回", {
      ok: res.ok,
      hasCookie: Boolean(res.cookie),
      message: res.message,
    });
    if (!res.ok || !res.cookie) {
      return NextResponse.json({ message: res.message || "登录失败" }, { status: 400 });
    }

    const verified = await verifyNeteaseCookie(res.cookie);
    if (!verified) return NextResponse.json({ message: "网易云账号校验失败，请重试或扫码登录" }, { status: 502 });
    const saved = await prisma.platformAccount.upsert({
      where: { userId_platform: { userId: user.id, platform: "netease" } },
      update: {
        cookie: res.cookie,
        externalUid: verified.uid,
        nickname: verified.nickname,
      },
      create: {
        userId: user.id,
        platform: "netease",
        cookie: res.cookie,
        externalUid: verified.uid,
        nickname: verified.nickname,
      },
      select: { platform: true, nickname: true, externalUid: true, updatedAt: true },
    });

    console.log("[Netease:AccountLogin] Cookie 提取并入库成功", {
      userId: user.id,
      nickname: saved.nickname,
      externalUid: saved.externalUid,
    });
    libraryChanged(user.id);
    return NextResponse.json({ ok: true, item: saved });
  } catch (err) {
    console.error("[POST /api/platforms/netease/login] error:", err);
    return NextResponse.json({ message: "登录请求异常，请尝试扫码登录" }, { status: 500 });
  }
}
