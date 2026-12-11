<template>
  <view class="header" :style="headerStyle">
    <view class="header-inner" :style="headerInnerStyle">
      <view class="brand" @click="go('/pages/index/index')">
        <image src="/static/logo.svg" class="logo" />
        <text class="brand-name">菏泽乡运通</text>
      </view>
      <button v-if="title" class="header-home" @click="go('/pages/index/index')">回首页</button>
    </view>
  </view>
  <view v-if="title" class="subheading">
    <text class="page-name">{{ title }}</text>
  </view>
</template>

<script setup>
import { go } from '../lib/api.js';

defineProps({ title: String, subtitle: String });

let headerStyle = {};
let headerInnerStyle = {};
// #ifdef MP-WEIXIN
const windowInfo = uni.getWindowInfo ? uni.getWindowInfo() : uni.getSystemInfoSync();
const statusBarHeight = windowInfo.statusBarHeight || 20;
const capsule = uni.getMenuButtonBoundingClientRect?.();
headerStyle = { paddingTop: `${statusBarHeight}px` };
headerInnerStyle = {
  paddingRight: `${capsule?.left ? Math.max(100, windowInfo.windowWidth - capsule.left + 12) : 106}px`,
  minHeight: `${Math.max(56, capsule?.bottom ? capsule.bottom - statusBarHeight + 8 : 56)}px`,
};
// #endif
</script>

<style scoped>
.header {
  background: #fff;
  border-bottom: 1px solid #e5eaf0;
  padding-top: env(safe-area-inset-top);
}
.header-inner {
  max-width: 760px;
  min-height: 72px;
  margin: 0 auto;
  padding: 0 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.brand {
  min-height: 54px;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  flex-shrink: 0;
}
.logo {
  width: 32px;
  height: 38px;
}
.brand-name {
  display: block;
  font-size: 22px;
  font-weight: 750;
  line-height: 1.4;
  color: #172d47;
}
.header-home {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  min-height: 54px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #f3f6f9;
  color: #40566d;
  font-size: 16px;
}
.subheading {
  background: #fff;
  border-bottom: 1px solid #e5eaf0;
}
.page-name {
  display: block;
  max-width: 760px;
  padding: 13px 22px;
  margin: 0 auto;
  font-size: 18px;
  color: #536578;
  line-height: 1.6;
}
@media (max-width: 420px) {
  .header-inner {
    gap: 8px;
    padding-left: 16px;
    padding-right: 16px;
  }
  .brand {
    gap: 8px;
  }
  .brand-name {
    font-size: 20px;
  }
  .header-home {
    padding-left: 9px;
    padding-right: 9px;
  }
  .page-name {
    padding-left: 16px;
    padding-right: 16px;
  }
}
@media (max-width: 360px) {
  .logo {
    display: none;
  }
  .brand-name {
    font-size: 19px;
  }
}
</style>
