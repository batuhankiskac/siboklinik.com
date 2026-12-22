import { unstable_rethrow } from "next/navigation";

export const ACTION_FAILED_MESSAGE =
  "İşlem tamamlanamadı. Bağlantınızı kontrol edip tekrar deneyin. Sorun sürerse yeni bir sekmede giriş yapıp bu sayfadan tekrar deneyin.";

// A server action call can fail before the action itself runs (network error,
// new deployment, request too large). Without this wrapper useActionState
// throws that error to the error boundary, which unmounts the form and loses
// everything typed into it. Next.js control-flow errors (redirect) pass through.
export function guardAction<State extends { error?: string }>(
  action: (state: Awaited<State>, formData: FormData) => Promise<State>,
): (state: Awaited<State>, formData: FormData) => Promise<State> {
  return async (state, formData) => {
    try {
      return await action(state, formData);
    } catch (error) {
      unstable_rethrow(error);
      console.error("Admin isteği gönderilemedi:", error);
      return { error: ACTION_FAILED_MESSAGE } as State;
    }
  };
}
