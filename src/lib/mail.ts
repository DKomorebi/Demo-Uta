import { createTransport } from "nodemailer";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const artId = "vinyl@uta.anistart.cn";
type Purpose = "register" | "reset";

export function verificationMessage(purpose: Purpose, code: string, withArt = true) {
  if (!/^\d{6}$/.test(code)) throw new Error("Invalid verification code");
  const register = purpose === "register";
  const title = register ? "注册验证码" : "重置密码验证码";
  const instruction = register ? "请输入以下验证码，完成注册。" : "请输入以下验证码，设置新密码。";
  const safety = "请勿分享验证码。若非本人操作，请忽略。";
  return {
    subject: "Demo-Uta · " + title,
    text: instruction + "\n\n" + code + "\n\n10 分钟内有效，仅可使用一次。\n" + safety,
    html: `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title></head>
<body style="margin:0;background:#faf8f5;color:#171614;font-family:'Noto Sans','Noto Sans JP','Noto Sans SC','Noto Sans KR',Arial,'PingFang SC','Microsoft YaHei',sans-serif">
<div style="display:none;max-height:0;overflow:hidden">${instruction}验证码 10 分钟内有效。</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#faf8f5">
<tr><td align="center" style="padding:18px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:540px">
<tr><td align="center" style="padding:42px 12px 34px">
  <div style="font-size:30px;font-weight:700;line-height:1.2;letter-spacing:-1.3px;color:#171614"><span style="color:#cf6546">&#9835;&nbsp;</span>Demo-Uta</div>
</td></tr>
${withArt ? `<tr><td align="center" style="padding:12px 0 32px"><img src="cid:${artId}" alt="" width="178" style="display:block;width:178px;max-width:100%;height:auto;border:0"></td></tr>` : ""}
<tr><td align="center" style="padding:0 16px 38px">
  <h1 style="margin:0;font-size:28px;font-weight:700;line-height:1.35;color:#171614">${register ? "验证你的邮箱" : "重置你的密码"}</h1>
  <p style="margin:16px 0 24px;font-size:16px;line-height:1.7;color:#302f2c">${instruction}<br>验证码在 10 分钟内有效。</p>
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
    <td dir="ltr" align="center" bgcolor="#171614" style="border-radius:12px;color:#ffffff;font-size:30px;font-weight:600;line-height:40px;letter-spacing:5px;padding:10px 22px 10px 27px">${code}</td>
  </tr></table>
  <p style="margin:30px 0 0;font-size:13px;line-height:1.7;color:#716f69">${safety}</p>
</td></tr></table></td></tr></table></body></html>`,
  };
}

export function mailer() {
  const { SMTP_HOST: host, SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM: from } = process.env;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !user || !pass || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("Missing SMTP configuration");
  }
  const transport = createTransport({
    host, port, secure: port === 465 || process.env.SMTP_SECURE === "true", requireTLS: true, auth: { user, pass },
    connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
  });
  const name = process.env.SMTP_FROM_NAME?.trim() || "Demo-Uta";
  return async (email: string, purpose: Purpose, code: string) => {
    // 即便部署漏了插画，也不能影响验证码投递。
    const art = await readFile(join(process.cwd(), "assets/mail-vinyl.gif")).catch(() => null);
    await transport.sendMail({
      from: { name, address: from }, to: { name: "", address: email },
      ...verificationMessage(purpose, code, !!art),
      attachments: art ? [{ content: art, contentType: "image/gif", cid: artId, contentDisposition: "inline" }] : [],
    });
  };
}
