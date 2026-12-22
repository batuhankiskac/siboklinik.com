import Header from "@/components/Header";
import Footer from "@/components/Footer";
import NotFoundContent from "@/components/NotFoundContent";
import AnalyticsConsent from "@/components/AnalyticsConsent";
import { CONSENT_DEFAULT_SCRIPT } from "@/lib/consent";

// Keeps the footer year current without a new deployment.
export const revalidate = 300;

// Eşleşmeyen URL'ler (site) düzenine girmez; başlık ve alt bilgi burada eklenir.
// Alt bilgideki "Çerez tercihleri" düğmesi ve iletişim sayacı AnalyticsConsent
// olmadan çalışmaz.
export default function RootNotFound() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: CONSENT_DEFAULT_SCRIPT }} />
      <Header />
      <NotFoundContent />
      <Footer />
      <AnalyticsConsent />
    </>
  );
}
