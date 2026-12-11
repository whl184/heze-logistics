<template>
  <view class="page simple-page">
    <AppHeader :title="creating ? '申请寄件' : '我的寄件申请'" />
    <view class="container requests-container">
      <view class="page-heading">
        <text class="title">{{ creating ? '申请寄件' : '我的寄件申请' }}</text>
        <text v-if="creating" class="subtitle">收到班次安排并确认后，再按日期到站交件。</text>
      </view>

      <view v-if="!customerId" class="card empty">
        <text>请登录寄件账号，提交或查看自己的申请。</text>
        <button class="btn btn-primary" @click="login">去登录</button>
      </view>
      <template v-else-if="creating">
        <view v-if="error" class="error-banner">{{ error }}</view>
        <view class="card request-form">
          <view v-if="form.stationId" class="requested-station">
            <text>优先咨询网点 {{ stationName || '所选网点' }}</text>
            <button class="btn btn-outline btn-small" :disabled="saving" @click="clearStation">
              改为只填地点
            </button>
          </view>
          <view v-for="group in fieldGroups" :key="group.title" class="request-section">
            <text class="section-title">{{ group.title }}</text>
            <view v-for="field in group.fields" :key="field.key" class="field">
              <text class="field-label">{{ field.label }}{{ field.key === 'origin' && form.stationId ? '（选填）' : '' }}</text>
              <input
                v-model="form[field.key]"
                class="input"
                :type="field.type || 'text'"
                :inputmode="field.inputmode"
                :maxlength="field.maximum"
                :placeholder="field.placeholder"
                :disabled="saving"
              />
            </view>
          </view>
          <view class="request-actions">
            <button class="btn btn-primary" :disabled="saving" @click="submit">
              {{ saving ? '正在提交…' : '提交申请' }}
            </button>
            <button class="btn btn-outline" :disabled="saving" @click="openList">
              查看我的申请
            </button>
          </view>
        </view>
      </template>
      <template v-else>
        <view v-if="submitted" class="success-banner">申请已提交。请回来查看班次安排。</view>
        <view class="request-toolbar">
          <button class="btn btn-primary" @click="openNew">申请寄件</button>
          <button class="btn btn-outline" :disabled="loading || Boolean(working)" @click="load(page)">
            {{ loading ? '正在查询…' : '刷新' }}
          </button>
        </view>
        <view v-if="error" class="error-banner">{{ error }}</view>
        <view v-if="!loading && !error && !items.length" class="card empty">还没有寄件申请。</view>
        <view v-for="request in items" :key="request.id" class="card request-card">
          <view class="between request-heading">
            <text class="section-title">{{ request.origin || request.requestedStationName }} → {{ request.destination }}</text>
            <text :class="['request-status', request.status]">{{ statusLabels[request.status] }}</text>
          </view>
          <text class="request-meta">{{ request.goods }} · 约 {{ request.weight }} 公斤</text>
          <text v-if="request.requestedStationName" class="request-meta">
            优先咨询网点 {{ request.requestedStationName }}
          </text>
          <text class="request-meta">申请于 {{ formatDate(request.createdAt) }}</text>
          <view v-if="request.status === 'offered' && request.offer" class="offer">
            <text v-if="request.offer.routeName" class="offer-heading">{{ request.offer.routeName }}</text>
            <text>交件站 {{ request.offer.stationName }}</text>
            <text v-if="request.offer.stationAddress">交件地点 {{ request.offer.stationAddress }}</text>
            <text>收货站 {{ request.offer.destinationStationName }}</text>
            <text v-if="request.offer.destinationStationAddress">取货地点 {{ request.offer.destinationStationAddress }}</text>
            <text>交件日期 {{ request.offer.bookingDate }}</text>
            <text>预估运费 ¥{{ formatMoney(request.offer.amountCents) }} · 运费到付</text>
          </view>
          <text v-if="request.reason" class="request-note">{{ request.reason }}</text>
          <view class="request-actions">
            <button
              v-if="request.status === 'offered' && request.offer"
              class="btn btn-primary"
              :disabled="Boolean(working) || loading"
              @click="update(request, 'confirm')"
            >
              {{ working === request.id ? '正在处理…' : '确认班次并下单' }}
            </button>
            <button
              v-if="request.status === 'pending' || request.status === 'offered'"
              class="btn btn-outline"
              :disabled="Boolean(working) || loading"
              @click="update(request, 'cancel')"
            >
              取消申请
            </button>
            <button
              v-if="request.status === 'booked' && request.orderId"
              class="btn btn-outline"
              @click="openOrder(request.orderId)"
            >
              查看运单
            </button>
          </view>
        </view>
        <view v-if="pageCount > 1" class="request-toolbar">
          <button class="btn btn-outline" :disabled="loading || Boolean(working) || page <= 1" @click="load(page - 1)">
            上一页
          </button>
          <text>第 {{ page }} / {{ pageCount }} 页</text>
          <button class="btn btn-outline" :disabled="loading || Boolean(working) || page >= pageCount" @click="load(page + 1)">
            下一页
          </button>
        </view>
      </template>
    </view>
    <BottomNav active="orders" />
  </view>
