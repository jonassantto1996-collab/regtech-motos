-- Destaque da Home: vídeo em loop no lugar da foto, com uma versão para
-- computador, tablet e celular (mesmo esquema do vídeo do Hero).
-- O vídeo só aparece quando as três versões estão preenchidas. Caminhos que
-- começam com "/" são arquivos do próprio site (public/); os demais ficam no
-- bucket home-media.
alter table public.home_editorial_settings
  add column if not exists video_desktop_path text,
  add column if not exists video_tablet_path text,
  add column if not exists video_mobile_path text;

-- Vídeo inicial: as motos no showroom (arquivos em public/videos/destaque).
update public.home_editorial_settings
set video_desktop_path = '/videos/destaque/desktop.mp4',
    video_tablet_path  = '/videos/destaque/tablet.mp4',
    video_mobile_path  = '/videos/destaque/mobile.mp4',
    updated_at = now()
where id = true
  and video_desktop_path is null;
