"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAdminAction, requireAdminSession } from "../products/actions";
import {
  HOME_MEDIA_BUCKET,
  buildEditorialVideoPath,
  buildHomeEditorialImagePath,
  type HeroVideoViewport,
  validateHomeMediaFile,
  validateImageSignature,
} from "@/lib/supabase/storage";
import { readImageDimensions } from "@/lib/images/dimensions";

const PATH = "/admin/editorial";
const POSITIONS = new Set(["left", "center", "right"]);

function requiredText(formData: FormData, key: string, max: number) {
  const value = String(formData.get(key) ?? "").trim();
  if (!value || value.length > max) return null;
  return value;
}

export async function saveHomeEditorial(formData: FormData) {
  const userId = await requireAdminSession();

  const eyebrow = requiredText(formData, "eyebrow", 80);
  const title = requiredText(formData, "title", 180);
  const description = requiredText(formData, "description", 500);
  const ctaLabel = requiredText(formData, "cta_label", 60);
  const ctaHref = requiredText(formData, "cta_href", 300);
  const altText = requiredText(formData, "alt_text", 180);
  const imagePosition = String(formData.get("image_position") ?? "center");
  const imagePositionX = Number(String(formData.get("image_position_x") ?? "50"));
  const imagePositionY = Number(String(formData.get("image_position_y") ?? "50"));
  const isActive = formData.get("is_active") === "on";

  if (
    !eyebrow || !title || !description || !ctaLabel || !ctaHref || !altText ||
    !POSITIONS.has(imagePosition) ||
    !Number.isInteger(imagePositionX) || imagePositionX < 0 || imagePositionX > 100 ||
    !Number.isInteger(imagePositionY) || imagePositionY < 0 || imagePositionY > 100
  ) {
    redirect(PATH + "?error=invalid_fields");
  }
  if (!ctaHref.startsWith("/")) redirect(PATH + "?error=invalid_link");

  const admin = createAdminClient();
  const { data: current } = await admin
    .from("home_editorial_settings")
    .select("storage_path,image_width,image_height,video_desktop_path,video_tablet_path,video_mobile_path")
    .eq("id", true)
    .maybeSingle();

  let storagePath = current?.storage_path ?? null;
  let imageWidth = current?.image_width ?? null;
  let imageHeight = current?.image_height ?? null;
  const file = formData.get("file");

  if (file instanceof File && file.size > 0) {
    const validation = validateHomeMediaFile({ type: file.type, size: file.size });
    if (!validation.valid) redirect(PATH + "?error=invalid_image");

    const signature = await validateImageSignature(file);
    if (!signature.valid) redirect(PATH + "?error=invalid_image");

    const dimensions = await readImageDimensions(file);

    const nextPath = buildHomeEditorialImagePath(file.type);
    const { error: uploadError } = await admin.storage
      .from(HOME_MEDIA_BUCKET)
      .upload(nextPath, file, {
        contentType: file.type,
        cacheControl: "31536000",
      });

    if (uploadError) redirect(PATH + "?error=upload_failed");

    storagePath = nextPath;
    imageWidth = dimensions?.width ?? null;
    imageHeight = dimensions?.height ?? null;
  }

  // Enviar uma foto nova significa que a seção volta a mostrar foto.
  const switchesToPhoto = storagePath !== (current?.storage_path ?? null);

  const { error } = await admin
    .from("home_editorial_settings")
    .upsert({
      id: true,
      eyebrow,
      title,
      description,
      cta_label: ctaLabel,
      cta_href: ctaHref,
      storage_path: storagePath,
      alt_text: altText,
      image_position: imagePosition,
      image_position_x: imagePositionX,
      image_position_y: imagePositionY,
      is_active: isActive,
      image_width: imageWidth,
      image_height: imageHeight,
      ...(switchesToPhoto
        ? { video_desktop_path: null, video_tablet_path: null, video_mobile_path: null }
        : {}),
    });

  if (error) {
    if (storagePath && storagePath !== current?.storage_path) {
      await admin.storage.from(HOME_MEDIA_BUCKET).remove([storagePath]);
    }
    redirect(PATH + "?error=save_failed");
  }

  if (current?.storage_path && storagePath !== current.storage_path) {
    const { error: removeError } = await admin.storage
      .from(HOME_MEDIA_BUCKET)
      .remove([current.storage_path]);
    if (removeError) console.error("[editorial] Falha ao remover mídia anterior:", removeError);
  }

  if (switchesToPhoto) await removeUploadedVideos(current);

  await logAdminAction(userId, "home_editorial.update", "home_editorial", "primary", {
    is_active: isActive,
    storage_path: storagePath,
    image_width: imageWidth,
    image_height: imageHeight,
    image_position_x: imagePositionX,
    image_position_y: imagePositionY,
  });

  revalidatePath("/");
  revalidatePath(PATH);
  redirect(PATH + "?saved=1");
}

