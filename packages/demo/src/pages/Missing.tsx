import { Header } from "../parts/Header.tsx";

export function Missing() {
  return (
    <>
      <Header />
      <main className="px-5 py-16 md:px-gutter">
        <h1 className="font-display text-5xl">No print at this address</h1>
        <a href="/" className="mt-6 inline-block underline">
          See the prints
        </a>
      </main>
    </>
  );
}
