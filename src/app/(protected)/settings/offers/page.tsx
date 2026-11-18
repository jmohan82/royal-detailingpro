import { AppHeader } from "@/components/layout/app-header";
import { PageGuard } from "@/components/layout/page-guard";
import { OffersScreen } from "@/components/offers/offers-screen";

export default function OffersSettingsPage() {
  return (
    <PageGuard page="settings">
      <div className="min-h-dvh bg-muted/20">
        <AppHeader title="Offers" />
        <main className="mx-auto max-w-lg px-4 py-4 pb-24">
          <OffersScreen />
        </main>
      </div>
    </PageGuard>
  );
}
