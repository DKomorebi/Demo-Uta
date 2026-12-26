import { type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { AdjustmentDemo, LoopDemo } from "./PracticeDemo";
import { articles, guides, questions, shortcuts } from "@/content/help";
import { releases, unreleased } from "@/content/changelog";

function Fold({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return <details className="about-fold">
    <summary>
      <span className="min-w-0 flex-1">{title}</span>
      {detail && <span className="max-w-[45%] text-right text-xs text-content/65">{detail}</span>}
      <ChevronDown aria-hidden="true" size={16} className="shrink-0 text-content/55" />
    </summary>
    <div className="about-fold-body">{children}</div>
  </details>;
}

function GuideBody({ index, backgroundSelector }: { index: number; backgroundSelector: ReactNode }) {
  const guide = guides[index];
  return <>
    {guide.demo === "background" && <div className="mb-3">{backgroundSelector}</div>}
    {guide.demo === "loop" && <LoopDemo />}
    {guide.demo === "adjustments" && <AdjustmentDemo />}
    {guide.demo === "lyrics" && (
      <div className="about-demo py-4 text-center text-[var(--accent-lit)]">
        <div className="text-2xl font-semibold" lang="ja"><ruby>海<rt>うみ</rt></ruby>の<ruby>色<rt>いろ</rt></ruby></div>
        <p className="mt-1 text-sm text-content/80">海的颜色</p>
      </div>
    )}
    <p>{guide.text}</p>
    {guide.steps && <ol className="mt-3 list-decimal space-y-2 pl-5 marker:text-[var(--accent-lit)]">
      {guide.steps.map(step => <li key={step}>{step}</li>)}
    </ol>}
  </>;
}

function Changes({ changes }: { changes: typeof unreleased }) {
  return Object.entries(changes).map(([group, items]) => items.length > 0 && (
    <div key={group} className="mt-3">
      <h4 className="mb-1 font-medium text-[var(--accent-lit)]">{group}</h4>
      <ul className="list-disc space-y-1 pl-5">{items.map((item: string) => <li key={item}>{item}</li>)}</ul>
    </div>
  ));
}

export const titles = {
  home: "关于",
  changes: "更新记录",
  help: "使用帮助",
  keys: "快捷键与手势",
  faq: "常见问题",
  resources: "服务与资源说明",
  privacy: "隐私说明",
  licenses: "第三方许可",
};

export type Page = keyof typeof titles;

export interface BuildInfo {
  windowsVersion?: string;
  windowsHistory?: { version: string; changes: string[] }[];
  contributors?: { total: number; avatars: { login: string; avatar: string }[] };
  version: string;
  commit?: string;
  packages: { name: string; version: string; license: string; url: string; text: string }[];
}

export function AboutContent({ page, info, backgroundSelector }: {
  page: Exclude<Page, "home">;
  info?: BuildInfo;
  backgroundSelector: ReactNode;
}) {
  switch (page) {
    case "changes":
      if (info?.windowsHistory) return <div className="about-history">
        {info.windowsHistory.map(entry => <section key={entry.version}>
          <h3>Windows v{entry.version}</h3>
          <ul>{entry.changes.map(text => <li key={text}>{text}</li>)}</ul>
        </section>)}
      </div>;
      return <div className="about-history">
        {Object.values(unreleased).some(items => items.length) && <section>
          <h3>当前构建</h3>
          <small>v{releases[0].version} 之后 · 尚未发布新版本</small>
          <Changes changes={unreleased} />
        </section>}
        {releases.map(release => <section key={release.version}>
          <h3>v{release.version} · {release.title}</h3>
          <small>{release.date}</small>
          <Changes changes={release.changes} />
        </section>)}
      </div>;
    case "help":
      return guides.map((guide, index) => <Fold key={guide.title} title={guide.title}>
        <GuideBody index={index} backgroundSelector={backgroundSelector} />
      </Fold>);
    case "faq":
      return questions.map(([question, answer]) => <Fold key={question} title={question}>{answer}</Fold>);
    case "keys":
      return Object.entries(shortcuts).map(([name, rows]) => <section key={name} className="mb-6">
        <h3>{name}</h3>
        <dl className="mt-3 rounded-2xl bg-surface/5 px-4">
          {rows.map(([action, keys]) => <div className="flex items-center justify-between gap-4 py-3" key={action}>
            <dt className="shrink-0">{action}</dt>
            <dd className="text-right text-content">{name === "键盘" ? <kbd>{keys}</kbd> : keys}</dd>
          </div>)}
        </dl>
      </section>);
    case "licenses":
      return info?.packages.map(pkg => <Fold key={pkg.name} title={pkg.name} detail={pkg.license}>
        <a href={pkg.url} target="_blank" rel="noopener noreferrer" className="text-sm text-[var(--accent-lit)] hover:underline underline-offset-4">
          {pkg.version} · {pkg.text ? "查看项目" : "查看许可与项目说明"} ↗
        </a>
        {pkg.text && <pre className="mt-4 select-text whitespace-pre-wrap text-xs leading-5 [overflow-wrap:anywhere]">{pkg.text}</pre>}
      </Fold>);
    case "resources":
    case "privacy":
      return articles[page].map(([title, text]) => <section key={title} className="mb-5">
        <h3 className="mb-1.5">{title}</h3>
        <p>{text}</p>
      </section>);
  }
}
