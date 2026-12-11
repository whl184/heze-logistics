<template>
  <image
    :src="`/static/icons/${name}.svg`"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      filter: filters[tone] || 'none',
    }"
    mode="aspectFit"
    class="app-icon"
  />
</template>
<script setup>
defineProps({
  name: { type: String, default: 'box' },
  size: { type: [Number, String], default: 20 },
  tone: { type: String, default: 'navy' },
});
const filters = {
  white: 'brightness(0) invert(1)',
  orange:
    'invert(46%) sepia(82%) saturate(2036%) hue-rotate(347deg) brightness(103%) contrast(91%)',
  muted: 'opacity(.48)',
};
</script>
<style scoped>
.app-icon {
  display: inline-block;
  flex-shrink: 0;
  vertical-align: middle;
}
</style>
