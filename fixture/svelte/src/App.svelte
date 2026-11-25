<script lang="ts">
  import Card from "./Card.svelte";

  let count = $state(0);
</script>

<main>
  <h1 id="title">Fixture</h1>
  <Card title="Card" />
  <button id="save" onclick={() => count++}>Saved {count}</button>
</main>

<style>
  main {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  h1 {
    font-size: 24px;
  }
</style>
