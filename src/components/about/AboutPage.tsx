import { useEffect, useState } from "react";
import {
  ArrowUpRight, BookOpen, ChevronRight, CircleHelp, Copy, FileText, Github,
  History, Keyboard, MessageSquare, Music2, ShieldCheck,
} from "lucide-react";
import packageInfo from "../../../package.json";
import { differentBuild, webBuild } from "@/hooks/useWebUpdate";
import { AboutContent, titles, type Page, type BuildInfo } from "./AboutContent";

const repository = "https://github.com/DKomorebi/Demo-Uta";
const { version } = packageInfo;
const groups = [
  [["help", BookOpen], ["keys", Keyboard], ["faq", CircleHelp], ["changes", History]],
  [["resources", Music2], ["privacy", ShieldCheck], ["licenses", FileText]],
] as const;

export function AboutPage({ page, setPage }: { page: Page; setPage: (page: Page) => void }) {
  const [info, setInfo] = useState<BuildInfo>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/about.json", { signal: controller.signal, cache: "no-cache" })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(data => {
        if (!data.packages?.length || typeof data.version !== "string" || (!webBuild && data.version !== version)) throw Error();
        setInfo(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!copyStatus) return;
    const timer = setTimeout(() => setCopyStatus(""), 2600);
    return () => clearTimeout(timer);
  }, [copyStatus]);

  async function copyVersion() {
    const commit = webBuild ? webBuild.commit : info?.commit;
    const value = `Demo-Uta Web v${version}${commit ? " · " + commit : ""}`;
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus("已复制版本信息");
    } catch {
      setCopyStatus(value);
    }
  }

  return (
    <div className="about-body px-5 pb-8 sm:px-8">
      {page === "home" ? <>
        <div className="mb-3 flex flex-col items-center text-center">
          <button aria-label="转动黑胶" className="about-record rounded-full" data-spin={spinning}
            onClick={() => setSpinning(true)} onAnimationEnd={() => setSpinning(false)}>
            <img width="76" height="76" alt="" src="/brand/logo.png" />
          </button>
          <h3 className="mt-2 text-2xl font-bold tracking-tight">Demo-Uta</h3>
          <p className="mt-1 text-sm text-content/70" lang="ja">でも、歌。</p>
          <button className="mt-1 flex min-h-8 select-text items-center gap-1.5 rounded-pill px-3 text-xs text-[var(--accent-lit)] hover:bg-surface/5"
            onClick={copyVersion} title="复制版本信息" aria-label={`复制版本信息 v${version}`}>
            <span aria-live="polite">{copyStatus || `v${version}`}</span>
            {!copyStatus && <Copy size={12} />}
          </button>
          {webBuild && <p className="mt-1 text-xs text-content/60">
            {[webBuild.channel, webBuild.commit, new Date(webBuild.buildTime).toLocaleString()].filter(Boolean).join(" · ")}
          </p>}
          {info && differentBuild(info) && <p className="mt-2 text-xs">网页已更新，刷新后使用新版本。</p>}
        </div>
        {groups.map(group => <div className="about-group" key={group[0][0]}>
          {group.map(([key, Icon]) => <button key={key} data-page={key} onClick={() => setPage(key)}>
            <Icon size={17} />{titles[key]}<ChevronRight className="ml-auto text-content/45" size={16} />
          </button>)}
        </div>)}
        <div className="about-group flex">
          <a href={repository + "/issues"} target="_blank" rel="noopener noreferrer"><MessageSquare size={17} />意见反馈<ArrowUpRight size={14} /></a>
          <a href={repository} target="_blank" rel="noopener noreferrer"><Github size={17} />GitHub<ArrowUpRight size={14} /></a>
        </div>
        <footer className="pt-1 text-center text-xs text-content/60">
          <a className="hover:text-content" href={repository + "/graphs/contributors"} target="_blank" rel="noopener noreferrer">开发者与贡献者 ↗</a>
        </footer>
      </> : <div className="about-article">
        {page === "licenses" && info && differentBuild(info) && <p>以下许可来自服务器当前版本 v{info.version}。</p>}
        {page === "licenses" && !info && (failed
          ? <button onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>许可列表加载失败，点此重试</button>
          : <p role="status">正在读取许可…</p>)}
        <AboutContent page={page} info={info} />
      </div>}
    </div>
  );
}
