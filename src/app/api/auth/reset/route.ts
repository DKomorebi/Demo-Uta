import { hashPassword } from "@/lib/auth";
import { emailCodes, normalizeEmail, passwordError } from "@/lib/email-code";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const error = passwordError(body?.password, body?.confirmPassword);
  if (!email || error) return Response.json({ message: error || "请输入有效邮箱" }, { status: 400 });
  const invalid = () => Response.json({ message: "验证码无效或已过期" }, { status: 400 });
  if (!emailCodes.consume(email, "reset", body.code)) return invalid();
  const passwordHash = await hashPassword(body.password);
  const result = await prisma.user.updateMany({ where: { email }, data: { passwordHash } });
  return result.count === 1 ? Response.json({ ok: true }) : invalid();
}
