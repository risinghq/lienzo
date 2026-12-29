// The text fields of a form the browser sent, trimmed.
export async function formOf(request: Request): Promise<Partial<Record<string, string>>> {
  const form = await request.formData().catch(() => undefined);
  const texts = [...(form?.entries() ?? [])].filter(
    (entry): entry is [string, string] => typeof entry[1] === "string",
  );

  return Object.fromEntries(texts.map(([name, value]) => [name, value.trim()]));
}
