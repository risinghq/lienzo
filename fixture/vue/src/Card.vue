<script setup lang="ts">
defineProps<{ title: string }>();
</script>

<template>
  <section id="card" class="card">
    {{ title }}
  </section>
</template>
