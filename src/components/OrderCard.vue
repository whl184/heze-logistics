<template>
  <button class="order-card" @click="go(`/pages/order-detail/index?id=${order.id}`)">
    <view class="card-heading">
      <text class="goods">{{ order.goods || '包裹' }}</text>
      <text class="status">{{ statusLabels[order.status] }}</text>
    </view>
    <text class="journey">
      {{ order.stationSnapshot?.district || order.sender?.district || order.sender?.city }} →
      {{
        order.destinationStationSnapshot?.district ||
        order.recipient?.district ||
        order.recipient?.city
      }}
    </text>
    <text class="people">{{ order.sender?.name }} 寄给 {{ order.recipient?.name }}</text>
    <text class="registered">{{ formatDate(order.createdAt) }} 登记</text>
    <view class="card-footer">
      <text>{{ order.events?.[0]?.title || '等待站点更新' }}</text>
      <text class="detail-link">看物流 ›</text>
    </view>
  </button>
</template>
<script setup>
import { go, statusLabels, formatDate } from '../lib/api.js';
defineProps({ order: { type: Object, required: true } });
</script>
<style scoped>
.order-card {
  display: block;
  width: 100%;
  min-width: 0;
  background: white;
  border: 1px solid #dfe5ec;
  border-radius: 16px;
  padding: 22px;
  cursor: pointer;
  text-align: left;
  color: #1c2c3d;
  white-space: normal;
  overflow-wrap: anywhere;
}
.card-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.goods {
  font-size: 21px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.status {
  flex-shrink: 0;
  font-size: 17px;
  color: #88330f;
}
.journey {
  display: block;
  font-size: 23px;
  font-weight: 600;
  margin: 22px 0 12px;
}
.people {
  display: block;
  font-size: 18px;
  color: #38495c;
  line-height: 1.7;
}
.registered {
  display: block;
  font-size: 16px;
  color: #42536a;
  margin-top: 6px;
}
.card-footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #edf0f4;
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  justify-content: space-between;
  font-size: 17px;
  color: #42536a;
}
.detail-link {
  color: #88330f;
  font-weight: 600;
  white-space: nowrap;
}
@media (max-width: 360px) {
  .order-card {
    padding: 16px;
  }
  .journey {
    font-size: 21px;
  }
}
</style>
