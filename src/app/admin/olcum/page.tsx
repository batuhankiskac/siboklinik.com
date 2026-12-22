import { requireAdmin } from "@/lib/auth";
import { articlePath, getArticles, getServices, servicePath } from "@/lib/content";
import { symptoms } from "@/lib/static-content";
import { readContactSummary } from "@/lib/contact-stats-server";
import { parseGroup, parsePeriod, periodDates } from "@/lib/contact-stats";
import listStyles from "@/components/admin/AdminContentList.module.css";
import OlcumView from "./OlcumView";

export const dynamic = "force-dynamic";

async function pageTitles(): Promise<Record<string, string>> {
  try {
    const [articles, services] = await Promise.all([getArticles(), getServices()]);
    return {
      ...Object.fromEntries(symptoms.map((s) => [`/belirtiler/${s.id}`, s.title])),
      ...Object.fromEntries(articles.map((a) => [articlePath(a), a.title])),
      ...Object.fromEntries(services.map((s) => [servicePath(s), s.title])),
    };
  } catch {
    // Without titles the addresses are shown.
    return {};
  }
}

export default async function MeasurementPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdmin();
  const query = await searchParams;
  const period = parsePeriod(query.gun);
  const group = parseGroup(query.grup);
  let data: Awaited<ReturnType<typeof load>> | null = null;
  try {
    data = await load(period);
  } catch {
    data = null;
  }
  if (!data) {
    return (
      <section className={listStyles.container}>
        <div className={listStyles.header}>
          <h1 className={listStyles.title}>Ölçüm</h1>
        </div>
        <p className={listStyles.empty}>Ölçüm verileri okunamadı.</p>
      </section>
    );
  }
  return (
    <OlcumView
      {...data}
      period={period}
      group={group}
      dates={periodDates(period)}
    />
  );
}

async function load(period: number) {
  const [current, previous, titles] = await Promise.all([
    readContactSummary(period),
    readContactSummary(period, period),
    pageTitles(),
  ]);
  return { current, previous, titles };
}
