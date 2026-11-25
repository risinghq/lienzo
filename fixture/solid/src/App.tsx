function Card(props: { title: string }) {
  return (
    <section id="card" class="card">
      {props.title}
    </section>
  );
}

export function App() {
  return (
    <main>
      <h1 id="title">Fixture</h1>
      <Card title="Card" />
    </main>
  );
}
