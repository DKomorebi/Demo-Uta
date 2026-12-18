import test from "node:test";
import assert from "node:assert/strict";
import { createCodeStore, normalizeEmail, passwordError } from "../src/lib/email-code.ts";

process.env.JWT_SECRET = "local-test-secret";
const email = "name@example.org";

test("邮箱规范化和确认密码校验", () => {
  assert.equal(normalizeEmail(" Name@EXAMPLE.ORG "), email);
  assert.equal(normalizeEmail("a@a.com,b@b.com"), "");
  assert.equal(normalizeEmail("invalid"), "");
  assert.ok(passwordError("abcdef","abcdeg"));
  assert.ok(passwordError("abc","abc"));
  assert.equal(passwordError("123456","123456"), "");
});

test("验证码与邮箱和用途绑定，只能用一次，10 分钟过期", async () => {
  let now = 0, code;
  const store = createCodeStore(() => now);
  const capture = async value => { code = value; };
  assert.ok(await store.issue(email, "register", capture));
  assert.match(code,/^\d{6}$/);
  assert.equal(store.consume("other@example.org","register",code),false);
  assert.equal(store.consume(email,"reset",code),false);
  assert.ok(store.consume(email,"register",code));
  assert.equal(store.consume(email,"register",code),false);
  assert.equal(await store.issue(email,"register",capture),false);
  now += 60000;
  await store.issue(email,"reset",capture);
  now += 600000;
  assert.equal(store.consume(email,"reset",code),false);
});

test("输错五次或投递失败后作废", async () => {
  let now = 0, code;
  const store = createCodeStore(() => now);
  await store.issue(email,"reset",async value => { code = value; });
  for(let i=0;i<5;i++) assert.equal(store.consume(email,"reset",code==="000000"?"000001":"000000"),false);
  assert.equal(store.consume(email,"reset",code),false);
  now += 60000;
  await assert.rejects(store.issue(email,"reset",async value => { code = value; throw Error("SMTP"); }));
  assert.equal(store.consume(email,"reset",code),false);
});
