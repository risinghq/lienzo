// A stretch of markup with no code between its elements. A loop, a condition,
// a slot or a callback starts another region inside it, and so does each
// component of a JSX file.
export type Region = {
  within?: Region;

  // The names in the code that holds the region: what a loop or a callback
  // binds, and what a condition tests.
  names(): Set<string>;

  // The names that code gives the elements of the region.
  binds(): Set<string>;
};

export function chainOf(region: Region | undefined): Region[] {
  const chain: Region[] = [];
  for (let each = region; each; each = each.within) chain.push(each);

  return chain;
}

// A name an element reads that code between the two regions binds or tests, so
// it may have another value there or none. Whether it is bound or only tested
// is not told apart: `{user && <div><p>{user.name}</p></div>}` breaks without
// its test.
export function nameLost(
  region: Region | undefined,
  reads: Set<string>,
  to: Region | undefined,
): string | undefined {
  const from = chainOf(region);
  const into = chainOf(to);
  const crossed = [
    ...from.filter((region) => !into.includes(region)),
    ...into.filter((region) => !from.includes(region)),
  ];

  return crossed.flatMap((region) => [...region.names()]).find((name) => reads.has(name));
}
