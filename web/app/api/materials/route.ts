import { MATERIAL_CATALOG } from "@/lib/domain/materials";

export function GET() {
  return Response.json(MATERIAL_CATALOG);
}
