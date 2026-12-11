<template>
  <view class="page simple-page">
    <AppHeader title="收件提醒" />
    <view class="container messages-container">
      <view class="page-heading">
        <text class="title">收件提醒</text>
        <text class="subtitle">有包裹寄给你，来这里看。</text>
      </view>
      <view v-if="error" class="error-banner">{{ error }}</view>
      <view v-if="!isCustomer" class="card account-prompt">
        <Icon name="bell" :size="36" tone="orange" />
        <text class="section-title">登录后查看你的包裹</text>
        <button
          class="btn btn-primary"
          @click="go('/pages/profile/index?returnTo=%2Fpages%2Fnotifications%2Findex')"
        >
          去登录
        </button>
      </view>
      <template v-else>
        <view v-if="canSubscribe" class="card subscription-card">
          <text class="section-title">微信到站提醒</text>
          <text>同意后，下一个包裹到站待取时，微信会提醒你去取件。</text>
          <button class="btn btn-primary" @click="subscribeForOrder()">开启一次到站提醒</button>
        </view>
        <view class="messages-toolbar">
          <text>{{ loading ? '正在查看…' : `${unread} 条新提醒` }}</text>
          <button class="btn btn-outline" :disabled="loading" @click="load">刷新</button>
        </view>
        <view
          v-for="message in messages"
          :key="message.id"
          :class="['card message-card', !message.isRead ? 'unread' : '']"
          @click="open(message)"
        >
          <view class="message-heading">
            <text class="message-title">{{ message.title }}</text>
            <text v-if="!message.isRead" class="unread-label">新消息</text>
          </view>
          <text class="message-time">{{ formatDate(message.createdAt) }}</text>
          <text class="message-content">{{ message.content }}</text>
          <text class="waybill">运单：{{ message.waybillNo }}</text>
          <view class="message-action">点这里查看包裹 →</view>
        </view>
        <view v-if="!loading && !messages.length" class="card account-prompt">
          <Icon name="bell" :size="36" tone="muted" />
          <text class="section-title">暂时没有收件提醒</text>
          <text>让发件人关联你的注册账号，或验证收件手机号，即可在这里查看提醒。</text>
        </view>
      </template>
    </view>
    <BottomNav active="messages" />
  </view>
</template>
<script setup>
import { ref, computed } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import Icon from '../../components/Icon.vue';
import {
  api,
  session,
  loadConfig,
  go,
  formatDate,
  subscribeForOrder,
  toast,
} from '../../lib/api.js';
const messages = ref([]),
  loading = ref(false),
  error = ref('');
const isCustomer = computed(() => session.user?.role === 'customer');
const unread = computed(() => messages.value.filter((message) => !message.isRead).length);
const canSubscribe = computed(() => {
  // #ifdef MP-WEIXIN
  return Boolean(!session.config?.demoMode && session.config?.subscriptionEnabled && session.user?.phoneVerified);
  // #endif
  // #ifndef MP-WEIXIN
  return false;
  // #endif
});
async function load() {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    if (!session.config) await loadConfig();
    if (!isCustomer.value) {
      messages.value = [];
      session.unreadCount = 0;
      return;
    }
    const userId = session.user.id;
    const result = await api('/notifications');
    if (session.user?.id !== userId) return;
    messages.value = result;
    session.unreadCount = unread.value;
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
async function open(message) {
  try {
    if (!message.isRead) {
      await api(`/notifications/${message.id}/read`, { method: 'PATCH' });
      message.isRead = true;
      session.unreadCount = unread.value;
    }
    go(`/pages/order-detail/index?id=${encodeURIComponent(message.orderId)}`);
  } catch (e) {
    toast(e.message);
  }
}
onShow(load);
</script>
<style scoped>
.messages-container {
  max-width: 800px;
}
.account-prompt {
  display: flex;
  flex-direction: column;
  gap: 18px;
  align-items: center;
  font-size: 18px;
  line-height: 1.8;
  text-align: center;
}
.account-prompt > .btn {
  width: 100%;
}
.demo-note {
  background: #fff2e5;
  color: #8e5c2e;
  padding: 16px;
  border-radius: 12px;
  font-size: 17px;
  line-height: 1.8;
  margin-bottom: 20px;
}
.subscription-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-bottom: 22px;
  font-size: 18px;
  line-height: 1.8;
}
.subscription-card > .btn {
  width: 100%;
}
.messages-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 22px 0 16px;
  font-size: 18px;
}
.messages-toolbar > .btn {
  min-width: 98px;
}
.message-card {
  cursor: pointer;
  margin-bottom: 18px;
}
.message-card.unread {
  border: 2px solid #efaa7e;
  background: #fffdf9;
}
.message-heading {
  display: flex;
  gap: 12px;
  align-items: center;
  flex-wrap: wrap;
}
.message-title {
  font-size: 22px;
  line-height: 1.6;
  font-weight: 700;
}
.unread-label {
  color: #ad4c13;
  background: #fff0df;
  padding: 4px 10px;
  border-radius: 7px;
  font-size: 17px;
}
.message-time {
  display: block;
  margin-top: 10px;
  color: #68788a;
  font-size: 17px;
  line-height: 1.6;
}
.message-content {
  display: block;
  color: #334c63;
  font-size: 19px;
  line-height: 1.9;
  margin: 18px 0;
  overflow-wrap: anywhere;
}
.waybill {
  display: block;
  color: #68788a;
  font-size: 17px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
.message-action {
  min-height: 54px;
  display: flex;
  align-items: center;
  color: #bf541c;
  font-size: 18px;
  font-weight: 600;
  margin-top: 12px;
  border-top: 1px solid #edf0f4;
  padding-top: 12px;
}
</style>
