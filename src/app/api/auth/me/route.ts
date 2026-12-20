import { NextResponse } from "next/server";
import { getCurrentUser, getSessionUser, setSessionCookie, signSessionToken, validUsername } from "@/lib/auth";
import { libraryChanged } from "@/lib/library-updates";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({ user });
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ message: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  if (!validUsername(username)) {
    return Response.json({ message: "用户名需为 2 至 24 个字符，不能含 @" }, { status: 400 });
  }
  const isTaken = async () => {
    const existing = await prisma.user.findUnique({ where: { username }, select: { id: true } });
    return existing && existing.id !== user.id;
  };
  if (await isTaken()) {
    return Response.json({ message: "该用户名已被注册" }, { status: 409 });
  }
  try {
    const updated = await prisma.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { username },
    });
    if (!updated.count) return Response.json({ message: "请重新登录" }, { status: 401 });
  } catch (error) {
    // 两次提交可能同时通过预检查，写入失败后按数据库实际归属判断。
    if (await isTaken()) {
      return Response.json({ message: "该用户名已被注册" }, { status: 409 });
    }
    throw error;
  }
  await setSessionCookie(await signSessionToken({ userId: user.id, username, passwordHash: user.passwordHash }));
  libraryChanged(user.id);
  return Response.json({ ok: true });
}
