import { useState } from "react";
import { Minus, Pause, Play, Plus } from "lucide-react";
import { MAX_SEMITONES } from "@/config/player";
import { articles, guides, questions, shortcuts } from "@/content/help";
import { releases, unreleased } from "@/content/changelog";

function PitchDemo() {
  const [pitch, setPitch] = useState(0);
  return (
    <div className="about-demo">
      <div className="mx-auto flex max-w-60 items-center justify-between">
        <button aria-label="示例降低一个半音" disabled={pitch <= -MAX_SEMITONES} onClick={() => setPitch(pitch - 1)}><Minus size={18} /></button>
        <button aria-label="示例恢复原调" onClick={() => setPitch(0)}>
          <span aria-live="polite">{pitch === 0 ? "原调" : `${pitch > 0 ? "+" : ""}${pitch} 半音`}</span>
        </button>
        <button aria-label="示例升高一个半音" disabled={pitch >= MAX_SEMITONES} onClick={() => setPitch(pitch + 1)}><Plus size={18} /></button>
      </div>
      <p>试试调整音调，不会改变歌曲设置</p>
    </div>
  );
}

function LoopDemo() {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="about-demo">
      <div className="mx-5 mb-8 mt-4 h-1 rounded-full bg-surface/15">
        <div className="relative ml-[20%] h-full w-[60%] bg-current">
          <span className="absolute -left-1 top-2">A</span>
          <span className="absolute -right-1 top-2">B</span>
          <span className="about-playhead" style={{ animationPlayState: playing ? "running" : "paused" }} />
        </div>
      </div>
      <button className="mx-auto gap-2" onClick={() => setPlaying(!playing)}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
        {playing ? "暂停演示" : "演示 AB 循环"}
      </button>
    </div>
  );
}

function GuideBody({ index }: { index: number }) {
  const guide = guides[index];
  return <>
    {guide.demo === "loop" && <LoopDemo />}
    {guide.demo === "pitch" && <PitchDemo />}
    {guide.demo === "lyrics" && (
      <div className="about-demo">
        <div className="text-2xl font-semibold" lang="ja"><ruby>海<rt>うみ</rt></ruby>の<ruby>色<rt>いろ</rt></ruby></div>
        <p>海的颜色</p>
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
  home: "关于 Demo-Uta",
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
  version: string;
  commit?: string;
  packages: { name: string; version: string; license: string; url: string; text: string }[];
}

export function AboutContent({ page, info }: { page: Exclude<Page, "home">; info?: BuildInfo }) {
  switch (page) {
    case "changes":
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
      return guides.map((guide, index) => <details key={guide.title} className="about-fold">
        <summary>{guide.title}</summary>
        <div><GuideBody index={index} /></div>
      </details>);
    case "faq":
      return questions.map(([question, answer]) => <details key={question} className="about-fold">
        <summary>{question}</summary>
        <div>{answer}</div>
      </details>);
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
      return info?.packages.map(pkg => <details key={pkg.name} className="about-fold">
        <summary>
          <span className="min-w-0 flex-1">{pkg.name}</span>
          <span className="max-w-[45%] text-right text-xs text-content/65">{pkg.license}</span>
        </summary>
        <div>
          <a href={pkg.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
            {pkg.version} · {pkg.text ? "查看项目" : "查看许可与项目说明"} ↗
          </a>
          {pkg.text && <pre className="mt-3 select-text whitespace-pre-wrap break-words text-xs leading-5">{pkg.text}</pre>}
        </div>
      </details>);
    case "resources":
    case "privacy":
      return articles[page].map(([title, text]) => <section key={title} className="mb-5">
        <h3 className="mb-1.5">{title}</h3>
        <p>{text}</p>
      </section>);
  }
}
