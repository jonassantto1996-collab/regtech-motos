"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type HeroVideoSources = {
  desktop: string;
  tablet: string;
  mobile: string;
};

type HeroMediaProps = {
  imageUrl?: string | null;
  imageAlt: string;
  videoSources?: HeroVideoSources | null;
  className?: string;
  priority?: boolean;
  /**
   * Só baixa o vídeo quando a seção chega perto da tela e pausa quando ela
   * sai. Use em vídeos que ficam mais para baixo na página, para a abertura
   * do site continuar leve.
   */
  lazy?: boolean;
};

export default function HeroMedia({
  imageUrl,
  imageAlt,
  videoSources,
  className,
  priority,
  lazy = false,
}: HeroMediaProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoReady, setVideoReady] = useState(false);
  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const inViewRef = useRef(!lazy);

  // Carregamento sob demanda: começa a baixar um pouco antes de a seção
  // aparecer (para já estar tocando quando a pessoa chegar nela).
  useEffect(() => {
    if (!lazy || !videoSources) return;
    const video = videoRef.current;
    if (!video) return;

    const nearObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          nearObserver.disconnect();
        }
      },
      { rootMargin: "600px 0px" }
    );

    const viewObserver = new IntersectionObserver((entries) => {
      const visible = entries.some((entry) => entry.isIntersecting);
      inViewRef.current = visible;
      if (!visible) {
        video.pause();
      } else if (
        video.paused &&
        document.visibilityState === "visible" &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        video.muted = true;
        void video.play().catch(() => undefined);
      }
    });

    nearObserver.observe(video);
    viewObserver.observe(video);
    return () => {
      nearObserver.disconnect();
      viewObserver.disconnect();
    };
  }, [lazy, videoSources]);

  useEffect(() => {
    if (!videoSources || !shouldLoad) return;

    const video = videoRef.current;
    if (!video) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const markReady = () => {
      if (video.readyState >= 2) setVideoReady(true);
    };

    const ensurePlayback = () => {
      if (document.visibilityState !== "visible") return;
      // Vídeo sob demanda fora da tela fica parado (não gasta bateria).
      if (!inViewRef.current) return;

      // Mantém o mesmo frame do próprio vídeo para usuários com redução de
      // movimento, em vez de trocar por uma imagem de produto diferente.
      if (motionPreference.matches) {
        video.pause();
        markReady();
        return;
      }

      video.muted = true;
      const attempt = video.play();

      if (attempt) {
        attempt.catch(() => {
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = setTimeout(() => {
            if (document.visibilityState === "visible" && !motionPreference.matches) {
              void video.play().catch(() => undefined);
            }
          }, 180);
        });
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") ensurePlayback();
    };

    const handlePageShow = () => ensurePlayback();
    const handleCanPlay = () => {
      markReady();
      ensurePlayback();
    };

    video.addEventListener("loadeddata", markReady);
    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("playing", markReady);
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("pageshow", handlePageShow);
    motionPreference.addEventListener("change", ensurePlayback);

    // O navegador só escolhe o vídeo (celular / tablet / computador) quando a
    // página abre. Ao girar o tablet, a largura muda de faixa e o vídeo antigo
    // ficava cortado. Aqui, quando a faixa muda, o vídeo certo é recarregado.
    const breakpointQueries = [
      window.matchMedia("(max-width: 639px)"),
      window.matchMedia("(min-width: 1024px)"),
    ];
    const handleBreakpointChange = () => {
      setVideoReady(false);
      video.load();
      ensurePlayback();
    };
    breakpointQueries.forEach((query) => query.addEventListener("change", handleBreakpointChange));

    // Os arquivos do vídeo sob demanda acabaram de entrar na página.
    if (lazy) video.load();

    markReady();
    ensurePlayback();

    return () => {
      breakpointQueries.forEach((query) => query.removeEventListener("change", handleBreakpointChange));
      if (retryTimer) clearTimeout(retryTimer);
      video.removeEventListener("loadeddata", markReady);
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("playing", markReady);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("pageshow", handlePageShow);
      motionPreference.removeEventListener("change", ensurePlayback);
    };
  }, [videoSources, shouldLoad, lazy]);

  if (!videoSources) {
    return imageUrl ? (
      <Image
        src={imageUrl}
        alt={imageAlt}
        fill
        priority={priority}
        className={className}
      />
    ) : null;
  }

  return (
    <video
      ref={videoRef}
      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${videoReady ? "opacity-100" : "opacity-0"} ${className ?? ""}`}
      autoPlay={!lazy}
      muted
      loop
      playsInline
      preload={shouldLoad ? "auto" : "none"}
      disablePictureInPicture
      controlsList="nodownload noremoteplayback"
      aria-hidden="true"
    >
      {shouldLoad && (
        <>
          <source src={videoSources.mobile} media="(max-width: 639px)" type="video/mp4" />
          <source
            src={videoSources.tablet}
            media="(min-width: 640px) and (max-width: 1023px)"
            type="video/mp4"
          />
          <source src={videoSources.desktop} media="(min-width: 1024px)" type="video/mp4" />
        </>
      )}
    </video>
  );
}
