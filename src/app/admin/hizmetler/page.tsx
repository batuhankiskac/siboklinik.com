import AdminContentList from "@/components/admin/AdminContentList";
import { getStoredServices } from "@/lib/content";
import { deleteService } from "../actions";

// Yalnız Firestore'daki belgeler listelenir; public sayfalardaki sabit yedek
// liste (src/data/hizmetler.json) burada düzenlenemez.
export default async function ServicesAdminPage() {
  const services = await getStoredServices();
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
