import type { Service } from "@/types/content";
import { AdminFormField, AdminImageField } from "./AdminForm";
import styles from "./AdminForm.module.css";

export default function ServiceFields({ service }: { service?: Service }) {
  return (
    <>
      {service && (
        <input type="hidden" name="version" value={service.updatedAt ?? ""} />
      )}
      <AdminFormField label="Başlık" htmlFor="title">
        <input
          type="text"
          id="title"
          name="title"
          defaultValue={service?.title}
          maxLength={160}
          required
          className={styles.input}
        />
      </AdminFormField>
      <AdminFormField label="Açıklama (Markdown)" htmlFor="description">
        <textarea
          id="description"
          name="description"
          rows={service ? 14 : 12}
          defaultValue={service?.description}
          required
          className={styles.textarea}
        />
      </AdminFormField>
      <AdminImageField
        label="Görsel"
        isEdit={Boolean(service)}
        currentImageUrl={service?.imageUrl}
        currentImageAlt={service ? `${service.title} mevcut görseli` : ""}
      />
    </>
  );
}
