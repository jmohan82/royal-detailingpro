import { ChevronRight, Tag } from "lucide-react";
import Link from "next/link";

import { AppHeader } from "@/components/layout/app-header";
import { PageGuard } from "@/components/layout/page-guard";
import { BusinessProfileForm } from "@/components/settings/business-profile-form";
import { PlanCard } from "@/components/settings/plan-card";
import { Card } from "@/components/ui/card";

export default function SettingsPage() {
  return (
    <PageGuard page="settings">
      <div className="min-h-dvh bg-muted/20">
        <AppHeader title="Store Settings" />
        <main className="mx-auto flex max-w-lg flex-col gap-4 px-4 py-4 pb-24">
          <Link href="/settings/offers">
            <Card className="flex-row items-center gap-3 px-4 py-3">
              <Tag className="size-5 shrink-0 text-muted-foreground" />
              <div className="flex flex-1 flex-col">
                <span className="text-sm font-medium">Offers</span>
                <span className="text-xs text-muted-foreground">Prepaid visit passes you sell at billing</span>
              </div>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </Card>
          </Link>
          <PlanCard />
          <BusinessProfileForm />
        </main>
      </div>
    </PageGuard>
  );
}
