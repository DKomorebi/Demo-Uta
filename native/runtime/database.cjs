// 在 Windows 和 Android 共用同一份 Prisma 模型。移动端没有桌面版的原生查询引擎。
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("../../build/app/orm/index.js");
const initSql = require("../../build/tooling/sqljs/package/dist/sql-wasm.js");

const info = { provider: "sqlite", adapterName: "demo-uta-sqlite" };

async function connect() {
  const SQL = UTA_HOSTED ? null : await initSql({ wasmBinary: fs.readFileSync("sql-wasm.wasm") });
  const file = path.join(process.env.UTA_HOME, "library.sqlite");
  const fresh = !fs.existsSync(file);
  const db = UTA_HOSTED ? new (require("node:sqlite").DatabaseSync)(file) :
    new SQL.Database(fresh ? undefined : fs.readFileSync(file));
  const exec = sql => UTA_HOSTED ? db.exec(sql) : db.run(sql);
  const persist = () => {
    if (UTA_HOSTED) return;
    const bytes = db.export();
    exec("PRAGMA foreign_keys = ON");
    fs.writeFileSync(file + ".tmp", bytes, { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  };
  if (fresh) {
    exec(fs.readFileSync("schema.sql", "utf8"));
    persist();
  }
  exec("PRAGMA foreign_keys = ON");

  let queue = Promise.resolve();
  async function acquire() {
    let unlock;
    const previous = queue;
    queue = new Promise(resolve => { unlock = resolve; });
    await previous;
    return unlock;
  }
  const run = ({ sql, args }, write) => {
    const stmt = db.prepare(sql);
    let result;
    try {
      const values = args.map(value => value instanceof Date ? value.toISOString()
        : typeof value === "bigint" || typeof value === "boolean" ? Number(value) : value);
      let rows = [], columnNames;
      if (UTA_HOSTED) {
        stmt.setReturnArrays(true);
        rows = stmt.all(...values);
        columnNames = stmt.columns().map(c => c.name);
      } else {
        stmt.bind(values);
        while (stmt.step()) rows.push(stmt.get());
        columnNames = stmt.getColumnNames();
      }
      // 此项目的 SQLite 表只有整数、字符串及日期列。
      const columnTypes = columnNames.map((name, i) => {
        if (/^(createdAt|updatedAt|addedAt|playedAt)$/.test(name)) return 10;
        return typeof rows.find(row => row[i] != null)?.[i] === "number" ? 0 : 7;
      });
      result = { rows, columnNames, columnTypes };
    } finally { if (!UTA_HOSTED) stmt.free(); }
    const changes = UTA_HOSTED ? db.prepare("SELECT changes() AS n").get().n : db.getRowsModified();
    if (write && !/^\s*SELECT\b/i.test(sql)) persist();
    return { result, changes };
  };
  const query = async (q, raw) => {
    const release = await acquire();
    try { return run(q, true)[raw ? "result" : "changes"]; }
    finally { release(); }
  };
  return {
    ...info,
    queryRaw: q => query(q, true),
    executeRaw: q => query(q, false),
    async startTransaction() {
      const release = await acquire();
      try { exec("BEGIN"); } catch (err) { release(); throw err; }
      return {
        ...info, options: { usePhantomQuery: true },
        async queryRaw(q) { return run(q, false).result; },
        async executeRaw(q) { return run(q, false).changes; },
        async commit() {
          try { exec("COMMIT"); persist(); } finally { release(); }
        },
        async rollback() {
          try { exec("ROLLBACK"); } finally { release(); }
        },
      };
    },
    async dispose() { db.close(); },
  };
}

exports.prisma = new PrismaClient({ adapter: { ...info, connect } });
