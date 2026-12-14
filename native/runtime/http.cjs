const { AsyncLocalStorage } = require("node:async_hooks");
const context = new AsyncLocalStorage();
exports.NextResponse = Response;
exports.headers = async () => context.getStore().headers;
exports.cookies = async () => context.getStore();
exports.route = async (request, action, params) => {
  const changes = [];
  const jar = {
    headers: request.headers,
    get(name) {
      const pair = (request.headers.get("cookie") || "").split(/;\s*/).find(s => s.startsWith(name + "="));
      return pair && { value: pair.slice(name.length + 1) };
    },
    set(name, value, options) {
      changes.push(name + "=" + value + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + options.maxAge + (UTA_HOSTED ? "; Secure" : ""));
    },
  };
  const response = await context.run(jar, () => action(request, { params: Promise.resolve(params) }));
  for (const value of changes) response.headers.append("Set-Cookie", value);
  return response;
};