</template>

<script setup>
import { digitStringType } from '../../lib/inputs.js';
import { computed, reactive, ref, watch } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import { api, session, go, confirmAction, formatDate, formatMoney } from '../../lib/api.js';

const requestPath = '/pages/shipping-requests/index';
const fieldGroups = [
  {
    title: '寄往哪里',
    fields: [
      { key: 'origin', label: '从哪里寄', maximum: 80, placeholder: '填村名、乡镇或区县' },
      { key: 'destination', label: '寄到哪里', maximum: 80, placeholder: '填村名、乡镇或区县' },
    ],
  },
  {
    title: '寄件人',
    fields: [
      { key: 'senderName', label: '寄件人姓名', maximum: 30, placeholder: '填写姓名' },
      { key: 'senderPhone', label: '寄件人手机号', maximum: 11, type: digitStringType, inputmode: 'numeric', placeholder: '填写11位手机号' },
    ],
  },
  {
    title: '收件人',
    fields: [
      { key: 'recipientName', label: '收件人姓名', maximum: 30, placeholder: '填写姓名' },
      { key: 'recipientPhone', label: '收件人手机号', maximum: 11, type: digitStringType, inputmode: 'numeric', placeholder: '填写11位手机号' },
    ],
  },
  {
    title: '寄什么',
    fields: [
      { key: 'goods', label: '物品名称', maximum: 60, placeholder: '如衣服、日用品' },
      { key: 'weight', label: '大约重量（公斤）', maximum: 8, type: 'digit', placeholder: '如 2.5' },
    ],
  },
];
const statusLabels = {
  pending: '待安排',
  offered: '待确认班次',
  declined: '未能安排',
  cancelled: '已取消',
  booked: '已生成运单',
};
const phonePattern = /^1[3-9]\d{9}$/;
const customerId = computed(() => session.user?.role === 'customer' ? session.user.id : '');
const creating = ref(false);
const submitted = ref(false);
const loading = ref(false);
const saving = ref(false);
const working = ref('');
const error = ref('');
const items = ref([]);
const page = ref(1);
const total = ref(0);
const pageSize = ref(20);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));
const stationName = ref('');
const form = reactive({
  stationId: '', origin: '', destination: '', senderName: '', senderPhone: '',
  recipientName: '', recipientPhone: '', goods: '', weight: '',
});
let entry = {};
let context = '';
let draftOwner = '';
let draftKey = '';
let attempt = null;
let submittedDraft = false;

function login() {
  const options = Object.entries(entry)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  const target = requestPath + (options ? `?${options}` : '');
  go(`/pages/profile/index?returnTo=${encodeURIComponent(target)}`);
}
function openNew() {
  go(`${requestPath}?action=new`);
}
function openList() {
  go(requestPath);
}
function openOrder(id, created = false) {
  go(`/pages/order-detail/index?id=${encodeURIComponent(id)}${created ? '&created=1' : ''}`);
}
function keepDraft() {
  if (draftOwner && draftOwner === customerId.value && !submittedDraft) {
    try {
      uni.setStorageSync(draftKey, { context, values: { ...form }, attempt });
    } catch {
      // The page still retains the form and retry key while it is open.
    }
  }
}
watch(form, keepDraft);

async function prepareForm() {
  draftOwner = customerId.value;
  draftKey = `heze-shipping-request-draft:${draftOwner}`;
  context = JSON.stringify([entry.stationId || '', entry.origin || '', entry.destination || '']);
  let draft;
  try {
    draft = uni.getStorageSync(draftKey);
  } catch {
    draft = null;
  }
  Object.assign(form, {
    stationId: entry.stationId || '',
    origin: entry.origin || '',
    destination: entry.destination || '',
    senderName: session.user?.name || '',
    senderPhone: session.user?.phone || '',
  }, draft?.context === context ? draft.values : {});
  attempt = draft?.context === context ? draft.attempt || null : null;
  stationName.value = entry.stationName || '';
  const requestedId = form.stationId;
  if (!requestedId || (stationName.value && form.origin)) return;
  try {
    const query = requestedId.length <= 50 ? `?q=${encodeURIComponent(requestedId)}` : '';
    const stations = await api(`/stations${query}`);
    if (customerId.value !== draftOwner || form.stationId !== requestedId) return;
    const station = stations.find((row) => row.id === requestedId);
    if (!station) return;
    stationName.value = station.name;
    if (!form.origin) form.origin = station.district && station.district !== '待核对'
      ? station.district
      : station.name;
  } catch {
    // The request can still be entered manually when the directory is unavailable.
  }
}
function clearStation() {
  form.stationId = '';
  stationName.value = '';
}
function readForm() {
  const payload = { stationId: form.stationId || undefined };
  for (const { fields } of fieldGroups) {
    for (const field of fields) {
      const value = String(form[field.key] ?? '').trim();
      if (!value && (field.key !== 'origin' || !form.stationId)) throw new Error(`请填写${field.label}`);
      if (field.maximum && value.length > field.maximum) throw new Error(`${field.label}内容过长`);
      if (field.type === 'number' && !phonePattern.test(value)) throw new Error(`请填写有效的${field.label}`);
      if (field.key === 'weight') {
        const weight = Number(value);
        if (!Number.isFinite(weight) || weight <= 0 || weight > 1000)
          throw new Error('请填写大于0且不超过1000公斤的重量');
        payload.weight = weight;
      } else {
        payload[field.key] = value;
      }
    }
  }
  return payload;
}

