import { z } from "zod";
import {
  ApiErrorSchema,
  ConfigurationSummarySchema,
  SavedConfigurationSchema,
  type ApiIssue,
  type ConfigurationInput,
  type ConfigurationSummary,
  type SavedConfiguration,
} from "@/lib/domain/saved-configuration";

export interface ConfigurationsApi {
  list(): Promise<ConfigurationSummary[]>;
  read(id: string): Promise<SavedConfiguration>;
  create(input: ConfigurationInput): Promise<SavedConfiguration>;
  update(id: string, input: ConfigurationInput): Promise<SavedConfiguration>;
  remove(id: string): Promise<void>;
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: ApiIssue[] = [],
  ) {
    super(message);
  }
}

const ROOT = "/api/configurations";

async function send(path: string, method: string, body?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      cache: "no-store",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiRequestError(0, "network_error", "Could not reach the server. Check your connection and try again.");
  }
  if (response.ok) return response;

  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    throw new ApiRequestError(response.status, "unexpected_response", `The server answered with status ${response.status}`);
  }
  const { code, message, issues } = parsed.data.error;
  throw new ApiRequestError(response.status, code, message, issues);
}

async function receive<T>(schema: z.ZodType<T>, response: Response): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (parsed.success) return parsed.data;
  throw new ApiRequestError(response.status, "unexpected_response", "The server sent data this version of the app cannot read");
}

/** Every response is parsed with the schema the server validated the request with. */
export const configurationsApi: ConfigurationsApi = {
  list: async () => receive(z.array(ConfigurationSummarySchema), await send(ROOT, "GET")),
  read: async (id) => receive(SavedConfigurationSchema, await send(`${ROOT}/${id}`, "GET")),
  create: async (input) => receive(SavedConfigurationSchema, await send(ROOT, "POST", input)),
  update: async (id, input) => receive(SavedConfigurationSchema, await send(`${ROOT}/${id}`, "PUT", input)),
  remove: async (id) => void (await send(`${ROOT}/${id}`, "DELETE")),
};
