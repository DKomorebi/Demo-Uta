export type PlayMode = "list" | "single" | "shuffle" | "once";

export interface ArtistMeta {
  id: string;
  name: string;
  alias?: string;
  aliases?: string[];
  avatar: string;
  avatarProxy?: string;
  albumSize?: number;
  musicSize?: number;
  source?: "netease" | "qq";
}

export interface AlbumMeta {
  id: string;
  name: string;
  artistName: string;
  artistId?: string;
  cover: string;
  coverProxy?: string;
  publishTime?: number;
  size?: number;
  source?: "netease" | "qq";
}

export interface ArtistDetailPayload {
  artist: ArtistMeta & { briefDesc?: string };
  hotSongs: SongMeta[];
  albums: AlbumMeta[];
  nextAlbumOffset?: number | null;
}

export interface AlbumDetailPayload {
  album: AlbumMeta & { description?: string };
  songs: SongMeta[];
}

export interface SongMeta {
  artistLinks?: { id: string; name: string }[];
  albumId?: string;
  id: string;
  name: string;
  tns?: string;
  artists: string;
  album: string;
  cover: string;
  coverProxy?: string;
  duration: number;
  fee?: number;
  playableHint?: boolean;
  source?: "netease" | "qq";
}

export interface PlatformAccountInfo {
  platform: "netease" | "qq";
  nickname: string;
  externalUid: string;
  updatedAt: string;
}

export interface LyricToken {
  /** 共用一组假名的各字起止秒数。 */
  beats?: [number, number][];
  t: string;
  r?: string;
  /** 可选：来自 YRC 逐字歌词的精确开始秒数 */
  s?: number;
  /** 可选：来自 YRC 逐字歌词的精确结束秒数 */
  e?: number;
}

export type LyricLanguage = "ja" | "ko" | "zh" | "und-Latn";

export interface LyricLine {
  time: number;
  /** LRC 空行标出的演唱结束时间，仅用于伴奏保护。 */
  vocalEnd?: number;
  untimed?: boolean;
  duration?: number;
  text: string;
  isMeta: boolean;
  tokens: LyricToken[];
  trans: string;
  language?: LyricLanguage;
  translationLanguage?: LyricLanguage;
}

export type PlaybackRestrictionReason =
  | "vip_required"
  | "paid_album"
  | "no_copyright"
  | "auth_required"
  | "provider_error"
  | "session_expired"
  | "unknown";

export interface PlaybackRestriction {
  reason: PlaybackRestrictionReason;
  isVipRestricted: boolean;
  platform: "netease" | "qq";
  status: "preview" | "unavailable";
  fee?: number;
  accountVip?: boolean | null;
  upstreamCode?: number;
}

export interface AudioResolution {
  catalog?: Pick<SongMeta, "artistLinks" | "albumId">;
  playable: boolean;
  audioUrl: string;
  backupAudioUrl?: string;
  standardTrackId?: string;
  previewSeconds?: number;
  rawCdnUrl: string;
  isFallback: boolean;
  fallbackId?: string;
  fallbackTitle?: string;
  restriction?: PlaybackRestriction;
  message: string;
}

export interface TrackPayload {
  track: SongMeta;
  audio: AudioResolution;
  lyricsId: string;
}

export interface UserProfile {
  id: number;
  username: string;
  email: string;
  createdAt: string;
}

export interface FavoriteRecord {
  id: number;
  songId: string;
  name: string;
  artists: string;
  album: string;
  cover: string;
  duration: number;
  createdAt: string;
}

export interface PlaylistSongRecord {
  id: number;
  songId: string;
  name: string;
  artists: string;
  album: string;
  cover: string;
  duration: number;
  addedAt: string;
}

export interface PlaylistRecord {
  id: number;
  name: string;
  description: string;
  cover: string;
  createdAt: string;
  updatedAt: string;
  origin?: { platform: string } | null;
  songs: PlaylistSongRecord[];
  hiddenSongs?: PlaylistSongRecord[];
}

export interface SkippedPlaylistInfo {
  id: number;
  platform: string;
  accountId: string;
  name: string;
}

export interface HistoryRecord {
  id: number;
  songId: string;
  name: string;
  artists: string;
  album: string;
  cover: string;
  duration: number;
  playedAt: string;
}
