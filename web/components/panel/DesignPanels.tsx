"use client";

import { useState } from "react";
import { useConfigurator } from "@/components/configurator/ConfiguratorProvider";
import { Card, ConfirmButton, GhostButton } from "@/components/ui/controls";
import { LocalTime } from "@/components/ui/LocalTime";
import { formatMoney } from "@/components/ui/money";
import type { ConfigurationSummary } from "@/lib/domain/saved-configuration";
import { saveStatus, type Activity } from "@/lib/state/configurator-store";

const ACTIVITY_LABEL: Record<Activity, string> = {
  saving: "Saving…",
  opening: "Opening…",
  deleting: "Deleting…",
};

function Status() {
  const status = useConfigurator(saveStatus);
  const activity = useConfigurator((state) => state.activity);
  const updatedAt = useConfigurator((state) => state.saved?.updatedAt);

  if (activity) return <span className="text-xs text-muted">{ACTIVITY_LABEL[activity]}</span>;
  if (status === "unsaved") {
    return (
      <span className="flex items-center gap-1.5 text-xs text-amber-300">
        <span className="size-1.5 rounded-full bg-amber-400" />
        Unsaved changes
      </span>
    );
  }
  if (status === "saved" && updatedAt) {
    return (
      <span className="text-xs text-accent">
        Saved <LocalTime iso={updatedAt} />
      </span>
    );
  }
  return <span className="text-xs text-muted">Not saved yet</span>;
}

function CopyLinkButton({ id }: { id: string }) {
  const [label, setLabel] = useState("Copy link");

  const copy = async () => {
    const copied = await navigator.clipboard
      .writeText(`${window.location.origin}/?id=${id}`)
      .then(() => true)
      .catch(() => false);
    setLabel(copied ? "Link copied" : "Copy failed");
    setTimeout(() => setLabel("Copy link"), 2000);
  };

  return <GhostButton onClick={() => void copy()}>{label}</GhostButton>;
}

function DesignRow({ design }: { design: ConfigurationSummary }) {
  const current = useConfigurator((state) => state.saved?.id === design.id);
  const status = useConfigurator(saveStatus);
  const busy = useConfigurator((state) => state.activity !== null);
  const open = useConfigurator((state) => state.open);
  const remove = useConfigurator((state) => state.remove);

  return (
    <li className={`rounded-lg border px-3 py-2 ${current ? "border-accent" : "border-border"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium">{design.name}</span>
        <span className="flex shrink-0 gap-2">
          <ConfirmButton
            confirmLabel="Discard changes?"
            guard={status === "unsaved"}
            disabled={busy || (current && status === "saved")}
            onConfirm={() => void open(design.id)}
          >
            {current ? "Revert" : "Open"}
          </ConfirmButton>
          <ConfirmButton
            tone="danger"
            confirmLabel="Delete?"
            disabled={busy}
            onConfirm={() => void remove(design.id)}
          >
            Delete
          </ConfirmButton>
        </span>
      </div>
      <p className="mt-1 flex justify-between gap-2 text-xs text-muted">
        <span className="font-mono tabular-nums">
          {design.width} × {design.height} × {design.depth} · {design.columns} col
        </span>
        <span className="font-mono tabular-nums text-foreground">{formatMoney(design.priceCents)}</span>
      </p>
      <p className="mt-0.5 text-xs text-muted">
        <LocalTime iso={design.updatedAt} />
      </p>
    </li>
  );
}

export function DesignPanel() {
  const name = useConfigurator((state) => state.name);
  const saved = useConfigurator((state) => state.saved);
  const status = useConfigurator(saveStatus);
  const activity = useConfigurator((state) => state.activity);
  const notice = useConfigurator((state) => state.notice);
  const setName = useConfigurator((state) => state.setName);
  const save = useConfigurator((state) => state.save);
  const saveCopy = useConfigurator((state) => state.saveCopy);
  const startNew = useConfigurator((state) => state.startNew);
  const dismissNotice = useConfigurator((state) => state.dismissNotice);

  const busy = activity !== null;

  return (
    <Card title="Design" action={<Status />}>
      <div className="flex gap-2">
        <input
          aria-label="Design name"
          value={name}
          maxLength={60}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") void save();
          }}
          className="min-w-0 flex-1 rounded-md border border-border bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-accent"
        />
        <GhostButton tone="accent" disabled={busy || status === "saved"} onClick={() => void save()}>
          Save
        </GhostButton>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {saved && (
          <GhostButton disabled={busy} onClick={() => void saveCopy()}>
            Save as copy
          </GhostButton>
        )}
        {saved && <CopyLinkButton id={saved.id} />}
        <span className="ml-auto">
          <ConfirmButton
            confirmLabel="Discard?"
            guard={status === "unsaved"}
            disabled={busy || status === "new"}
            onConfirm={startNew}
          >
            New
          </ConfirmButton>
        </span>
      </div>

      {notice && (
        <p
          role="alert"
          className="mt-3 flex items-start justify-between gap-2 rounded-md border border-amber-400/40 bg-amber-400/10 px-2.5 py-2 text-xs text-amber-200"
        >
          {notice}
          <button type="button" aria-label="Dismiss" onClick={dismissNotice} className="leading-none hover:text-foreground">
            ×
          </button>
        </p>
      )}
    </Card>
  );
}

export function SavedDesignsPanel() {
  const designs = useConfigurator((state) => state.designs);

  return (
    <Card title="Saved designs" action={<span className="text-xs text-muted">Prices from the server</span>}>
      {designs.length === 0 ? (
        <p className="text-sm text-muted">Nothing saved yet.</p>
      ) : (
        <ul className="space-y-2">
          {designs.map((design) => (
            <DesignRow key={design.id} design={design} />
          ))}
        </ul>
      )}
    </Card>
  );
}