// ---------------------------------------------------------------------------
// Vídeo em loop no lugar da foto (uma versão para computador, tablet e celular)
// ---------------------------------------------------------------------------

const VIDEO_VIEWPORTS: HeroVideoViewport[] = ["desktop", "tablet", "mobile"];

type EditorialVideoPaths = Record<HeroVideoViewport, string>;

type CurrentVideos = {
  video_desktop_path: string | null;
  video_tablet_path: string | null;
  video_mobile_path: string | null;
} | null;

function isExpectedEditorialVideoPath(viewport: HeroVideoViewport, path: string) {
  return (
    typeof path === "string" &&
    path.startsWith(`home-editorial/video/${viewport}/`) &&
    path.endsWith(".mp4") &&
    !path.includes("..")
  );
}

/** Remove do Storage os vídeos enviados pelo painel (os do próprio site ficam). */
async function removeUploadedVideos(current: CurrentVideos) {
  if (!current) return;
  const paths = [current.video_desktop_path, current.video_tablet_path, current.video_mobile_path]
    .filter((path): path is string => typeof path === "string" && !path.startsWith("/"));
  if (!paths.length) return;
  const { error } = await createAdminClient().storage.from(HOME_MEDIA_BUCKET).remove(paths);
  if (error) console.error("[editorial] Falha ao remover vídeos antigos:", error);
}

async function getCurrentVideos(): Promise<CurrentVideos> {
  const { data } = await createAdminClient()
    .from("home_editorial_settings")
    .select("video_desktop_path,video_tablet_path,video_mobile_path")
    .eq("id", true)
    .maybeSingle();
  return data;
}

export async function prepareEditorialVideoUploads() {
  await requireAdminSession();
  const admin = createAdminClient();
  const uploads = {} as Record<HeroVideoViewport, { path: string; token: string }>;

  for (const viewport of VIDEO_VIEWPORTS) {
    const path = buildEditorialVideoPath(viewport);
    const { data, error } = await admin.storage
      .from(HOME_MEDIA_BUCKET)
      .createSignedUploadUrl(path);

    if (error || !data?.token) {
      console.error(`[prepareEditorialVideoUploads] Falha em ${viewport}:`, error);
      return { ok: false as const, error: "signed_url_failed" };
    }
    uploads[viewport] = { path, token: data.token };
  }

  return { ok: true as const, uploads };
}

export async function cleanupEditorialVideoUploads(paths: string[]) {
  await requireAdminSession();
  const safePaths = paths.filter((path) =>
    VIDEO_VIEWPORTS.some((viewport) => isExpectedEditorialVideoPath(viewport, path))
  );
  if (!safePaths.length) return;
  const { error } = await createAdminClient().storage.from(HOME_MEDIA_BUCKET).remove(safePaths);
  if (error) console.error("[cleanupEditorialVideoUploads] Falha ao limpar uploads:", error);
}

export async function finalizeEditorialVideoUploads(paths: EditorialVideoPaths) {
  const userId = await requireAdminSession();

  for (const viewport of VIDEO_VIEWPORTS) {
    if (!isExpectedEditorialVideoPath(viewport, paths?.[viewport])) {
      return { ok: false as const, error: "invalid_video_path" };
    }
  }

  const current = await getCurrentVideos();
  const { error } = await createAdminClient()
    .from("home_editorial_settings")
    .update({
      video_desktop_path: paths.desktop,
      video_tablet_path: paths.tablet,
      video_mobile_path: paths.mobile,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);

  if (error) {
    console.error("[finalizeEditorialVideoUploads] Falha ao salvar:", error);
    return { ok: false as const, error: "save_failed" };
  }

  await removeUploadedVideos(current);
  await logAdminAction(userId, "home_editorial.upload_video", "home_editorial", "primary", { ...paths });
  revalidatePath("/");
  revalidatePath(PATH);
  return { ok: true as const };
}

export async function useEditorialPhoto() {
  const userId = await requireAdminSession();
  const current = await getCurrentVideos();

  const { error } = await createAdminClient()
    .from("home_editorial_settings")
    .update({
      video_desktop_path: null,
      video_tablet_path: null,
      video_mobile_path: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", true);

  if (error) redirect(PATH + "?error=save_failed");

  await removeUploadedVideos(current);
  await logAdminAction(userId, "home_editorial.use_photo", "home_editorial", "primary", {});
  revalidatePath("/");
  revalidatePath(PATH);
  redirect(PATH + "?saved=photo");
}
