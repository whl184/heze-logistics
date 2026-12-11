<template>
  <view class="parcel-search card">
    <text class="search-title">查我的包裹</text>
    <text class="query-message">输入寄件人或收件人手机号的后四位</text>
    <view class="search-form">
      <input
        :value="phoneLast4"
        :disabled="state === 'loading'"
        class="input"
        type="text"
        inputmode="numeric"
        placeholder="手机号后四位"
        maxlength="4"
        confirm-type="search"
        aria-label="寄件人或收件人手机号后四位"
        @input="changeTail"
        @confirm="search"
      />
      <button class="btn btn-primary" :disabled="state === 'loading'" @click="search">
        {{ state === 'loading' ? '查询中…' : '搜索' }}
      </button>
    </view>
    <text v-if="state === 'invalid'" class="query-message error-text">请输入四位数字。</text>
    <view v-if="state === 'signIn'" class="query-feedback">
      <text>登录后可查你寄出或收到的包裹。</text>
      <button class="btn btn-outline" @click="openProfile()">去登录</button>
    </view>
    <view v-if="state === 'error'" class="query-feedback">
      <text class="error-text">{{ error }}</text>
      <button class="btn btn-outline" @click="search">重新查询</button>
    </view>
    <view v-if="state === 'found' && !results.length" class="query-feedback">
      <text class="empty-title">暂未查到相关包裹</text>
      <text>请核对手机号后四位。收件人可请寄件人关联自己的账号。</text>
      <!-- #ifdef MP-WEIXIN -->
      <button
        v-if="session.config?.wechatEnabled && !session.user?.phoneVerified"
        class="btn btn-outline"
        @click="openProfile(true)"
      >
        验证收件手机号
      </button>
      <!-- #endif -->
    </view>
    <view v-if="results.length" class="query-results">
      <text class="result-count">
        {{ results.length === 50 ? '最近50个包裹' : `找到 ${results.length} 个包裹` }}
      </text>
      <button
        v-for="parcel in results"
        :key="parcel.id"
        class="parcel-result"
        @click="openParcel(parcel.id)"
      >
        <view class="result-content">
          <text class="parcel-title">{{ parcel.goods || parcel.waybillNo }}</text>
          <text class="parcel-meta">
            {{ parcel.direction === 'sent' ? '我寄出的' : '我收到的' }} · {{ routeLabel(parcel) }}
          </text>
          <text v-if="parcel.goods && parcel.waybillNo" class="parcel-waybill">{{ parcel.waybillNo }}</text>
        </view>
        <view class="result-status">
          <text>{{ statusLabels[parcel.status] || parcel.statusLabel }}</text>
          <Icon name="chevron" :size="15" tone="muted" />
        </view>
      </button>
    </view>
  </view>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import Icon from './Icon.vue';
import { api, go, loadConfig, session, statusLabels } from '../lib/api.js';

const props = defineProps({
  returnTo: { type: String, default: '/pages/index/index' },
  initialTail: { type: String, default: '' },
});
const resumeKey = 'heze-parcel-search-return';
const phonePattern = /^\d{4}$/;
const phoneLast4 = ref('');
const state = ref('idle');
const error = ref('');
const results = ref([]);

function changeTail(event) {
  const value = String(event.detail.value || '').replace(/\D/g, '').slice(0, 4);
  if (phoneLast4.value !== value) {
    phoneLast4.value = value;
    results.value = [];
    state.value = 'idle';
  }
  return value;
}

function openProfile(verifyPhone = false) {
  uni.setStorageSync(resumeKey, {
    page: props.returnTo,
    phoneLast4: phoneLast4.value,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });
  go(`/pages/profile/index?returnTo=${encodeURIComponent(props.returnTo)}${verifyPhone ? '&verifyPhone=1' : ''}`);
}

function openParcel(id) {
  uni.navigateTo({ url: `/pages/order-detail/index?id=${encodeURIComponent(id)}&from=search` });
}

function routeLabel(parcel) {
  const from = parcel.stationSnapshot?.district || parcel.sender?.district || parcel.sender?.city || '寄件地';
  const to = parcel.destinationStationSnapshot?.district || parcel.recipient?.district || parcel.recipient?.city || '收件地';
  return `${from} → ${to}`;
}

