import AdminContentList from "@/components/admin/AdminContentList";
import { requireAdmin } from "@/lib/auth";
import { listStoredVideos } from "@/lib/content-admin-read";
import { videoThumbnail } from "@/lib/youtube";
import { deleteVideo } from "../actions";

export default async function VideosAdminPage() {
  await requireAdmin();
  const videos = await listStoredVideos();
  return (
    <AdminContentList
      title="Videolar"
      addHref="/admin/videolar/ekle"
      addLabel="Yeni Video Ekle"
      emptyText="Henüz eklenmiş bir video yok."
      deleteAction={deleteVideo}
      items={videos.map((video) => ({
        id: video.id,
        title: video.title,
        imageUrl: videoThumbnail(video),
      }))}
    />
  );
}
