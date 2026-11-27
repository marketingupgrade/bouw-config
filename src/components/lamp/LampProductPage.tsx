"use client";

import { useState } from "react";
import RoomLampStudio from "@/components/lamp/RoomLampStudio";
import { FINISHES, finishById, LAMP, type FinishId } from "@/lib/lamp/product";

const eur = (v: number) =>
  new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(v);

export default function LampProductPage() {
  const [finishId, setFinishId] = useState<FinishId>("zwart");
  const [cartMsg, setCartMsg] = useState("");
  const finish = finishById(finishId);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 lg:px-8">
          <nav aria-label="Kruimelpad" className="flex flex-wrap gap-2 text-sm text-muted">
            <span>Verlichting</span>
            <span aria-hidden>/</span>
            <span>Vloerlampen</span>
            <span aria-hidden>/</span>
            <span aria-current="page" className="text-ink">
              {LAMP.name}
            </span>
          </nav>
          <span className="rounded-full border border-line px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-muted">
            Prototype productpagina
          </span>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-7xl flex-1 items-start gap-10 px-5 py-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:px-8">
        <RoomLampStudio finish={finishId} />

        <aside aria-labelledby="product-title" className="grid min-w-0 gap-6 lg:sticky lg:top-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-brass">Vloerlamp · dimbaar</p>
            <h1 id="product-title" className="mt-1 text-5xl font-bold leading-none tracking-tight text-ink">
              {LAMP.name}
            </h1>
            <p className="mt-2 text-lg text-muted">{LAMP.type}, 152 cm</p>
          </div>

          <p className="flex items-baseline gap-2">
            <strong data-testid="lamp-price" className="text-3xl font-semibold tabular-nums text-ink">
              {eur(finish.price)}
            </strong>
            <span className="text-sm text-muted">incl. btw</span>
          </p>

          <p className="max-w-prose text-[15px] leading-relaxed text-ink-soft">
            Een slanke vloerlamp met een brede trommelkap van linnen. Het licht gaat omhoog langs de muur en omlaag over
            de vloer, en de kap zelf geeft een zachte gloed. Met de voetdimmer in het snoer zet je hem van leeslicht naar
            sfeerlicht.
          </p>

          <fieldset className="grid gap-2.5">
            <legend className="mb-2.5 text-sm font-semibold text-ink">
              Uitvoering <span className="font-normal text-muted">{finish.name}</span>
            </legend>
            <div className="flex flex-wrap gap-2.5">
              {FINISHES.map((f) => (
                <label key={f.id} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="finish"
                    value={f.id}
                    checked={finishId === f.id}
                    onChange={() => setFinishId(f.id)}
                    className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
                  />
                  <span className="flex items-center gap-2 rounded-lg border border-line bg-surface py-2 pl-2 pr-3 text-sm text-ink peer-checked:border-ink peer-checked:shadow-[inset_0_0_0_1px_var(--color-ink)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brass">
                    <i className="block size-[22px] rounded-full border border-black/20" style={{ background: f.swatch }} />
                    {f.label}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-2.5">
            <button
              type="button"
              onClick={() => setCartMsg(`${LAMP.name} (${finish.name}) staat in je winkelwagen. Dit is een prototype, er wordt niets besteld.`)}
              className="w-full rounded-lg bg-ink px-4 py-4 text-[15px] font-semibold text-white hover:bg-ink-soft"
            >
              In winkelwagen
            </button>
            <p role="status" className="min-h-5 text-sm text-accent">
              {cartMsg}
            </p>
            <ul className="grid gap-2 text-sm text-ink">
              {["Op voorraad, bezorgd in 2 tot 4 werkdagen", "Slimme LED-lamp E27 meegeleverd", "30 dagen bedenktijd"].map((t) => (
                <li key={t} className="flex items-baseline gap-2.5">
                  <span className="size-1.5 shrink-0 -translate-y-0.5 rounded-full bg-brass" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <section aria-labelledby="specs-title" className="border-t border-line">
            <h2 id="specs-title" className="mb-2 mt-4 text-base font-semibold text-ink">
              Specificaties
            </h2>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] text-sm">
              {LAMP.specs.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="border-b border-line py-2 pr-5 text-muted">{k}</dt>
                  <dd className="border-b border-line py-2 tabular-nums text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          <p className="rounded-lg bg-brass-soft px-3 py-2.5 text-sm text-ink-soft">
            Lastig om de juiste grootte te kiezen? Een deurklink zit op ongeveer 105 cm. De {LAMP.name} komt met 152 cm
            ongeveer anderhalf keer zo hoog.
          </p>
        </aside>
      </main>

      <footer className="border-t border-line bg-surface px-5 py-6 text-center text-xs text-muted lg:px-8">
        Prototype. Productnaam, prijzen, voorraad en specificaties zijn voorbeeldwaarden. Je foto blijft op je apparaat,
        behalve als je zelf op &ldquo;Maak fotorealistisch&rdquo; klikt.
      </footer>
    </div>
  );
}
