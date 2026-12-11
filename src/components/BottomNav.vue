<template>
  <view class="bottom-nav">
    <view class="nav-inner">
      <button
        v-for="item in items"
        :key="item.key"
        :class="['bottom-item', { active: active === item.key }]"
        @click="go(item.path)"
      >
        <view class="nav-icon">
          <Icon :name="item.icon" :tone="active === item.key ? 'orange' : 'muted'" :size="24" />
        </view>
        <text>{{ item.label }}</text>
      </button>
    </view>
  </view>
</template>

<script setup>
import Icon from './Icon.vue';
import { go } from '../lib/api.js';

defineProps({ active: String });
const items = [
  { key: 'home', label: '首页', icon: 'home', path: '/pages/index/index' },
  { key: 'profile', label: '我的', icon: 'user', path: '/pages/profile/index' },
];
</script>

<style scoped>
.bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 50;
  background: #fff;
  border-top: 1px solid #dce3e9;
  padding-bottom: env(safe-area-inset-bottom);
}
.nav-inner {
  max-width: 760px;
  margin: 0 auto;
  display: flex;
}
.bottom-item {
  flex: 1;
  min-width: 0;
  min-height: 78px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 6px;
  padding: 10px 5px;
  border-radius: 0;
  font-size: 17px;
  line-height: 1.4;
  color: #617084;
  background: #fff;
}
.bottom-item.active {
  background: #fff5ee;
  color: #c94b0e;
  font-weight: 700;
}
.nav-icon {
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>
