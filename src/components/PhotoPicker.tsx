"use client";
import { useEffect, useRef, useState } from "react";
import { compressImage } from "@/lib/image";
import { Sheet } from "./ui";

/** Up to `max` photos: pick from gallery/files, or take one with the camera (phone camera or computer webcam). */
export function PhotoPicker({ photos, setPhotos, onError, max = 3 }: { photos: string[]; setPhotos: (fn: (p: string[]) => string[]) => void; onError: (msg: string) => void; max?: number }) {
  const [webcam, setWebcam] = useState(false);
  const cameraInput = useRef<HTMLInputElement>(null);

  async function addFiles(list: FileList | null) {
    const files = Array.from(list ?? []).slice(0, max - photos.length);
    for (const f of files) {
      try {
        const url = await compressImage(f);
        setPhotos((p) => (p.length < max ? [...p, url] : p));
      } catch (x) {
        onError((x as Error).message);
      }
    }
  }

  function openCamera() {
    // Phones/tablets: the file input with `capture` opens the camera app directly.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch || !navigator.mediaDevices?.getUserMedia) cameraInput.current?.click();
    else setWebcam(true);
  }

  const full = photos.length >= max;
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        {photos.map((p, i) => (
          <div key={i} className="relative h-20 w-20 overflow-hidden rounded-xl ring-1 ring-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p} alt={`Upload ${i + 1}`} className="h-full w-full object-cover" />
            <button className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-xs text-white" onClick={() => setPhotos((x) => x.filter((_, j) => j !== i))} aria-label="Remove photo">
              ✕
            </button>
          </div>
        ))}
        {!full && (
          <>
            <button type="button" onClick={openCamera} className="flex h-20 w-20 flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed border-primary/50 bg-primary-50 text-xs font-medium text-primary hover:border-primary">
              <span className="text-xl" aria-hidden>📸</span>Camera
            </button>
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed border-slate-300 text-xs text-ink-muted hover:border-primary">
              <span className="text-xl" aria-hidden>🖼️</span>Gallery
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} aria-label="Choose photos from gallery" />
            </label>
          </>
        )}
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} aria-label="Take a photo" />
      </div>
      <Sheet open={webcam} onClose={() => setWebcam(false)} title="Take a photo">
        {webcam && (
          <Webcam
            onShot={(url) => {
              setPhotos((p) => (p.length < max ? [...p, url] : p));
              setWebcam(false);
            }}
            onFail={(msg) => {
              setWebcam(false);
              onError(msg);
              cameraInput.current?.click();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function Webcam({ onShot, onFail }: { onShot: (dataUrl: string) => void; onFail: (msg: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let stream: MediaStream | undefined;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().then(() => setReady(true)).catch(() => setReady(true));
        }
      })
      .catch(() => onFail("Couldn't open the camera — allow camera access, or choose a photo instead."));
    return () => stream?.getTracks().forEach((t) => t.stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d")!.drawImage(v, 0, 0, c.width, c.height);
    onShot(c.toDataURL("image/jpeg", 0.72));
  }
  return (
    <div>
      <div className="overflow-hidden rounded-2xl bg-black">
        <video ref={video} playsInline muted className="aspect-video w-full object-cover" />
      </div>
      <button className="btn-primary mt-4 w-full" disabled={!ready} onClick={snap}>{ready ? "📸 Capture photo" : "Starting camera…"}</button>
    </div>
  );
}
