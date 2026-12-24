import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import ContentDetail from "@/components/ContentDetail";
import { getServices, resolveServiceParam, servicePath } from "@/lib/content";
import { pageMetadata } from "@/lib/metadata";
import { otherServices } from "@/lib/related";
import { serviceSchema } from "@/lib/schema";
import { excerpt } from "@/lib/text";

type PageProps = { params: Promise<{ id: string }> };

// Build'de Firestore'a gidilmez; detay sayfaları ilk istekte üretilip ISR ile
// önbelleğe alınır. Bilinmeyen kimlikler notFound() ile 404 döner. Hizmetler
// admin panelinden (Firestore `services`) gelir; koleksiyon boş veya okunamazsa
// src/data/hizmetler.json kullanılır (bkz. lib/services.ts).
export function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const resolved = await resolveServiceParam(id);
  if (!resolved) notFound();
  // A Firestore id URL moves permanently to the slug URL.
  if (resolved.redirectTo) permanentRedirect(resolved.redirectTo);
  const { service } = resolved;

  return pageMetadata({
    title: service.title,
    description: excerpt(service.description),
    path: servicePath(service),
    image: service.imageUrl,
  });
}

// Bu rotayı saran bir loading.tsx/Suspense yoktur; notFound() yanıt akışı
// başlamadan çalışır ve gerçek 404 durum kodu döner.
export default async function ServiceDetailPage({ params }: PageProps) {
  const { id } = await params;
  const resolved = await resolveServiceParam(id);
  if (!resolved) notFound();
  if (resolved.redirectTo) permanentRedirect(resolved.redirectTo);
  const { service } = resolved;
  const path = servicePath(service);

  return (
    <ContentDetail
      backHref="/hizmetler"
      backLabel="Hizmetlere Dön"
      eyebrow="Hizmet"
      isService
      title={service.title}
      imageUrl={service.imageUrl}
      imageAlt={`${service.title} hizmeti`}
      schema={serviceSchema({
        path,
        title: service.title,
        description: excerpt(service.description),
        imageUrl: service.imageUrl,
        createdAt: service.createdAt,
        updatedAt: service.updatedAt,
      })}
      markdown={service.description}
      moreServices={otherServices(service, await getServices()).map((item) => ({
        href: servicePath(item),
        title: item.title,
      }))}
    />
  );
}
