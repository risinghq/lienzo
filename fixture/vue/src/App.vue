<script setup lang="ts">
import { ref } from "vue";
import Card from "./Card.vue";

const count = ref(0);
</script>

<template>
  <main>
    <h1 id="title">Fixture</h1>
    <Card title="Card" />
    <button id="save" @click="count++">Saved {{ count }}</button>
  </main>
</template>

<style>
main {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
</style>

<style scoped>
h1 {
  font-size: 24px;
}
</style>
