import { createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { prisma } from "./prisma";

export const SESSION_COOKIE_NAME = "utabi_session";

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret) throw new Error("请配置 JWT_SECRET");
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hashed: string): Promise<boolean> {
  return bcrypt.compare(plain, hashed);
}

// 用密码哈希派生会话版本，改密后旧令牌失效，令牌中也无需保存密码哈希。
function sessionVersion(hash: string) {
  return createHmac("sha256", getSecretKey()).update("session:" + hash).digest("base64url");
}

export async function signSessionToken(payload: { userId: number; username: string; passwordHash: string }): Promise<string> {
  return new SignJWT({ sub: String(payload.userId), username: payload.username, version: sessionVersion(payload.passwordHash) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("14d")
    .sign(getSecretKey());
}

export async function setSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function validUsername(name: string) {
  return name.length >= 2 && name.length <= 24 && !name.includes("@");
}

export async function getSessionUser() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const { payload } = await jwtVerify(token, getSecretKey());
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) return null;

    // 其他标签页可能已切换账号。请求指定的用户必须与已验证的会话一致。
    const expected = (await headers()).get("x-uta-user");
    if (expected && expected !== String(userId)) return null;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, email: true, createdAt: true, passwordHash: true },
    });
    if (!user || payload.version !== sessionVersion(user.passwordHash)) return null;
    return user;
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const user = await getSessionUser();
  if (!user) return null;
  const { id, username, email, createdAt } = user;
  return { id, username, email, createdAt };
}
