import { configurations } from "@/lib/server/configurations";

interface Context {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Context) {
  return configurations.quote((await params).id);
}
