import { ChevronLeft } from "lucide-react";
import type { ButtonHTMLAttributes, RefObject } from "react";
import { HomeActions } from "./HomeActions";
import type { SongMeta, UserProfile } from "@/types/music";

type CenterHandlers = Pick<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel"
>;

interface Props {
  track: SongMeta | null;
  visible: boolean;
  metaGroupRef: RefObject<HTMLElement | null>;
  onBack: () => void;
  onArtist: (id: string, name: string) => void;
  onAlbum: (id: string, name: string) => void;
  user: UserProfile | null;
  onAccount: () => void;
  centerHandlers: CenterHandlers;
}

export function PlayerTopBar({
  track,
  visible,
  metaGroupRef,
  onBack,
  onArtist,
  onAlbum,
  user,
  onAccount,
  centerHandlers,
}: Props) {
  const hidden = !visible;
  return (
    <div
      data-stop-stage-click
      className="player-top-bar relative z-20 flex items-center justify-between gap-3"
    >
      <button
        type="button"
        aria-label={hidden ? "显示播放界面" : "隐藏播放界面"}
        title={hidden ? "显示播放界面" : "隐藏播放界面（下滑返回首页）"}
        className="player-top-toggle absolute inset-0 z-0 min-h-11 touch-none"
        {...centerHandlers}
      />

      <div
        className={`player-top-ui pointer-events-none relative z-10 flex min-w-0 flex-1 items-center gap-3.5 overflow-hidden md:gap-4 ${hidden ? "is-ui-hidden" : ""}`}
        inert={hidden}
      >
        <button
          type="button"
          data-stop-stage-click
          onClick={onBack}
          aria-label="返回首页"
          title="返回首页（上方空白处下滑也可返回）"
          className="group pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white/60 transition duration-200 hover:-translate-x-0.5 hover:scale-110 hover:text-white hover:drop-shadow-[0_0_12px_rgba(255,255,255,0.45)]"
        >
          <ChevronLeft className="h-6 w-6" strokeWidth={1.85} />
        </button>

        <header
          ref={metaGroupRef}
          className="pointer-events-none flex min-w-0 max-w-full flex-col gap-1"
        >
          <h2 className="truncate text-[clamp(1.45rem,2.2vw,2.05rem)] font-extrabold leading-tight tracking-[-0.025em] text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.42)]">
            {track?.name || ""}
          </h2>
          <p className="no-scrollbar overflow-x-auto whitespace-nowrap text-base font-medium text-white/75">
            {track?.artistLinks?.length ? track.artistLinks.map(({ id, name }, i) => (
              <span key={id + i}>
                {i > 0 && " / "}
                {id ? <button type="button" data-stop-stage-click className="pointer-events-auto hover:text-white transition hover:brightness-125 hover:drop-shadow-[0_0_8px_currentColor] focus-visible:text-white"
                  onClick={() => onArtist(id, name)}>{name}</button> : name}
              </span>
            )) : track?.artists}
          </p>
          <p className="truncate text-sm font-semibold tracking-[0.02em]" style={{ color: "var(--accent-lit)" }}>
            {track?.albumId ? (
              <button type="button" data-stop-stage-click className="pointer-events-auto block max-w-full truncate transition hover:brightness-125 hover:drop-shadow-[0_0_8px_currentColor] focus-visible:text-white"
                onClick={() => onAlbum(track.albumId!, track.album)}>
                {track.album}
              </button>
            ) : track?.album}
          </p>
        </header>
      </div>

      <div
        className={`player-top-ui pointer-events-none relative z-10 flex shrink-0 items-center justify-end ${hidden ? "is-ui-hidden" : ""}`}
        inert={hidden}
      >
        <HomeActions user={user} onAccount={onAccount} inline />
      </div>
    </div>
  );
}
