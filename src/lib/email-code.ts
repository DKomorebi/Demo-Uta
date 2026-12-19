import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

type Purpose = "register" | "reset";
type Challenge = { digest: Buffer; expires: number; attempts: number };
const minute = 60_000;

export function normalizeEmail(raw: unknown) {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return email.length <= 254 && /^[a-z0-9_+.-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) ? email : "";
}

export function passwordError(password: unknown, confirm: unknown) {
  if (typeof password !== "string" || password.length < 6) return "密码至少 6 位";
  if (Buffer.byteLength(password) > 72) return "密码不能超过 72 字节";
  return password !== confirm ? "两次输入的密码不一致" : "";
}

// 本项目的单进程服务在不同路由间共享验证码。进程重启时未使用的验证码作废。
export function createCodeStore(now = Date.now) {
  const codes = new Map<string, Challenge>();
  const sends = new Map<string, number[]>();
  const digest = (key: string, code: string) => {
    const secret = process.env.JWT_SECRET?.trim();
    if (!secret) throw new Error("Missing JWT_SECRET");
    return createHmac("sha256", secret).update("email-code:" + key + ":" + code).digest();
  };
  return {
    async issue(email: string, purpose: Purpose, deliver: (code: string) => Promise<void | false>) {
      const time = now();
      for (const [key, entry] of codes) if (entry.expires <= time) codes.delete(key);
      for (const [key, times] of sends) {
        const live = times.filter(t => time - t < 60 * minute);
        if (live.length) sends.set(key, live);
        else sends.delete(key);
      }
      const key = purpose + ":" + email;
      const recent = sends.get(key) ?? [];
      const all = sends.get("*") ?? [];
      if (recent.length >= 5 || (recent.length && time - recent[recent.length - 1] < minute) ||
          all.filter(t => time - t < minute).length >= 30) return false;
      const code = randomInt(1_000_000).toString().padStart(6, "0");
      const challenge = { digest: digest(key, code), expires: time + 10 * minute, attempts: 5 };
      sends.set(key, [...recent, time]);
      sends.set("*", [...all, time]);
      codes.set(key, challenge);
      // 邮件可能延迟返回。投递失败时只撤销本次验证码，保留期间新签发的验证码。
      try {
        if (await deliver(code) === false && codes.get(key) === challenge) codes.delete(key);
        return true;
      } catch (error) {
        if (codes.get(key) === challenge) codes.delete(key);
        throw error;
      }
    },
    consume(email: string, purpose: Purpose, code: unknown) {
      const key = purpose + ":" + email;
      const entry = codes.get(key);
      if (!entry || entry.expires <= now() || typeof code !== "string" || !/^\d{6}$/.test(code)) return false;
      const valid = timingSafeEqual(entry.digest, digest(key, code));
      if (valid || --entry.attempts <= 0) codes.delete(key);
      return valid;
    },
  };
}

const state = globalThis as typeof globalThis & { utaEmailCodes?: ReturnType<typeof createCodeStore> };
export const emailCodes = state.utaEmailCodes ??= createCodeStore();
