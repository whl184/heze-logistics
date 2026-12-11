<template>
  <view class="page simple-page">
    <AppHeader title="查物流" />
    <view class="container">
      <ParcelSearch return-to="/pages/tracking/index" :initial-tail="initialTail" />
    </view>
    <BottomNav active="orders" />
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import ParcelSearch from '../../components/ParcelSearch.vue';

const initialTail = ref('');
onLoad((options) => {
  initialTail.value = String(options?.phoneLast4 || '');
});
onShareAppMessage(() => ({
  title: '菏泽乡运通｜查询包裹运输进度',
  path: '/pages/tracking/index',
}));
</script>