async function submit() {
  if (saving.value || !customerId.value) return;
  error.value = '';
  const ownerId = customerId.value;
  try {
    const data = readForm();
    const signature = JSON.stringify(data);
    if (attempt?.signature !== signature) {
      attempt = {
        signature,
        idempotencyKey: `shipping-request-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }
    keepDraft();
    saving.value = true;
    await api('/shipping-requests', {
      method: 'POST',
      data: { ...data, idempotencyKey: attempt.idempotencyKey },
    });
    submittedDraft = true;
    try {
      uni.removeStorageSync(draftKey);
    } catch {
      // The request has already been accepted.
    }
    if (customerId.value === ownerId) go(`${requestPath}?submitted=1`);
  } catch (err) {
    error.value = err.message;
  } finally {
    saving.value = false;
  }
}

async function load(target = 1) {
  const ownerId = customerId.value;
  if (!ownerId || loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    const result = await api(`/shipping-requests?page=${target}`);
    if (customerId.value !== ownerId) return;
    items.value = result.items;
    total.value = result.total;
    page.value = result.page;
    pageSize.value = result.pageSize;
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

async function update(request, action) {
  if (working.value || loading.value || !customerId.value) return;
  const ownerId = customerId.value;
  const confirming = action === 'confirm';
  working.value = request.id;
  error.value = '';
  try {
    const offer = request.offer;
    const showAddress = (address) => address ? `（${address}）` : '';
    const confirmed = await confirmAction(
      confirming ? '确认班次并下单' : '取消寄件申请',
      confirming
        ? `交件站：${offer.stationName}${showAddress(offer.stationAddress)}\n收货站：${offer.destinationStationName}${showAddress(offer.destinationStationAddress)}\n交件日期：${offer.bookingDate}\n预估运费 ¥${formatMoney(offer.amountCents)}，运费到付。\n请按约定日期到交件站交件，实际运费以站点核重为准。`
        : '确认取消这次寄件申请？',
    );
    if (!confirmed || customerId.value !== ownerId) return;
    const updated = await api(`/shipping-requests/${encodeURIComponent(request.id)}/${action}`, {
      method: 'POST',
      data: { revision: request.revision },
    });
    if (customerId.value !== ownerId) return;
    items.value = items.value.map((row) => row.id === updated.id ? updated : row);
    if (confirming && updated.orderId) openOrder(updated.orderId, true);
  } catch (err) {
    if (err.status === 409) await load(page.value);
    error.value = err.message;
  } finally {
    working.value = '';
  }
}

onLoad((options = {}) => {
  creating.value = options.action === 'new';
  submitted.value = options.submitted === '1';
  if (!creating.value) return;
  entry = Object.fromEntries(
    ['action', 'stationId', 'stationName', 'origin', 'destination']
      .map((key) => [key, String(options[key] || '')]),
  );
  if (customerId.value) prepareForm();
});
onShow(() => {
  if (!creating.value) load();
});
</script>

<style scoped>
.requests-container { max-width: 740px; }
.request-toolbar,
.requested-station {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.requested-station {
  background: #fff3eb;
  color: #85451f;
  border-radius: 12px;
  padding: 12px;
}
.request-section + .request-section { border-top: 1px solid #eef0f4; padding-top: 15px; }
.request-section > .section-title { display: block; margin-bottom: 12px; }
.request-section .input { min-height: 50px; font-size: 16px; }
.request-section .field-label { font-size: 15px; }
.request-card { margin-bottom: 13px; }
.request-heading { align-items: flex-start; }
.request-status {
  flex-shrink: 0;
  background: #edf1f5;
  color: #526375;
  border-radius: 6px;
  padding: 4px 8px;
}
.request-status.offered { background: #fff1e5; color: #9d4a17; }
.request-status.booked { background: #eaf8f1; color: #26734f; }
.request-meta,
.request-note { display: block; margin-top: 6px; color: #536478; line-height: 1.5; }
.offer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-radius: 12px;
  margin-top: 12px;
  padding: 12px;
  background: #f5f7fb;
  line-height: 1.5;
}
.offer-heading { font-weight: 700; }
.request-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.request-actions:not(:empty) { margin-top: 12px; }
.request-actions .btn { flex: 1; min-height: 48px; }
.empty .btn { margin-top: 12px; }
</style>