async function ownParcels(tail, userId, tracking = null) {
  const orders = await api('/orders?direction=all');
  const matched = tracking ? new Set(tracking.map((parcel) => parcel.waybillNo)) : null;
  return orders
    .filter((parcel) => matched
      ? matched.has(parcel.waybillNo)
      : [parcel.sender?.phone, parcel.recipient?.phone].some((phone) => phone?.slice(-4) === tail))
    .slice(0, 50)
    .map((parcel) => ({ ...parcel, direction: parcel.userId === userId ? 'sent' : 'received' }));
}

async function search() {
  if (state.value === 'loading') return;
  const tail = phoneLast4.value;
  if (!phonePattern.test(tail)) {
    state.value = 'invalid';
    return;
  }
  const { token, user } = session;
  if (!token || user?.role !== 'customer') {
    state.value = 'signIn';
    return;
  }
  state.value = 'loading';
  results.value = [];
  error.value = '';
  try {
    const config = session.config || await loadConfig();
    if (session.token !== token) return;
    let parcels;
    if (config.demoMode) {
      parcels = await ownParcels(tail, user.id);
    } else {
      const tracking = await api(`/tracking?phoneLast4=${tail}`);
      parcels = tracking.every(({ id, direction }) => id && ['sent', 'received'].includes(direction))
        ? tracking
        : await ownParcels(tail, user.id, tracking);
    }
    if (session.token !== token) return;
    results.value = parcels;
    state.value = 'found';
  } catch (requestError) {
    if (requestError.status === 401 && !session.token) {
      state.value = 'signIn';
    } else if (session.token === token) {
      error.value = requestError.message || '暂时无法查询，请稍后再试。';
      state.value = 'error';
    }
  }
}

function restoreTail(tail) {
  if (!phonePattern.test(tail) || tail === phoneLast4.value) return;
  phoneLast4.value = tail;
  search();
}

watch(() => session.token, () => {
  state.value = 'idle';
  results.value = [];
});
watch(() => props.initialTail, restoreTail);
onMounted(() => {
  const pending = uni.getStorageSync(resumeKey);
  if (pending && pending.expiresAt < Date.now()) uni.removeStorageSync(resumeKey);
  if (pending?.page === props.returnTo && pending.expiresAt >= Date.now() && session.user?.role === 'customer') {
    uni.removeStorageSync(resumeKey);
    restoreTail(pending.phoneLast4);
    return;
  }
  restoreTail(props.initialTail);
});
</script>

<style scoped>
.parcel-search { min-width: 0; }
.search-title { display: block; font-size: 28px; font-weight: 800; line-height: 1.3; }
.search-form { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; align-items: stretch; }
.search-form > .input { flex: 1 1 142px; min-width: 0; width: 0; height: 56px; }
.search-form > .btn { flex-shrink: 0; min-height: 56px; }
.query-message { display: block; margin-top: 6px; font-size: 16px; color: #42536a; }
.query-feedback { display: grid; gap: 8px; margin-top: 14px; font-size: 17px; color: #42536a; }
.query-feedback > .btn { justify-self: start; }
.error-text { color: #9b1c18; }
.empty-title { color: #25384a; font-weight: 700; }
.query-results { display: grid; gap: 8px; margin-top: 16px; }
.result-count { color: #42536a; font-size: 16px; }
.parcel-result {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  width: 100%;
  margin: 0;
  padding: 11px 12px;
  border: 1px solid #dae2ec;
  border-radius: 10px;
  background: #fbfcff;
  text-align: left;
  color: #1c2c3d;
  line-height: 1.5;
}
.result-content { flex: 1 1 156px; min-width: 0; display: grid; gap: 1px; overflow-wrap: anywhere; }
.parcel-title { font-size: 20px; font-weight: 700; }
.parcel-meta { color: #4b5e72; font-size: 16px; }
.parcel-waybill { color: #4b5e72; font-size: 15px; }
.result-status { display: flex; align-items: center; gap: 3px; color: #8d3617; font-size: 17px; font-weight: 700; }
</style>
