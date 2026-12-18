import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, signSessionToken, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { account?: string; password?: string };
    const account = typeof body?.account === "string" ? body.account.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!account || !password) {
      return NextResponse.json({ message: "请输入账号与密码" }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username: account }, { email: account.toLowerCase() }],
      },
    });

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return NextResponse.json({ message: "账号或密码不正确" }, { status: 401 });
    }

    const token = await signSessionToken({ userId: user.id, username: user.username, passwordHash: user.passwordHash });
    await setSessionCookie(token);

    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt,
      },
    });
  } catch (err) {
    console.error("[/api/auth/login] error:", err);
    return NextResponse.json({ message: "登录失败，请稍后重试" }, { status: 500 });
  }
}
