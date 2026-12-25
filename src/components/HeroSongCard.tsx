import { CoverImage } from "./CoverImage";
import type { SongMeta } from "@/types/music";

interface HeroSongCardProps {
  song: SongMeta;
  index: number;
  isFocused: boolean;
  isNowPlaying: boolean;
  isPlaying: boolean;
  onFocus: (index: number) => void;
  onActivate: (song: SongMeta, index: number, img: HTMLImageElement | null, isNowPlaying: boolean) => void;
}

export function HeroSongCard({
  song, index, isFocused, isNowPlaying, isPlaying, onFocus, onActivate,
}: HeroSongCardProps) {
  return (
    <button
      type="button"
      tabIndex={isFocused ? 0 : -1}
      data-highlighted={isFocused}
      aria-label={isNowPlaying ? `返回播放：${song.name}` : `${song.name}${song.artists ? ` — ${song.artists}` : ""}`}
      onPointerEnter={event => {
        if (event.pointerType === "mouse") onFocus(index);
      }}
      onFocus={() => onFocus(index)}
      onClick={(event) => {
        const img = event.currentTarget.querySelector("img");
        onActivate(song, index, img, isNowPlaying);
      }}
      className={`hero-card${isFocused ? " is-focused" : ""}${isNowPlaying ? " is-playing" : ""}`}
    >
      <span className="hero-card-art">
        <CoverImage cover={song.cover} name={song.name} alt="" className="hero-card-cover" />
        {isNowPlaying && (
          <span
            aria-hidden="true"
            data-playing={isPlaying}
            className="eq-indicator hero-card-eq pointer-events-none absolute bottom-2 right-2 flex size-6 shrink-0 items-center justify-center gap-[3px] rounded-full bg-scrim/55"
          >
            <span className="eq-bar" />
            <span className="eq-bar" />
            <span className="eq-bar" />
          </span>
        )}
        <span className="hero-card-sheen" aria-hidden="true" />
      </span>
      <span className="hero-card-meta">
        <span className="hero-card-name">{song.name}</span>
        <span className="hero-card-artist">{song.artists}</span>
      </span>
    </button>
  );
}
