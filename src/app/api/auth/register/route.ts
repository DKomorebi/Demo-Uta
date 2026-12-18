import { NextRequest, NextResponse } from "next/server";
import { hashPassword, setSessionCookie, signSessionToken } from "@/lib/auth";
import { emailCodes, normalizeEmail, passwordError } from "@/lib/email-code";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  if (!process.env.JWT_SECRET?.trim()) {
    return NextResponse.json({ message: "登录服务尚未配置" }, { status: 503 });
  }
  try {
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === "string" ? body.username.trim() : "";
    const email = normalizeEmail(body?.email);
    const error = passwordError(body?.password, body?.confirmPassword);
    if (username.length < 2 || username.length > 24 || username.includes("@")) {
      return NextResponse.json({ message: "用户名需为 2 至 24 个字符，不能含 @" }, { status: 400 });
    }
    if (!email || error) return NextResponse.json({ message: error || "请输入有效邮箱" }, { status: 400 });
    const exists = await prisma.user.findFirst({ where: { username }, select: { id: true } });
    if (exists) {
      return NextResponse.json({ message: "该用户名已被注册" }, { status: 409 });
    }
    if (!emailCodes.consume(email, "register", body.code)) {
      return NextResponse.json({ message: "验证码无效或已过期" }, { status: 400 });
    }
    const passwordHash = await hashPassword(body.password);
    const user = await prisma.user.create({
      data: { username, email, passwordHash },
      select: { id: true, username: true, email: true, createdAt: true },
    });

    const token = await signSessionToken({ userId: user.id, username: user.username, passwordHash });
    await setSessionCookie(token);

    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    console.error("[/api/auth/register] error:", err);
    return NextResponse.json({ message: "注册失败，请稍后重试" }, { status: 500 });
  }
}
