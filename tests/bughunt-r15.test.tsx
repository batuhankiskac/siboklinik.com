// Regression tests for bug hunt round 15 (see .bughunt/ledger.md).
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import AdminActionForm from "@/components/admin/AdminActionForm";
import { ApprovalActions } from "@/components/admin/ApprovalActions";
import DeleteContentForm from "@/components/admin/DeleteContentForm";
import { UnscheduleForm } from "@/components/admin/UnscheduleForm";

vi.mock("@/app/admin/actions", () => ({
  approveArticleAction: vi.fn(),
  rejectArticleAction: vi.fn(),
  unscheduleArticleAction: vi.fn(),
}));

// Until React is ready a submit is either replayed without the confirmation or
// handled by the browser, which drops the typed text.
it.each([
  ["BH-59 delete", <DeleteContentForm key="d" id="a" deleteAction={vi.fn()} />],
  ["BH-60 save", <AdminActionForm key="s" action={vi.fn()} submitLabel="Kaydet"><input name="title" /></AdminActionForm>],
  ["BH-61 approve", <ApprovalActions key="a" id="a" version="" />],
  ["BH-61 unschedule", <UnscheduleForm key="u" id="a" />],
])("%s cannot be submitted before the page is ready", (_name, form) => {
  const buttons = renderToStaticMarkup(form).match(/<button type="submit"[^>]*>/g);
  expect(buttons).toHaveLength(1);
  expect(buttons![0]).toContain("disabled");
});
