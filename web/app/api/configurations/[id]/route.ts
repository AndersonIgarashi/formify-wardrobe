import { configurations } from "@/lib/server/configurations";

interface Context {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: Context) {
  return configurations.read((await params).id);
}

export async function PUT(request: Request, { params }: Context) {
  return configurations.update((await params).id, request);
}

export async function DELETE(_request: Request, { params }: Context) {
  return configurations.remove((await params).id);
}
