import { writeFileSync } from "node:fs";
import { releases, unreleased } from "../src/content/changelog.ts";

const lines = ["# Demo-Uta 更新记录", "", "<!-- 由 npm run changelog 生成，请编辑 src/content/changelog.ts -->"];
function section(title, changes) {
  lines.push("", "## " + title);
  for (const [group, items] of Object.entries(changes)) {
    if (items.length) lines.push("", "### " + group, "", ...items.map(item => "- " + item));
  }
}
if (Object.values(unreleased).some(items => items.length)) section("尚未发布", unreleased);
for (const release of releases) {
  section(`v${release.version} · ${release.title}（${release.date}）`, release.changes);
}
writeFileSync("CHANGELOG.md", lines.join("\n") + "\n");
