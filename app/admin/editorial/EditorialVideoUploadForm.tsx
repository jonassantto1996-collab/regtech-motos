"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  cleanupEditorialVideoUploads,
  finalizeEditorialVideoUploads,
  prepareEditorialVideoUploads,
} from "./actions";
import {
  HOME_MEDIA_BUCKET,
  MAX_HERO_VIDEO_SIZE_BYTES,
  type HeroVideoViewport,
} from "@/lib/supabase/storage";

const VIDEO_FIELDS: Array<{ viewport: HeroVideoViewport; label: string; hint: string }> = [
  { viewport: "desktop", label: "Vídeo para computador", hint: "Recomendado: 1280 × 1024 (5:4)" },
  { viewport: "tablet", label: "Vídeo para tablet", hint: "Recomendado: 960 × 1024 (15:16)" },
  { viewport: "mobile", label: "Vídeo para celular", hint: "Recomendado: 750 × 800 (15:16)" },
];

export default function EditorialVideoUploadForm() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setStatus("");

    const form = new FormData(event.currentTarget);
    const files = {} as Record<HeroVideoViewport, File>;

    for (const field of VIDEO_FIELDS) {
      const value = form.get(`${field.viewport}_video`);
      if (!(value instanceof File) || value.size === 0) {
        setError(`Selecione o ${field.label.toLowerCase()}.`);
        return;
      }
      if (value.type !== "video/mp4") {
        setError(`${field.label}: use um arquivo MP4.`);
        return;
      }
      if (value.size > MAX_HERO_VIDEO_SIZE_BYTES) {
        setError(`${field.label}: o arquivo deve ter no máximo 15 MB.`);
        return;
      }
      files[field.viewport] = value;
    }

    setBusy(true);
    let preparedPaths: string[] = [];

    try {
      setStatus("Preparando envio seguro...");
      const prepared = await prepareEditorialVideoUploads();
      if (!prepared.ok) throw new Error("Não foi possível preparar o upload.");

      preparedPaths = Object.values(prepared.uploads).map((item) => item.path);
      const supabase = createClient();

      for (const field of VIDEO_FIELDS) {
        setStatus(`Enviando ${field.label.toLowerCase()}...`);
        const target = prepared.uploads[field.viewport];
        const { error: uploadError } = await supabase.storage
          .from(HOME_MEDIA_BUCKET)
          .uploadToSignedUrl(target.path, target.token, files[field.viewport], {
            contentType: "video/mp4",
            cacheControl: "31536000",
          });
        if (uploadError) throw new Error(`Falha ao enviar ${field.label.toLowerCase()}.`);
      }

      setStatus("Ativando o vídeo no destaque...");
      const finalized = await finalizeEditorialVideoUploads({
        desktop: prepared.uploads.desktop.path,
        tablet: prepared.uploads.tablet.path,
        mobile: prepared.uploads.mobile.path,
      });
      if (!finalized.ok) {
        throw new Error("Os vídeos foram enviados, mas não foi possível ativá-los.");
      }

      setStatus("Vídeo do destaque atualizado com sucesso.");
      router.push("/admin/editorial?saved=video");
      router.refresh();
    } catch (err) {
      if (preparedPaths.length) await cleanupEditorialVideoUploads(preparedPaths);
      setError(err instanceof Error ? err.message : "Não foi possível enviar os vídeos.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="editorial-video-form">
      {VIDEO_FIELDS.map((field) => (
        <label className="admin-file" key={field.viewport}>
          <span>{field.label}</span>
          <small>{field.hint} · MP4 · até 15 MB</small>
          <input name={`${field.viewport}_video`} type="file" accept="video/mp4" required disabled={busy} />
        </label>
      ))}

      {error && <p className="admin-alert error">{error}</p>}
      {status && <p className="admin-alert success">{status}</p>}

      <button type="submit" className="admin-primary-button" disabled={busy}>
        {busy ? "Enviando..." : "Enviar e usar este vídeo"}
      </button>
    </form>
  );
}
