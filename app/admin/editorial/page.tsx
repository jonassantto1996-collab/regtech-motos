import { redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { getHomeMediaUrl } from "@/lib/supabase/storage";
import { AdminShell } from "../AdminShell";
import { saveHomeEditorial, useEditorialPhoto } from "./actions";
import EditorialVideoUploadForm from "./EditorialVideoUploadForm";
import { requireAdminSession } from "../products/actions";
import { EditorialCropEditor } from "./EditorialCropEditor";
import "../admin.css";
import "./editorial.css";

const errors: Record<string,string> = {
  invalid_fields: "Revise os campos obrigatórios.",
  invalid_link: "O link do botão deve começar com /.",
  invalid_image: "Use JPEG, PNG ou WebP de até 15 MB.",

  upload_failed: "Não foi possível enviar a imagem.",
  save_failed: "Não foi possível salvar o destaque da Home.",
};

export default async function EditorialAdminPage({
  searchParams,
}: {
  searchParams: Promise<{error?:string;saved?:string}>;
}) {
  await requireAdminSession();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/admin/login");

  const admin = createAdminClient();
  const { data: settings } = await admin
    .from("home_editorial_settings")
    .select("eyebrow,title,description,cta_label,cta_href,storage_path,alt_text,image_position,image_position_x,image_position_y,is_active,image_width,image_height,video_desktop_path,video_tablet_path,video_mobile_path")
    .eq("id", true)
    .maybeSingle();

  const params = await searchParams;
  const videoPaths =
    settings?.video_desktop_path && settings.video_tablet_path && settings.video_mobile_path
      ? [
          ["Computador", settings.video_desktop_path],
          ["Tablet", settings.video_tablet_path],
          ["Celular", settings.video_mobile_path],
        ]
      : null;
  const imageSrc = settings?.storage_path
    ? getHomeMediaUrl(settings.storage_path)
    : "/regtech-entrega-home.webp";

  return (
    <AdminShell active="editorial" email={data.claims.email}>
      <main className="admin-content admin-page">
        <div className="page-heading">
          <div>
            <span>HOME</span>
            <h1>Destaque da Home</h1>
            <p>Controle a seção “Uma nova experiência” e substitua a foto sem alterar o código do site.</p>
          </div>
        </div>

        {params.error && <p className="admin-alert error">{errors[params.error] ?? "Ocorreu um erro."}</p>}
        {params.saved && <p className="admin-alert success">Destaque atualizado com sucesso.</p>}

        <section className="panel hero-settings-card editorial-video-card">
          <h2>Vídeo no lugar da foto</h2>
          <p>
            {videoPaths
              ? "Agora a seção mostra este vídeo, sem som e repetindo sem parar. O site escolhe sozinho a versão certa para computador, tablet e celular (Android ou iPhone)."
              : "Hoje a seção mostra a foto abaixo. Envie as três versões do vídeo para ele aparecer no lugar da foto, repetindo sem parar."}
          </p>

          {videoPaths && (
            <>
              <div className="hero-video-grid editorial-video-grid">
                {videoPaths.map(([label, path]) => (
                  <div key={label}>
                    <strong>{label}</strong>
                    <video src={getHomeMediaUrl(path)} autoPlay loop muted playsInline preload="metadata" />
                  </div>
                ))}
              </div>
              <form action={useEditorialPhoto}>
                <button type="submit" className="admin-secondary-button">Tirar o vídeo e voltar a usar a foto</button>
              </form>
            </>
          )}

          <h3>{videoPaths ? "Trocar o vídeo" : "Enviar vídeo"}</h3>
          <EditorialVideoUploadForm />
        </section>

        <section className="panel editorial-admin-card">
          <form action={saveHomeEditorial} className="editorial-admin-layout">
            <EditorialCropEditor
              imageSrc={imageSrc}
              altText={settings?.alt_text ?? "Entrega Regtech Motors"}
              initialX={settings?.image_position_x ?? 50}
              initialY={settings?.image_position_y ?? 50}
              resolutionLabel={
                settings?.image_width && settings?.image_height
                  ? `${settings.image_width} × ${settings.image_height}px`
                  : "Imagem atual de fallback"
              }
            />

            <div className="editorial-admin-form">
              <div className="store-form-heading">
                <div>
                  <span>CONTEÚDO EDITORIAL</span>
                  <h2>{videoPaths ? "Texto da seção (e foto reserva)" : "Imagem e texto da seção"}</h2>
                  <p>{videoPaths ? "Enquanto o vídeo estiver ativo, a foto fica guardada. Enviar uma foto nova aqui tira o vídeo e volta a mostrar foto." : "Você pode usar qualquer foto e conferir o enquadramento em tempo real antes de salvar."}</p>
                </div>
              </div>

              <input type="hidden" name="image_position" value="center" />

              <div className="editorial-grid">
                <label className="admin-field">Linha de apoio<input className="admin-control" name="eyebrow" required maxLength={80} defaultValue={settings?.eyebrow ?? "Mobilidade elétrica"} /></label>
                <label className="admin-field editorial-wide">Título<input className="admin-control" name="title" required maxLength={180} defaultValue={settings?.title ?? "Uma nova experiência para se movimentar."} /></label>
                <label className="admin-field editorial-wide">Descrição<textarea className="admin-control admin-textarea" name="description" required maxLength={500} defaultValue={settings?.description ?? "Explore os modelos elétricos disponíveis, conheça os detalhes de cada moto e escolha qual deseja consultar com a equipe Regtech."} /></label>
                <label className="admin-field">Texto do botão<input className="admin-control" name="cta_label" required maxLength={60} defaultValue={settings?.cta_label ?? "Comparar modelos"} /></label>
                <label className="admin-field">Link do botão<input className="admin-control" name="cta_href" required maxLength={300} defaultValue={settings?.cta_href ?? "/products"} /></label>
                <label className="admin-field editorial-wide">Texto alternativo<input className="admin-control" name="alt_text" required maxLength={180} defaultValue={settings?.alt_text ?? "Entrega de uma moto elétrica a cliente na Regtech Motors"} /></label>
              </div>

              <label className="form-check">
                <input type="checkbox" name="is_active" defaultChecked={settings?.is_active ?? true} />
                Exibir esta seção na Home.
              </label>

              <button className="admin-primary-button" type="submit">Salvar destaque da Home</button>
            </div>
          </form>
        </section>
      </main>
    </AdminShell>
  );
}
