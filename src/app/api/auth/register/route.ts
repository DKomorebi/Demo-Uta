import { NextRequest, NextResponse } from "next/server";
import { hashPassword, setSessionCookie, signSessionToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  if (!process.env.JWT_SECRET?.trim()) {
    return NextResponse.json({ message: "登录服务尚未配置" }, { status: 503 });
  }
  try {
    const body = (await request.json()) as {
      username?: string;
      email?: string;
      password?: string;
    };
    const username = (body.username || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";

    if (username.length < 2 || username.length > 24) {
      return NextResponse.json({ message: "用户名需为 2 至 24 位字符" }, { status: 400 });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ message: "请输入有效的邮箱地址" }, { status: 400 });
    }
    if (password.length < 6) {
      return NextResponse.json({ message: "密码长度至少为 6 位" }, { status: 400 });
    }

    console.log("[Auth:Register] 发起账号注册", { username, email });
    const exists = await prisma.user.findFirst({
      where: { OR: [{ username }, { email }] },
    });
    if (exists) {
      const conflictField = exists.username === username ? "用户名" : "邮箱";
      console.warn("[Auth:Register] 注册冲突", { conflictField });
      return NextResponse.json({ message: `该${conflictField}已被注册` }, { status: 409 });
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: { username, email, passwordHash },
      select: { id: true, username: true, email: true, createdAt: true },
    });

    const token = await signSessionToken({ userId: user.id, username: user.username });
    await setSessionCookie(token);
    console.log("[Auth:Register] 注册并登录成功", { userId: user.id, username: user.username });

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    console.error("[/api/auth/register] error:", err);
    return NextResponse.json({ message: "注册失败，请稍后重试" }, { status: 500 });
  }
}
