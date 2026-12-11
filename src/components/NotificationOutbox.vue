<template>
  <view class="card outbox">
    <view class="between outbox-heading">
      <text class="section-title">微信到站提醒</text>
      <button class="btn btn-outline" :disabled="loading || retrying" @click="load">刷新</button>
    </view>
    <text v-if="error" class="error-banner">{{ error }}</text>
    <view v-if="!records.length" class="empty">
      {{ loading ? '正在查看发送记录…' : '暂无微信发送记录。' }}
    </view>
    <view v-for="record in records" :key="record.id" class="outbox-row">
      <view class="between outbox-heading">
        <text class="outbox-waybill">{{ record.waybillNo }}</text>
        <text :class="['tag', { 'outbox-failed': record.status === 'failed' }]">
          {{ labels[record.status] }}
        </text>
      </view>
      <text>发送尝试 {{ record.attempts }} 次 · 更新于 {{ formatDate(record.updatedAt) }}</text>
      <text v-if="record.lastError" class="outbox-error">
        {{ record.lastError }}{{ record.providerCode ? `（${record.providerCode}）` : '' }}
      </text>
      <button
        v-if="record.canRetry"
        class="btn btn-outline"
        :disabled="loading || retrying"
        @click="retry(record)"
      >
        {{ retrying === record.id ? '正在重试…' : '重试一次' }}
      </button>
    </view>
  </view>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api, confirmAction, formatDate, toast } from '../lib/api.js';

const labels = { pending: '待发送', sending: '发送中', sent: '微信已受理', failed: '发送失败' };
const records = ref([]);
const loading = ref(false);
const retrying = ref('');
const error = ref('');

async function load() {
  loading.value = true;
  error.value = '';
  try {
    records.value = await api('/admin/notification-outbox');
  } catch (reason) {
    error.value = reason.message;
  } finally {
    loading.value = false;
  }
}

async function retry(record) {
  if (retrying.value || !(await confirmAction('重试微信提醒', `再尝试发送运单 ${record.waybillNo} 的到站提醒？`)))
    return;
  retrying.value = record.id;
  try {
    await api(`/admin/notification-outbox/${encodeURIComponent(record.id)}/retry`, { method: 'POST' });
    toast('已加入发送队列，可刷新查看');
    await load();
  } catch (reason) {
    toast(reason.message);
  } finally {
    retrying.value = '';
  }
}

onMounted(load);
</script>

<style scoped>
.outbox-heading {
  gap: 12px;
  flex-wrap: wrap;
}
.outbox-row {
  display: grid;
  gap: 8px;
  padding: 16px 0;
  border-top: 1px solid #e5eaf0;
}
.outbox-row .btn {
  justify-self: start;
}
.outbox-waybill {
  font-weight: 700;
  overflow-wrap: anywhere;
}
.outbox-error,
.outbox-failed {
  color: #a63820;
}
</style>
