import { emailCodes, normalizeEmail } from "@/lib/email-code";
import { mailer } from "@/lib/mail";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = normalizeEmail(body?.email);
  const purpose = body?.purpose;
  if (!email || (purpose !== "register" && purpose !== "reset")) {
    return Response.json({ message: "请输入有效邮箱" }, { status: 400 });
  }
  try {
    const send = mailer();
    const sent = await emailCodes.issue(email, purpose, async code => {
      const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      // 邮箱状态与用途不符时取消投递，仍返回统一提示，避免暴露邮箱是否已注册。
      if (Boolean(user) !== (purpose === "reset")) return false as const;
      await send(email, purpose, code);
    });
    if (!sent) return Response.json({ message: "请求频繁，请稍后再试" }, { status: 429 });
    return Response.json({ message: purpose === "reset" ? "如邮箱已注册，请查收验证码" : "请查收验证码，已注册邮箱请直接登录" });
  } catch {
    return Response.json({ message: "邮件发送失败，请稍后再试" }, { status: 503 });
  }
}
