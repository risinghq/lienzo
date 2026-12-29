// An answer of plain text, for a caller that reads the reason and not a page.
export const refuse = (status: number, message: string) => new Response(message, { status });
