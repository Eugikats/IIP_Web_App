import type { ImgHTMLAttributes } from "react";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src: string | { src: string }; fill?: boolean; priority?: boolean; unoptimized?: boolean; quality?: number; sizes?: string };

export default function Image({ src, fill, priority: _p, unoptimized: _u, quality: _q, style, ...rest }: Props) {
  const url = typeof src === "string" ? src : src.src;
  return <img {...rest} src={url.startsWith("/") ? `assets${url}` : url} style={fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", ...style } : style} />;
}
