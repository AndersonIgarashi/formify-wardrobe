import { MATERIALS } from "@/lib/domain/materials";
import {
  ConfigurationIdSchema,
  summarize,
  type ConfigurationSummary,
  type SavedConfiguration,
} from "@/lib/domain/saved-configuration";
import { openConfigurations } from "./configurations";

export interface InitialState {
  saved: SavedConfiguration | null;
  designs: ConfigurationSummary[];
  notice: string | null;
}

/**
 * What the page needs for its first paint, read straight from the repository: a server
 * component has no reason to call its own API over HTTP. A database failure degrades to an
 * empty, usable configurator instead of an error page.
 */
export async function loadInitialState(requestedId: string | undefined): Promise<InitialState> {
  try {
    const repository = await openConfigurations();
    const id = ConfigurationIdSchema.safeParse(requestedId);
    const [saved, records] = await Promise.all([
      id.success ? repository.find(id.data) : null,
      repository.list(),
    ]);
    const designs = records.map((record) => summarize(record, MATERIALS));
    const missing = requestedId !== undefined && saved === null;
    return { saved, designs, notice: missing ? "The design in this link no longer exists." : null };
  } catch (error) {
    console.error(error);
    return {
      saved: null,
      designs: [],
      notice: "Saved designs are unavailable right now. You can keep designing.",
    };
  }
}
