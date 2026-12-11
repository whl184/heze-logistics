<template>
  <view class="collections">
    <text class="report-title">到付收款明细</text>
    <view class="toolbar">
      <picker mode="date" :value="date" @change="changeDate($event.detail.value)">
        <view class="date-picker">{{ date || '选择结算日期' }} ⌄</view>
      </picker>
      <button :disabled="loading" @click="load">刷新</button>
      <!-- #ifdef H5 -->
      <button :disabled="loading || !report?.items.length" @click="downloadPage">下载本页 CSV</button>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <button :disabled="loading || !report?.items.length" @click="copyText(pageCsv())">复制本页 CSV</button>
      <!-- #endif -->
    </view>
    <text v-if="error" class="error">{{ error }}</text>
    <text v-if="report" class="summary">{{ report.total }} 笔 · 实收 ¥{{ formatMoney(report.amountCents) }}</text>
    <text v-if="report && !report.items.length">当天没有到付收款记录。</text>
    <view v-for="row in report?.items || []" :key="row.waybillNo" class="payment">
      <view class="payment-title"><text>{{ row.waybillNo }}</text><text>¥{{ formatMoney(row.amountCents) }}</text></view>
      <text>{{ channelName(row.channel) }} · {{ formatDate(row.collectedAt) }}</text>
      <text v-if="row.stationName || row.operatorName">{{ row.stationName }} · 经办 {{ row.operatorName }}</text>
      <text v-if="row.reference">凭证 {{ row.reference }}</text>
    </view>
    <view v-if="report && report.total > report.pageSize" class="toolbar">
      <button :disabled="loading || page <= 1" @click="goTo(page - 1)">上一页</button>
      <text>{{ page }} / {{ Math.ceil(report.total / report.pageSize) }}</text>
      <button :disabled="loading || page * report.pageSize >= report.total" @click="goTo(page + 1)">下一页</button>
    </view>
  </view>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api, copyText, formatMoney } from '../lib/api.js';

const date = ref('');
const page = ref(1);
const report = ref(null);
const loading = ref(false);
const error = ref('');
let request = 0;
const channels = { cash: '现金', wechat_offline: '线下微信', alipay_offline: '线下支付宝', other: '其他线下方式' };
const channelName = (channel) => channels[channel] || '历史订单，未记录方式';
const formatDate = (value) => new Date(Date.parse(value) + 8 * 60 * 60000).toISOString().slice(0, 16).replace('T', ' ');

async function load() {
  const sequence = ++request;
  loading.value = true;
  error.value = '';
  try {
    const result = await api(`/admin/cod-collections?page=${page.value}${date.value ? '&date=' + encodeURIComponent(date.value) : ''}`);
    if (sequence !== request) return;
    date.value = result.date;
    report.value = result;
  } catch (err) {
    if (sequence === request) error.value = err.message || '暂时无法查询收款明细。';
  } finally {
    if (sequence === request) loading.value = false;
  }
}
function changeDate(value) {
  date.value = value;
  goTo(1);
}
function goTo(value) {
  page.value = value;
  report.value = null;
  load();
}
function pageCsv() {
  const rows = [
    ['运单号', '实收金额（元）', '收款方式', '收款时间（北京时间）', '站点', '经办人', '凭证编号'],
    ...report.value.items.map((row) => [
      row.waybillNo, formatMoney(row.amountCents), channelName(row.channel), formatDate(row.collectedAt),
      row.stationName, row.operatorName, row.reference,
    ]),
  ];
  return rows.map((row) => row.map((value) => {
    const cell = /^\s*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + cell.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}
// #ifdef H5
function downloadPage() {
  const blob = new Blob(['\uFEFF', pageCsv()], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `到付收款-${date.value}-第${page.value}页.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// #endif
onMounted(load);
</script>

<style scoped>
.collections { background: #fff; color: #132a40; border-radius: 12px; padding: 16px; display: grid; gap: 12px; }
.report-title { font-size: 20px; font-weight: 700; }
.toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.toolbar button, .date-picker { margin: 0; min-height: 42px; padding: 8px 12px; border: 1px solid #ccd8e5; border-radius: 8px; background: #f5f9fc; color: #154d80; font-size: 15px; line-height: 24px; }
.summary { font-size: 17px; font-weight: 700; }
.payment { display: grid; gap: 4px; padding: 10px 0; border-top: 1px solid #e0e7ee; word-break: break-word; }
.payment-title { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; font-weight: 700; }
.error { color: #a32825; }
</style>
