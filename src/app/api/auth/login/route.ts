import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, signSessionToken, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { account?: string; password?: string };
    const account = (body.account || "").trim();
    const password = body.password || "";

    if (!account || !password) {
      console.warn("[Auth:Login] 缺少账号或密码");
      return NextResponse.json({ message: "请输入账号与密码" }, { status: 400 });
    }

    console.log("[Auth:Login] 发起本系统登录", { account });
    const user = await prisma.user.findFirst({
      where: {
        OR: [{ username: account }, { email: account.toLowerCase() }],
      },
    });

    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      console.warn("[Auth:Login] 登录失败：账号或密码错误", { account });
      return NextResponse.json({ message: "账号或密码不正确" }, { status: 401 });
    }

    const token = await signSessionToken({ userId: user.id, username: user.username });
    await setSessionCookie(token);
    console.log("[Auth:Login] 登录成功", { userId: user.id, username: user.username });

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
