"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LampStudio, PHOTO_VIEW, SAMPLE_VIEW } from "@/lib/lamp/studio";
import { makeSampleRoom } from "@/lib/lamp/sampleRoom";
import { canvasToJpeg, fileToCanvas, NotAnImageError } from "@/lib/lamp/photo";
import { describeForAi, finishById, kelvinName, LAMP, type FinishId, type LightingState } from "@/lib/lamp/product";

type Status = { text: string; error?: boolean } | null;
type Ai = { state: "idle" | "busy" | "error"; image?: string; error?: string };

function Slider({
  id, label, value, min, max, step = 1, output, onChange,
}: {
  id: string; label: string; value: number; min: number; max: number; step?: number; output: string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label htmlFor={id} className="flex justify-between gap-2 text-sm">
        <span className="font-medium text-ink">{label}</span>
        <output htmlFor={id} className="whitespace-nowrap font-mono text-xs tabular-nums text-muted">{output}</output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-brass"
      />
    </div>
  );
}

export default function RoomLampStudio({ finish }: { finish: FinishId }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const studioRef = useRef<LampStudio | null>(null);
  const sampleRef = useRef<HTMLCanvasElement | null>(null);

  const [light, setLight] = useState<LightingState>({ on: true, night: true, dim: 0.7, kelvin: 2700 });
  const [horizon, setHorizon] = useState(SAMPLE_VIEW.horizon);
  const [scale, setScale] = useState(SAMPLE_VIEW.scale);
  const [isSample, setIsSample] = useState(true);
  const [hintGone, setHintGone] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [dropping, setDropping] = useState(false);
  const [ai, setAi] = useState<Ai>({ state: "idle" });

  // Create the studio once; it owns the canvas, the 3D lamp and dragging.
  useEffect(() => {
    const studio = new LampStudio(canvasRef.current!, stageRef.current!, { onInteract: () => setHintGone(true) });
    studioRef.current = studio;
    sampleRef.current = makeSampleRoom();
    studio.setPhoto(sampleRef.current, SAMPLE_VIEW);
    canvasRef.current!.dataset.mode = studio.is3D ? "3d" : "2d";
    if (!studio.is3D) {
      queueMicrotask(() =>
        setStatus({ text: "3D wordt niet ondersteund in deze browser. Je ziet een vereenvoudigde lamp." }),
      );
    }
    return () => {
      studio.dispose();
      studioRef.current = null;
    };
  }, []);

  useEffect(() => {
    studioRef.current?.setLook({ ...light, finish });
  }, [light, finish]);

  useEffect(() => {
    studioRef.current?.setView({ horizon, scale });
  }, [horizon, scale]);

  async function loadFile(file?: File | null) {
    const studio = studioRef.current;
    if (!file || !studio) return;
    setStatus({ text: "Foto laden…" });
    try {
      const photo = await fileToCanvas(file);
      studio.setPhoto(photo, PHOTO_VIEW);
      setHorizon(PHOTO_VIEW.horizon);
      setScale(PHOTO_VIEW.scale);
      setIsSample(false);
      setHintGone(false);
      setAi({ state: "idle" });
      setStatus(null);
    } catch (err) {
      setStatus({
        error: true,
        text:
          err instanceof NotAnImageError
            ? "Dit bestand is geen foto. Kies een JPG, PNG of WebP."
            : "Deze foto kan je browser niet openen (bijvoorbeeld HEIC van een iPhone). Probeer een JPG of PNG.",
      });
    }
  }

  function backToSample() {
    const studio = studioRef.current;
    if (!studio || !sampleRef.current) return;
    studio.setPhoto(sampleRef.current, SAMPLE_VIEW);
    setHorizon(SAMPLE_VIEW.horizon);
    setScale(SAMPLE_VIEW.scale);
    setIsSample(true);
    setHintGone(false);
    setAi({ state: "idle" });
    setStatus(null);
  }

  // Pasting a screenshot or photo anywhere on the page loads it too.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.type.startsWith("image/"));
      if (item) loadFile(item.getAsFile());
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  });

  async function makePhotoreal() {
    const studio = studioRef.current;
    if (!studio) return;
    setAi({ state: "busy" });
    try {
      const photo = canvasToJpeg(studio.snapshot());
      const reference = studio.sourcePhoto ? canvasToJpeg(studio.sourcePhoto) : undefined;
      const res = await fetch("/api/mockup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photo, reference, spec: describeForAi(finishById(finish), light), mode: "refine" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAi({ state: "error", error: data?.error ?? "Er ging iets mis." });
        return;
      }
      setAi({ state: "idle", image: data.image });
    } catch {
      setAi({ state: "error", error: "Kon de fotorealistische versie niet maken." });
    }
  }

  const lm = Math.round(LAMP.lumen * light.dim);
  const pct = Math.round(light.dim * 100);

  return (
    <section aria-labelledby="studio-title" className="grid min-w-0 gap-4">
      <div>
        <h2 id="studio-title" className="text-xl font-semibold text-ink">
          Zet de lamp in je eigen kamer
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted">
          Upload een foto, sleep de lamp naar de goede plek en zet de nacht aan om te zien hoe het licht in de ruimte valt.
        </p>
      </div>

      <div
        ref={stageRef}
        data-testid="lamp-stage"
        className="relative flex min-h-56 items-center justify-center overflow-hidden rounded-2xl bg-night"
        onDragEnter={(e) => {
          if ([...e.dataTransfer.types].includes("Files")) {
            e.preventDefault();
            setDropping(true);
          }
        }}
        onDragOver={(e) => dropping && e.preventDefault()}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          loadFile(e.dataTransfer.files[0]);
        }}
      >
        <div className="relative max-w-full leading-none">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            role="img"
            aria-label="Kamer met de Halo vloerlamp. Sleep de lamp met de muis of je vinger, of verplaats hem met de pijltjestoetsen."
            className="block max-w-full cursor-crosshair touch-none focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-brass data-[dragging=true]:cursor-grabbing data-[on-lamp=true]:cursor-grab"
          />
          <span
            data-testid="lamp-badge"
            className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-white backdrop-blur"
          >
            {isSample ? "Voorbeeldkamer" : "Jouw foto"}
          </span>
          <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[11px] tabular-nums text-white backdrop-blur">
            {light.on ? `${light.kelvin} K · ${lm} lm` : "Lamp uit"}
          </span>
          <span
            className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3.5 py-1.5 text-[13px] text-white backdrop-blur transition-opacity duration-500 ${
              hintGone ? "opacity-0" : "opacity-100"
            }`}
          >
            {isSample ? "Sleep de lamp, of tik waar hij moet staan" : "Sleep de lamp naar een plek op je vloer"}
          </span>
        </div>

        {dropping && (
          <div className="pointer-events-none absolute inset-2.5 grid place-items-center rounded-xl border-2 border-dashed border-amber-200 bg-black/70 text-lg font-semibold text-white">
            Laat los om je foto te plaatsen
          </div>
        )}

        <AnimatePresence>
          {ai.image && (
            <motion.div
              key={ai.image}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col bg-night"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ai.image} alt="Fotorealistische versie van je kamer met de lamp" className="min-h-0 flex-1 object-contain" />
              <div className="flex flex-wrap justify-center gap-2 p-3">
                <button
                  type="button"
                  onClick={() => setAi({ state: "idle" })}
                  className="rounded-lg bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-white/90"
                >
                  Terug naar verschuiven
                </button>
                <a
                  href={ai.image}
                  download="lamp-in-mijn-kamer.png"
                  className="rounded-lg border border-white/40 px-4 py-2 text-sm font-semibold text-white hover:border-white"
                >
                  Download
                </a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="grid gap-4 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white hover:bg-ink-soft"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 16V4M6 10l6-6 6 6" />
                <path d="M4 20h16" />
              </svg>
              Upload foto van je kamer
            </button>
            <input
              ref={fileRef}
              data-testid="lamp-file"
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                loadFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {!isSample && (
              <button
                type="button"
                onClick={backToSample}
                className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink hover:border-muted"
              >
                Terug naar voorbeeldkamer
              </button>
            )}
          </div>
          <span className="text-xs text-muted">Slepen of plakken kan ook.</span>
        </div>

        {status && (
          <p role="status" className={`text-sm ${status.error ? "text-red-700" : "text-muted"}`}>
            {status.text}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Moment van de dag" className="inline-flex gap-0.5 rounded-lg border border-line bg-page p-0.5">
            {([["Dag", false], ["Nacht", true]] as const).map(([label, night]) => (
              <button
                key={label}
                type="button"
                aria-pressed={light.night === night}
                onClick={() => setLight((l) => ({ ...l, night }))}
                className="rounded-md px-4 py-2 text-sm font-medium text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={light.on}
            onClick={() => setLight((l) => ({ ...l, on: !l.on }))}
            className="group inline-flex items-center gap-2.5 text-sm font-medium text-ink"
          >
            <span className="relative h-6 w-11 rounded-full bg-line transition-colors group-aria-checked:bg-brass">
              <span className="absolute left-[3px] top-[3px] size-[18px] rounded-full bg-white shadow transition-transform group-aria-checked:translate-x-5" />
            </span>
            {light.on ? "Lamp aan" : "Lamp uit"}
          </button>
        </div>

        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <Slider
            id="lamp-dim"
            label="Dimmer"
            min={5}
            max={100}
            value={pct}
            output={light.on ? `${pct}% · ${lm} lm` : `uit · ${pct}%`}
            onChange={(v) => setLight((l) => ({ ...l, dim: v / 100, on: true }))}
          />
          <Slider
            id="lamp-kelvin"
            label="Lichtkleur"
            min={2200}
            max={4000}
            step={100}
            value={light.kelvin}
            output={`${light.kelvin} K · ${kelvinName(light.kelvin)}`}
            onChange={(v) => setLight((l) => ({ ...l, kelvin: v }))}
          />
          <Slider
            id="lamp-horizon"
            label="Ooghoogte"
            min={15}
            max={75}
            value={Math.round(horizon * 100)}
            output={`${Math.round(horizon * 100)}% van boven`}
            onChange={(v) => setHorizon(v / 100)}
          />
          <Slider
            id="lamp-scale"
            label="Schaal"
            min={60}
            max={160}
            value={Math.round(scale * 100)}
            output={`${Math.round(scale * 100)}%`}
            onChange={(v) => setScale(v / 100)}
          />
        </div>
        <p className="text-xs text-muted">
          Klopt de grootte niet? Zet de ooghoogte op de lijn waar vloer- en plafondlijnen in je foto naartoe lopen.
          Daarna wordt de lamp vanzelf kleiner als je hem naar achteren schuift.
        </p>

        <div className="grid gap-2 border-t border-line pt-4">
          <button
            type="button"
            onClick={makePhotoreal}
            disabled={ai.state === "busy"}
            className="rounded-lg bg-brass px-4 py-3 text-sm font-semibold text-white transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {ai.state === "busy" ? "Bezig met fotorealistisch maken…" : "Maak fotorealistisch"}
          </button>
          <p className="text-xs text-muted">
            Onze AI maakt van je samengestelde beeld een echte foto: de lamp blijft staan waar jij hem zet. Dit duurt
            ongeveer 10 tot 20 seconden.
          </p>
          {ai.state === "error" && (
            <p role="alert" className="text-sm text-red-700">
              {ai.error}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
