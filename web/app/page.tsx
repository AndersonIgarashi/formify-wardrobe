import { Suspense, type ReactNode } from "react";
import { ConfiguratorProvider } from "@/components/configurator/ConfiguratorProvider";
import { ShareLinkSync } from "@/components/configurator/ShareLinkSync";
import { AlertsPanel } from "@/components/panel/AlertsPanel";
import { ColumnsPanel } from "@/components/panel/ColumnsPanel";
import { DesignPanel, SavedDesignsPanel } from "@/components/panel/DesignPanels";
import { DimensionsPanel } from "@/components/panel/DimensionsPanel";
import { FrontViewPanel } from "@/components/panel/FrontViewPanel";
import { MaterialsPanel } from "@/components/panel/MaterialsPanel";
import { PanelTabs, TotalBar } from "@/components/panel/PanelTabs";
import { PricePanel } from "@/components/panel/PricePanel";
import { ViewToolbar } from "@/components/viewer/ViewToolbar";
import { Viewer } from "@/components/viewer/Viewer";
import { MATERIALS } from "@/lib/domain/materials";
import { loadInitialState } from "@/lib/server/initial-state";

type SearchParams = PageProps<"/">["searchParams"];

function Frame({ viewer, children }: { viewer: ReactNode; children?: ReactNode }) {
  return (
    <main className="flex h-dvh flex-col bg-background lg:flex-row max-lg:landscape:flex-row">
      <section className="relative min-h-[60dvh] flex-1">{viewer}</section>
      <aside className="flex w-full flex-col gap-4 overflow-y-auto scroll-smooth border-border bg-panel p-5 motion-reduce:scroll-auto lg:w-95 lg:border-l max-lg:landscape:w-95 max-lg:landscape:border-l">
        <header>
          <h1 className="text-lg font-semibold">Wardrobe Configurator</h1>
          <p className="text-sm text-muted">Parametric wardrobe with procedural wood</p>
        </header>
        {children}
      </aside>
    </main>
  );
}

async function Configurator({ searchParams }: { searchParams: SearchParams }) {
  const { id } = await searchParams;
  const initial = await loadInitialState(typeof id === "string" ? id : undefined);

  return (
    <ConfiguratorProvider key={initial.saved?.id ?? "new"} catalog={MATERIALS} {...initial}>
      <ShareLinkSync />
      <Frame
        viewer={
          <>
            <Viewer />
            <ViewToolbar />
          </>
        }
      >
        <DesignPanel />
        <PanelTabs
          panels={{
            edit: (
              <>
                <DimensionsPanel />
                <MaterialsPanel />
                <FrontViewPanel />
                <ColumnsPanel />
              </>
            ),
            price: <PricePanel />,
            alerts: <AlertsPanel />,
            designs: <SavedDesignsPanel />,
          }}
        />
        <TotalBar />
      </Frame>
    </ConfiguratorProvider>
  );
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense
      fallback={
        <Frame
          viewer={
            <div className="absolute inset-0 grid place-items-center text-sm text-muted">Loading design…</div>
          }
        />
      }
    >
      <Configurator searchParams={searchParams} />
    </Suspense>
  );
}
