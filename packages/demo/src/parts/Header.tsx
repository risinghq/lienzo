export function Header() {
  return (
    <header className="flex items-center justify-between px-5 py-5 md:px-gutter">
      <a href="/" className="font-display text-2xl leading-none">
        Kamata
      </a>
      <nav className="flex gap-6 text-sm">
        <a href="/#prints">Prints</a>
        <a href="/#paper" className="hidden md:block">
          Paper
        </a>
        <a href="/studio">Studio</a>
      </nav>
    </header>
  );
}
