"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Caption image thumbnail that opens full size in a dialog. Captions are jokes about a picture,
 * so researchers need the picture to understand why a caption splits audiences. Images are never
 * cropped (object-contain), and callers place the caption text directly under the image.
 */
export function CaptionImage({ url, alt, caption, className = "h-14 w-14" }: { url: string | null; alt: string | null; caption: string; className?: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const thumb = useRef<HTMLImageElement>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    // The server-rendered <img> can fail before React attaches onError; catch that case on mount.
    const image = thumb.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the DOM after hydration is the point
    if (image?.complete && image.naturalWidth === 0) setBroken(true);
  }, [url]);
  if (!url || broken) return <div className={`${className} app-muted flex shrink-0 items-center justify-center rounded-lg bg-black/5 text-center text-[10px] leading-tight`} aria-label="Image unavailable">no image</div>;
  // The (hidden) dialog comes first so the caption the caller renders directly follows the image.
  return <>
    <dialog ref={dialog} onClick={(event) => { if (event.target === dialog.current) dialog.current?.close(); }} className="m-auto max-h-[90vh] max-w-3xl rounded-2xl bg-[var(--background)] p-0 text-foreground backdrop:bg-black/70">
      <figure className="p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={alt ?? "Image the caption was written for"} className="max-h-[70vh] w-full rounded-lg object-contain"/>
        <figcaption className="mt-3 text-base font-medium">“{caption}”</figcaption>
        {alt && <p className="app-muted mt-1 text-xs">Image description: {alt}</p>}
      </figure>
      <form method="dialog" className="px-4 pb-4 text-right"><button className="app-button rounded-lg px-4 py-1.5 text-sm" autoFocus>Close</button></form>
    </dialog>
    <button type="button" onClick={() => dialog.current?.showModal()} className={`${className} relative shrink-0 overflow-hidden rounded-lg bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500`} title="View the image this caption was written for">
      {/* eslint-disable-next-line @next/next/no-img-element -- remote caption images, same as the classic reports */}
      <img ref={thumb} src={url} alt={alt ?? "Image the caption was written for"} loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-contain"/>
      <span className="sr-only">Enlarge image</span>
    </button>
  </>;
}
