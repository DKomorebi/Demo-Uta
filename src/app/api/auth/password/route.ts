import { getSessionUser, hashPassword, setSessionCookie, signSessionToken, verifyPassword } from "@/lib/auth";
import { passwordError } from "@/lib/email-code";
import { libraryChanged } from "@/lib/library-updates";
import { prisma } from "@/lib/prisma";

const attempts = new Map<number, { count: number; expires: number }>();

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ message: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const error = passwordError(body?.newPassword, body?.confirmPassword);
  if (error || typeof body?.currentPassword !== "string" || !body.currentPassword) {
    return Response.json({ message: error || "请输入当前密码" }, { status: 400 });
  }

  const now = Date.now();
  for (const [id, entry] of attempts) {
    if (entry.expires <= now) attempts.delete(id);
  }
  const entry = attempts.get(user.id) ?? { count: 0, expires: now + 5 * 60_000 };
  if (entry.count >= 5) {
    return Response.json({ message: "尝试次数过多，请稍后再试" }, { status: 429 });
  }
  entry.count++;
  attempts.set(user.id, entry);
  if (!await verifyPassword(body.currentPassword, user.passwordHash)) {
    return Response.json({ message: "当前密码不正确" }, { status: 400 });
  }
  attempts.delete(user.id);
  if (await verifyPassword(body.newPassword, user.passwordHash)) {
    return Response.json({ message: "新密码不能与当前密码相同" }, { status: 400 });
  }

  const passwordHash = await hashPassword(body.newPassword);
  // 避免覆盖校验期间由其他设备重置的密码。
  const updated = await prisma.user.updateMany({
    where: { id: user.id, passwordHash: user.passwordHash },
    data: { passwordHash },
  });
  if (!updated.count) return Response.json({ message: "请重新登录" }, { status: 401 });
  await setSessionCookie(await signSessionToken({ userId: user.id, username: user.username, passwordHash }));
  libraryChanged(user.id);
  return Response.json({ ok: true });
}
