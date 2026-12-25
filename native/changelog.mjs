import { readFileSync, writeFileSync } from "node:fs";
import { releases, unreleased } from "../src/content/changelog.ts";

const lines = ["# Demo-Uta 更新记录", "", "<!-- 由 npm run changelog 生成，请编辑 src/content/changelog.ts -->"];
function section(title, changes) {
  lines.push("", "## " + title);
  for (const [group, items] of Object.entries(changes)) {
    if (items.length) lines.push("", "### " + group, "", ...items.map(item => "- " + item));
  }
}
const [mode, target] = process.argv.slice(2);
const notes = mode === "--notes";
if (!notes && Object.values(unreleased).some(items => items.length)) section("尚未发布", unreleased);
const selected = notes ? releases.filter(item => item.version === target) : releases;
if (!selected.length) throw Error("没有对应版本的更新记录");
for (const release of selected) {
  section(`v${release.version} · ${release.title}（${release.date}）`, release.changes);
}
const markdown = lines.join("\n") + "\n";
if (notes) {
  console.log(lines.slice(4).join("\n"));
} else if (mode === "--check") {
  if (readFileSync("CHANGELOG.md", "utf8").replaceAll("\r\n", "\n") !== markdown) {
    throw Error("请运行 npm run changelog 同步更新记录");
  }
} else if (!mode) {
  writeFileSync("CHANGELOG.md", markdown);
} else {
  throw Error("未知日志命令");
}
