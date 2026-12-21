import AdminContentList from "@/components/admin/AdminContentList";
import { requireAdmin } from "@/lib/auth";
import { listStoredServices } from "@/lib/content-admin-read";
import { deleteService } from "../actions";

// Yalnız Firestore'daki belgeler listelenir; public sayfalardaki sabit yedek
// liste (src/data/hizmetler.json) burada düzenlenemez.
export default async function ServicesAdminPage() {
  await requireAdmin();
  const services = await listStoredServices();
  return (
    <AdminContentList
      title="Hizmetler"
      addHref="/admin/hizmetler/ekle"
      addLabel="Yeni Hizmet Ekle"
      emptyText="Henüz eklenmiş bir hizmet yok. Bu durumda sitede sabit yedek hizmet listesi gösterilir."
      deleteAction={deleteService}
      items={services.map((service) => ({
        id: service.id,
        title: service.title,
        description: service.description,
        imageUrl: service.imageUrl,
        editHref: `/admin/hizmetler/duzenle/${service.id}`,
      }))}
    />
  );
}
