import type { z } from "zod";
import type { ApiIssue } from "@/lib/domain/saved-configuration";

export type ApiErrorCode =
  | "invalid_json"
  | "payload_too_large"
  | "validation_failed"
  | "unknown_material"
  | "not_found"
  | "internal_error";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly issues?: ApiIssue[],
  ) {
    super(message);
  }
}

const MAX_BODY_CHARS = 32_000;
const UNCACHED = { "Cache-Control": "no-store" };

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { ...UNCACHED, ...headers } });

const failure = ({ status, code, message, issues }: ApiError) =>
  json({ error: { code, message, issues } }, status);

export async function respond(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError) return failure(error);
    console.error(error);
    return failure(new ApiError(500, "internal_error", "The server could not complete the request"));
  }
}

export async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_BODY_CHARS) {
    throw new ApiError(413, "payload_too_large", "The request body is too large");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, "invalid_json", "The request body is not valid JSON");
  }
}

export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new ApiError(
    400,
    "validation_failed",
    "The configuration is not valid",
    result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
  );
}
