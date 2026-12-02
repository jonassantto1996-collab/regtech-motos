"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { slideFromScroll, stepSlide } from "@/lib/cellshop/gallery";
import type { PricePhoto } from "@/lib/cellshop/price-table";
import { colorKey, sameColor } from "@/lib/cellshop/variant-photo";
import { getPublicImageUrl } from "@/lib/supabase/storage";

/** Marca no histórico: o "voltar" do celular fecha as fotos em vez de sair da tabela. */
const HISTORY_FLAG = "priceTablePhotos";

/**
 * Fotos do produto em tela cheia (tabela de atacado), para mostrar ao cliente no balcão.
 * Desliza para o lado; mostra a cor de cada foto. Só carrega a foto da tela e as
 * vizinhas (a lista continua só com miniaturas): economiza dados.
 */
export default function PriceTablePhotos({
  title,
  brand,
  photos,
  start,
  onClose,
}: {
  title: string;
  brand: string;
  photos: PricePhoto[];
  start: number;
  onClose: () => void;
}) {
  const count = photos.length;
  const first = stepSlide(start, 0, count);
  const [current, setCurrent] = useState(first);
  // Fotos já baixadas: a da tela e as vizinhas (as já vistas ficam).
  const [loaded, setLoaded] = useState(() => new Set([first - 1, first, first + 1]));
  const trackRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef(first);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const show = useCallback((i: number) => {
    if (i === currentRef.current) return;
    currentRef.current = i;
    setCurrent(i);
    setLoaded((prev) => (prev.has(i - 1) && prev.has(i) && prev.has(i + 1) ? prev : new Set([...prev, i - 1, i, i + 1])));
  }, []);

  // Abre já na foto escolhida (sem animar).
  useLayoutEffect(() => {
    const el = trackRef.current;
    if (el) el.scrollLeft = currentRef.current * el.clientWidth;
  }, []);

  // Trava a rolagem da tabela por baixo, foca o fechar e devolve o foco ao sair.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  // Pílula da cor na tela sempre visível (abriu na 5ª cor, deslizou...).
  useEffect(() => {
    pillsRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  // "Voltar" do celular fecha as fotos.
  useEffect(() => {
    if (!window.history.state?.[HISTORY_FLAG]) window.history.pushState({ [HISTORY_FLAG]: true }, "");
    const onPop = () => onCloseRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const close = useCallback(() => {
    if (window.history.state?.[HISTORY_FLAG]) window.history.back();
    else onCloseRef.current();
  }, []);

  // Girou o celular: continua na mesma foto.
  useEffect(() => {
    const onResize = () => {
      const el = trackRef.current;
      if (el) el.scrollLeft = currentRef.current * el.clientWidth;
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const onScroll = () => {
    const el = trackRef.current;
    if (!el || !el.clientWidth) return;
    show(slideFromScroll(el.scrollLeft, el.clientWidth, count));
  };

  // Vizinha: desliza. Longe (bolinha de cor): pula direto, sem baixar as do meio.
  const goTo = useCallback(
    (i: number) => {
      const el = trackRef.current;
      const target = stepSlide(i, 0, count);
      if (!el) return;
      const near = Math.abs(target - currentRef.current) <= 1;
      el.scrollTo({ left: target * el.clientWidth, behavior: near ? "smooth" : "auto" });
      if (!near) show(target);
    },
    [count, show],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") goTo(currentRef.current + 1);
      else if (e.key === "ArrowLeft") goTo(currentRef.current - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, goTo]);

  const color = photos[current]?.color ?? null;
  // Uma pílula por cor (duas fotos pretas = um "Preto"), com as fotos daquela cor.
  const colored: { color: string; photos: number[] }[] = [];
  photos.forEach((p, i) => {
    if (!p.color) return;
    const same = colored.find((c) => colorKey(c.color) === colorKey(p.color!));
    if (same) same.photos.push(i);
    else colored.push({ color: p.color, photos: [i] });
  });

  return (
    <div role="dialog" aria-modal="true" aria-label={`Fotos de ${title}`} className="fixed inset-0 z-50 flex flex-col bg-white text-slate-950">
      <div className="flex items-center gap-3 bg-[#070a12] px-4 pb-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] text-white">
        <div className="min-w-0 flex-1">
          {brand && <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-slate-400">{brand}</p>}
          <p className="truncate text-base font-semibold leading-5">{title}</p>
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Fechar fotos"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22d3ee]"
        >
          <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="group relative min-h-0 flex-1">
        <div
          ref={trackRef}
          onScroll={onScroll}
          className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {photos.map((photo, i) => (
            <div
              key={`${photo.storage_path}-${i}`}
              className="relative h-full w-full shrink-0 snap-center snap-always"
              role="group"
              aria-roledescription="foto"
              aria-label={`${i + 1} de ${count}${photo.color ? `, ${photo.color}` : ""}`}
              aria-hidden={i !== current}
            >
              {loaded.has(i) && (
                // Foto original do painel, sem recompressão: nitidez máxima para mostrar ao cliente.
                // Só baixa ao abrir (a da tela e as vizinhas); a lista continua com miniaturas.
                <Image
                  src={getPublicImageUrl(photo.storage_path)}
                  alt={photo.color ? `${title} ${photo.color}` : title}
                  fill
                  unoptimized
                  priority={i === start}
                  className="object-contain p-2 mix-blend-multiply sm:p-6"
                  draggable={false}
                />
              )}
            </div>
          ))}
        </div>

        {count > 1 && (
          <>
            <button
              type="button"
              onClick={() => goTo(current - 1)}
              disabled={current === 0}
              aria-label="Foto anterior"
              className="absolute left-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#070a12]/70 text-white hover:bg-[#070a12] disabled:opacity-0 sm:flex"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M15 5l-7 7 7 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => goTo(current + 1)}
              disabled={current === count - 1}
              aria-label="Próxima foto"
              className="absolute right-3 top-1/2 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#070a12]/70 text-white hover:bg-[#070a12] disabled:opacity-0 sm:flex"
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M9 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </>
        )}
      </div>

      <div className="border-t border-slate-100 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-baseline justify-between gap-3" aria-live="polite">
          <p className="min-w-0 truncate text-lg font-bold">{color ?? (colored.length ? "Foto geral" : "")}</p>
          {count > 1 && (
            <p className="shrink-0 text-sm font-semibold tabular-nums text-slate-500">
              {current + 1}/{count}
            </p>
          )}
        </div>
        {colored.length > 0 && (
          <div ref={pillsRef} className="-mx-4 mt-2 scroll-px-4 overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="flex w-max gap-2">
              {colored.map(({ color: c, photos: list }) => {
                const active = sameColor(c, color);
                // Tocar de novo na cor da tela passa para a próxima foto dela.
                const next = active ? (list.find((i) => i > current) ?? list[0]) : list[0];
                return (
                  <button
                    key={colorKey(c)}
                    type="button"
                    onClick={() => goTo(next)}
                    aria-pressed={active}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold transition-colors ${
                      active ? "bg-[#070a12] text-white" : "bg-[#f3f5f8] text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {c}
                    {list.length > 1 && <span className={`text-xs tabular-nums ${active ? "text-slate-400" : "text-slate-500"}`}>{list.length}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
