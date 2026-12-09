"use client";

import { useSyncExternalStore } from "react";

const FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const never = () => () => {};

/** Empty on the server and during hydration: the server does not know the reader's time zone. */
export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    never,
    () => FORMAT.format(new Date(iso)),
    () => "",
  );
  return <time dateTime={iso}>{text}</time>;
}
