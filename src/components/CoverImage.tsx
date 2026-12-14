import { getProxiedCoverUrl, makeFallbackCover } from "@/lib/client-utils";

interface Props {
  cover?: string;
  name: string;
  alt: string;
  className: string;
}

export function CoverImage({ cover, name, alt, className }: Props) {
  return (
    <img
      src={getProxiedCoverUrl(cover) || makeFallbackCover(name)}
      alt={alt}
      className={className}
      onError={({ currentTarget }) => {
        if (!currentTarget.src.startsWith("data:")) currentTarget.src = makeFallbackCover(name);
      }}
    />
  );
}
