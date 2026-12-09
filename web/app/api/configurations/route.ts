import { connection } from "next/server";
import { configurations } from "@/lib/server/configurations";

export async function GET() {
  await connection();
  return configurations.list();
}

export function POST(request: Request) {
  return configurations.create(request);
}
