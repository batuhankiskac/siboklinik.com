import { notFound } from "next/navigation";
import { AdminForm } from "@/components/admin/AdminForm";
import ServiceFields from "@/components/admin/ServiceFields";
import { requireAdmin } from "@/lib/auth";
import { getServiceForAdmin } from "@/lib/content-admin-read";
import { updateService } from "../../../actions";

export default async function EditServicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdmin();
  const { id } = await params;
  const service = await getServiceForAdmin(id);
  if (!service) notFound();

  return (
    <AdminForm
      title="Hizmeti Düzenle"
      action={updateService.bind(null, id)}
      submitLabel="Güncelle"
      isEdit
    >
      <ServiceFields service={service} />
    </AdminForm>
  );
}
