import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense } from "react";

// The imported app reads browser storage and starts Google sign-in on load,
// so it only ever renders in the browser.
const TitanApp = lazy(() => import("../features/titan/TitanApp"));

const TITLE = "Tra cứu mã số thuế & báo giá | Vật Liệu Titan";
const DESCRIPTION =
  "Tra cứu doanh nghiệp theo mã số thuế, sao chép thông tin, lưu vào danh sách khách hàng và tạo báo giá PDF.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-muted">
      Đang tải…
    </div>
  );
}

function Index() {
  return (
    <ClientOnly fallback={<Loading />}>
      <Suspense fallback={<Loading />}>
        <TitanApp />
      </Suspense>
    </ClientOnly>
  );
}
