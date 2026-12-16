import { libraryChanged } from "@/lib/library-updates";
import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { getCurrentUser } from "@/lib/auth";
import { checkNeteaseQrStatus, createNeteaseQrKey, verifyNeteaseCookie } from "@/lib/netease";
import { prisma } from "@/lib/prisma";

interface NeteaseQrSession {
  userId: number;
  cookie: string;
  createdAt: number;
}

const globalForNeQr = globalThis as unknown as { __neteaseQrStore?: Map<string, NeteaseQrSession> };
const qrSessionStore = globalForNeQr.__neteaseQrStore ?? new Map<string, NeteaseQrSession>();
if (!globalForNeQr.__neteaseQrStore) globalForNeQr.__neteaseQrStore = qrSessionStore;

/** GET: 生成网易云登录二维码 unikey、扫码链接与 Base64 二维码图片；带 ?key=xxx 时轮询扫码状态并自动提取 Cookie 存库 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "请先登录本系统账号" }, { status: 401 });

  const key = (request.nextUrl.searchParams.get("key") || "").trim();

  try {
    if (!key) {
      for (const [id, value] of qrSessionStore) {
        if (Date.now() - value.createdAt > 300000) qrSessionStore.delete(id);
      }
      console.log("[Netease:QrLogin] 请求生成登录二维码", { userId: user.id });
      const created = await createNeteaseQrKey();
      if (!created) {
        console.warn("[Netease:QrLogin] 生成二维码 key 失败");
        return NextResponse.json({ message: "无法生成网易云登录二维码" }, { status: 502 });
      }
      qrSessionStore.set(created.unikey, { userId: user.id, cookie: created.sessionCookie, createdAt: Date.now() });
      const qrUrl = `https://music.163.com/login?codekey=${encodeURIComponent(created.unikey)}`;
      const qrImage = await QRCode.toDataURL(qrUrl, {
        width: 220,
        margin: 2,
        color: { dark: "#111622", light: "#ffffff" },
      });
      console.log("[Netease:QrLogin] 二维码生成成功", { keyPrefix: created.unikey.slice(0, 8) });
      return NextResponse.json({ key: created.unikey, qrUrl, qrImage });
    }

    const entry = qrSessionStore.get(key);
    if (!entry || entry.userId !== user.id || Date.now() - entry.createdAt > 300000) {
      return NextResponse.json({ code: 800, message: "二维码已失效，请刷新" });
    }
    const status = await checkNeteaseQrStatus(key, entry.cookie);
    entry.cookie = status.sessionCookie;

    console.log("[Netease:QrLogin] 轮询扫码状态", {
      keyPrefix: key.slice(0, 8),
      code: status.code,
      message: status.message,
      hasCookie: Boolean(status.cookie),
    });
    if (status.code === 800) {
      qrSessionStore.delete(key);
    }
    if (status.code === 803) {
      qrSessionStore.delete(key);
      const verified = await verifyNeteaseCookie(status.cookie);
      if (!verified) return NextResponse.json({ code: 502, message: "网易云登录未通过验证，请刷新二维码重试" }, { status: 502 });
      const saved = await prisma.platformAccount.upsert({
        where: { userId_platform: { userId: user.id, platform: "netease" } },
        update: {
          cookie: status.cookie,
          externalUid: verified.uid,
          nickname: verified.nickname,
        },
        create: {
          userId: user.id,
          platform: "netease",
          cookie: status.cookie,
          externalUid: verified.uid,
          nickname: verified.nickname,
        },
        select: { platform: true, nickname: true, externalUid: true, updatedAt: true },
      });
      console.log("[Netease:QrLogin] 扫码授权成功并保存 Cookie", {
        userId: user.id,
        nickname: saved.nickname,
        externalUid: saved.externalUid,
      });
      libraryChanged(user.id);
      return NextResponse.json({ code: 803, message: "授权成功，已自动保存 Cookie", item: saved });
    }

    return NextResponse.json({ code: status.code, message: status.message });
  } catch (err) {
    console.error("[GET /api/platforms/netease/qr] error:", err);
    return NextResponse.json({ message: "二维码服务异常" }, { status: 500 });
  }
}
