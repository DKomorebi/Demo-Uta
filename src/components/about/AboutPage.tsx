import { useEffect, useState } from "react";
import {
  ArrowUpRight, BookOpen, ChevronRight, CircleHelp, Copy, FileText, Github,
  History, Keyboard, MessageSquare, Music2, ShieldCheck, UsersRound,
} from "lucide-react";
import packageInfo from "../../../package.json";
import { differentBuild, shortCommit, webBuild } from "@/hooks/useWebUpdate";
import { AboutContent, titles, type Page, type BuildInfo } from "./AboutContent";
import { AboutRecord } from "./AboutRecord";

const repository = "https://github.com/DKomorebi/Demo-Uta";
const contributorsUrl = repository + "/graphs/contributors";
const { version } = packageInfo;
const groups = [
  [["help", BookOpen], ["keys", Keyboard], ["faq", CircleHelp], ["changes", History]],
  [["resources", Music2], ["privacy", ShieldCheck], ["licenses", FileText]],
] as const;

export function AboutPage({ page, setPage, backgroundSelector }: {
  page: Page;
  setPage: (page: Page) => void;
  backgroundSelector: React.ReactNode;
}) {
  const [info, setInfo] = useState<BuildInfo>();
  const avatars = info?.contributors?.avatars ?? [];
  const remaining = (info?.contributors?.total ?? 0) - avatars.length;
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [copyStatus, setCopyStatus] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/about.json", { signal: controller.signal, cache: "no-cache" })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(data => {
        if (!data.packages?.length || typeof data.version !== "string") throw Error();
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
    const commit = webBuild ? webBuild.commit : info?.version === version ? info.commit : undefined;
    const value = `Demo-Uta Web v${version}${commit ? " · " + shortCommit(commit) : ""}`;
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
          <AboutRecord />
          <button className="mt-1 flex min-h-8 select-text items-center gap-1.5 rounded-pill px-3 text-xs text-[var(--accent-lit)] hover:bg-surface/5"
            onClick={copyVersion} title="复制版本信息" aria-label={`复制版本信息 v${version}`}>
            <span aria-live="polite">{copyStatus || `v${version}`}</span>
            {!copyStatus && <Copy size={12} />}
          </button>
          {webBuild && <p className="mt-1 text-xs text-content/60">
            {[webBuild.channel, shortCommit(webBuild.commit), new Date(webBuild.buildTime).toLocaleString()].filter(Boolean).join(" · ")}
          </p>}
          {info && differentBuild(info) && <p className="mt-2 text-xs">网页已更新，刷新后使用新版本。</p>}
        </div>
        {groups.map(group => <div className="about-group" key={group[0][0]}>
          {group.map(([key, Icon]) => <button key={key} data-page={key} onClick={() => setPage(key)}>
            <Icon size={17} />{titles[key]}<ChevronRight className="ml-auto text-content/55" size={16} />
          </button>)}
          {group === groups[1] && (
            <div className="about-contributors">
              <UsersRound size={17} />
              <a className="shrink-0 before:absolute before:inset-0 before:rounded-xl"
                href={contributorsUrl} target="_blank" rel="noopener noreferrer">项目贡献者</a>
              <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
                {avatars.map(({ login, avatar }) => (
                  <a key={login} href={`https://github.com/${encodeURIComponent(login)}`}
                    target="_blank" rel="noopener noreferrer" title={login}
                    aria-label={`访问 ${login} 的 GitHub 主页`} className="about-contributor">
                    <img src={avatar} width={20} height={20} alt="" />
                  </a>
                ))}
                {avatars.length > 0 && remaining > 0 && <span className="text-xs text-content/60">+{remaining}</span>}
              </div>
              <ArrowUpRight size={16} className="text-content/55" aria-hidden="true" />
            </div>
          )}
        </div>)}
        <div className="about-group flex">
          <a href={repository + "/issues"} target="_blank" rel="noopener noreferrer"><MessageSquare size={17} />意见反馈<ArrowUpRight size={14} /></a>
          <a href={repository} target="_blank" rel="noopener noreferrer"><Github size={17} />GitHub<ArrowUpRight size={14} /></a>
        </div>
      </> : <div className="about-article">
        {page === "licenses" && info && (differentBuild(info) || info.version !== version) && <p className="mb-3 text-xs">以下许可来自 v{info.version} 的构建记录。</p>}
        {page === "licenses" && !info && (failed
          ? <button onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>许可列表加载失败，点此重试</button>
          : <p role="status">正在读取许可…</p>)}
        <AboutContent page={page} info={info} backgroundSelector={backgroundSelector} />
      </div>}
    </div>
  );
}
