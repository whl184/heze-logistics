<template>
  <view class="page simple-page">
    <AppHeader title="我的包裹" />
    <view class="container">
      <view class="page-heading">
        <text class="title">我的包裹</text>
        <text class="subtitle">点开包裹，就能看物流到哪里了。</text>
      </view>
      <button class="btn btn-outline requests-entry" @click="go('/pages/shipping-requests/index')">
        我的寄件申请
      </button>
      <view v-if="!session.user || session.user.role !== 'customer'" class="card empty">
        <view>登录后查看自己的包裹。</view>
        <button class="btn btn-primary" @click="go('/pages/profile/index')">去登录</button>
      </view>
      <template v-else>
        <view class="directions">
          <button
            v-for="item in directions"
            :key="item.id"
            :class="['btn', direction === item.id ? 'btn-primary' : 'btn-outline']"
            @click="changeDirection(item.id)"
          >
            {{ item.label }}
          </button>
        </view>
        <view v-if="error" class="error-banner">{{ error }}</view>
        <view class="list-toolbar">
          <text>{{ loading ? '正在查询…' : `共 ${orders.length} 个包裹` }}</text>
          <button class="btn btn-outline" :disabled="loading" @click="load">刷新</button>
        </view>
        <view class="orders-list">
          <OrderCard v-for="order in orders" :key="order.id" :order="order" />
        </view>
        <view v-if="!loading && !orders.length" class="card empty">
          <view>
            {{ direction === 'received' ? '暂时没有收到的包裹。可请发件人关联你的注册账号。' : '暂时没有寄出的包裹。' }}
          </view>
          <button class="btn btn-quiet" @click="go('/pages/routes/index')">找寄件点</button>
        </view>
      </template>
    </view>
    <BottomNav active="orders" />
  </view>
</template>
<script setup>
import { ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import OrderCard from '../../components/OrderCard.vue';
import { api, session, go } from '../../lib/api.js';
const directions = [
  { id: 'sent', label: '我寄出的' },
  { id: 'received', label: '我收到的' },
];
const direction = ref('sent'),
  orders = ref([]),
  loading = ref(false),
  error = ref('');
async function load() {
  if (session.user?.role !== 'customer' || loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    orders.value = await api(`/orders?direction=${direction.value}`);
  } catch (e) {
    error.value = e.message;
    orders.value = [];
  } finally {
    loading.value = false;
  }
}
function changeDirection(value) {
  if (loading.value) return;
  direction.value = value;
  load();
}
onLoad((options) => {
  if (options.direction === 'received') direction.value = 'received';
});
onShow(load);
</script>
<style scoped>
.requests-entry {
  width: 100%;
  margin-bottom: 14px;
}
.directions {
  display: flex;
  gap: 12px;
}
.directions > button {
  flex: 1;
}
.list-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 20px 0;
  color: #566579;
}
.orders-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.empty .btn {
  margin-top: 18px;
}
</style>
