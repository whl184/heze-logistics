<template>
  <view class="page simple-page">
    <AppHeader title="我要寄件" />
    <view class="container ship-container">
      <view class="page-heading">
        <text class="title">我要寄件</text>
        <text class="subtitle">填好信息，再把包裹送到寄件点。</text>
      </view>
      <view v-if="error" class="error-banner">{{ error }}</view>
      <view v-if="loading" class="card empty">正在查找寄件点…</view>
      <view v-else-if="!routes.length" class="card empty">
        <text>暂时没有可寄件的线路。</text>
        <button class="btn btn-outline" @click="loadNetwork">重新查看</button>
        <button class="btn btn-quiet" @click="go('/pages/routes/index')">查看寄件点</button>
      </view>
      <template v-else>
        <view class="card shipping-card">
          <text class="section-title">在哪寄、送到哪</text>
          <template v-if="!selectionLocked">
            <view class="field">
              <text class="field-label">运输线路</text>
              <picker :range="routes" range-key="name" :value="routeIndex" @change="changeRoute">
                <view class="input picker-input">
                  <text>{{ selectedRoute?.name || '请选择线路' }}</text>
                  <text>⌄</text>
                </view>
              </picker>
            </view>
            <view class="field">
              <text class="field-label">寄件点</text>
              <picker
                :range="availableStations"
                range-key="name"
                :value="stationIndex"
                @change="changeStation"
              >
                <view class="input picker-input">
                  <text>{{ selectedStation?.name || '暂无可寄件站点' }}</text>
                  <text>⌄</text>
                </view>
              </picker>
            </view>
          </template>
          <view v-if="selectedStation" class="station-summary">
            <text class="summary-label">把包裹送到这里</text>
            <text class="station-name">{{ selectedStation.name }}</text>
            <text class="station-address">{{ selectedStation.address }}</text>
            <text v-if="selectionLocked" class="route-name">{{ selectedRoute.name }}</text>
          </view>
          <view v-if="bookingProblem" class="field">
            <text class="field-note">{{ bookingProblem }}</text>
            <button v-if="statusMissing" class="btn btn-outline" @click="loadNetwork">重新查询班次</button>
          </view>
          <view v-else-if="bookingDates.length" class="field">
            <text class="field-label">哪天去交件</text>
            <picker :range="bookingDates" :value="bookingDateIndex" @change="changeBookingDate">
              <view class="input picker-input">
                <text>{{ form.bookingDate }}</text>
                <text>⌄</text>
              </view>
            </picker>
            <text v-if="selectedRoute.bookingAvailability.cutoffTime" class="field-note">
              当天 {{ selectedRoute.bookingAvailability.cutoffTime }} 前到站交件（北京时间）
            </text>
          </view>
          <button class="btn btn-outline change-station" @click="go('/pages/routes/index')">
            修改寄件点
          </button>
          <view class="field receiving-field">
            <text class="field-label">收货人到哪个站点取货</text>
            <picker
              v-if="receivingStations.length > 1"
              :range="receivingStations"
              range-key="name"
              :value="destinationIndex"
              @change="changeDestination"
            >
              <view class="input picker-input">
                <text>{{ receivingStation?.name || '请选择收货站' }}</text>
                <text>⌄</text>
              </view>
            </picker>
            <view v-else class="input station-value">
              {{ receivingStation?.name || '该线路暂无可收货站点' }}
            </view>
            <text v-if="receivingStation" class="field-note">{{ receivingStation.address }}</text>
          </view>
        </view>

        <view v-if="!isCustomer" class="card login-card">
          <text class="section-title">先登录，再登记寄件</text>
          <text class="field-note">登录后可以查看自己寄出的包裹。</text>
          <button class="btn btn-primary" @click="loginForShipping">去登录</button>
        </view>
        <template v-else>
          <view class="card shipping-card">
            <text class="section-title">谁寄、谁收</text>
            <view class="contact-actions">
              <picker
                v-if="savedContacts.length"
                :range="savedContacts"
                range-key="label"
                @change="chooseContact('sender', $event)"
              >
                <view class="btn btn-outline contact-picker">选择寄件人</view>
              </picker>
              <picker
                v-if="savedContacts.length"
                :range="savedContacts"
                range-key="label"
                @change="chooseContact('recipient', $event)"
              >
                <view class="btn btn-outline contact-picker">选择收件人</view>
              </picker>
              <button class="btn btn-quiet" @click="openContacts">
                {{ savedContacts.length ? '管理联系人' : '常用联系人' }}
              </button>
            </view>
            <text v-if="contactError" class="field-note">{{ contactError }}</text>
            <view class="field">
              <text class="field-label">寄件人姓名</text>
              <input
                v-model="form.sender.name"
                class="input"
                placeholder="填写您的姓名"
                maxlength="30"
              />
            </view>
            <view class="field">
              <text class="field-label">寄件人手机号</text>
              <input
                v-model="form.sender.phone"
                class="input"
                :type="digitStringType" inputmode="numeric"
                placeholder="填写您的11位手机号"
                maxlength="11"
              />
            </view>
            <view class="field">
              <text class="field-label">收件人姓名</text>
              <input
                v-model="form.recipient.name"
                class="input"
                placeholder="谁来取包裹"
                maxlength="30"
              />
            </view>
            <view class="field last-field">
              <text class="field-label">收件人手机号</text>
              <input
                v-model="form.recipient.phone"
                class="input"
                :type="digitStringType" inputmode="numeric"
                placeholder="填写收件人的11位手机号"
                maxlength="11"
              />
              <text class="field-note">用于到站联系。下单后可关联收件人的注册账号，对方登录即可查件、看提醒。</text>
            </view>
          </view>
          <view class="card shipping-card">
            <text class="section-title">寄什么</text>
            <view class="field">
              <text class="field-label">物品名称</text>
              <input
                v-model="form.goods"
                class="input"
                placeholder="例如：衣服、土特产"
                maxlength="60"
              />
            </view>
            <view class="field last-field">
              <text class="field-label">大约多重（公斤）</text>
              <input
                v-model="form.weight"
                class="input"
                type="digit"
                placeholder="例如：2"
                maxlength="8"
              />
              <text class="field-note">先填大约重量，到寄件点后再称重。</text>
            </view>
          </view>
          <view class="card submit-card">
            <view class="price-row">
              <text>预估运费</text>
              <text class="price">{{ quote ? `¥${formatMoney(quote.totalCents)}` : '—' }}</text>
            </view>
            <text class="payment-note">收货时付款，实际运费以站点核重为准。</text>
            <text v-if="quoting" class="field-note">正在估算运费…</text>
            <view v-if="quoteError" class="quote-error">
              <text>{{ quoteError }}</text>
              <button class="btn btn-outline" :disabled="quoting" @click="calculate()">
                重新估算
              </button>
            </view>
            <view class="agreement" @click="agreed = !agreed">
              <view :class="['agreement-box', agreed ? 'checked' : '']">
                {{ agreed ? '✓' : '' }}
              </view>
              <view>
                我已阅读并同意
                <text class="link" @click.stop="go('/pages/support/index?tab=terms')">
                  寄递服务协议
                </text>
                ，确认以上信息正确。
              </view>
            </view>
            <button
              class="btn btn-primary submit"
              :disabled="submitting || loading || !!bookingProblem || !selectedStation || !receivingStation"
              @click="submit"
            >
              {{ submitting ? '正在登记…' : '登记寄件' }}
            </button>
            <text class="after-submit">登记好后，把包裹交到上面的寄件点。</text>
          </view>
        </template>
      </template>
    </view>
    <BottomNav active="ship" />
  </view>
</template>
<script setup>
import { digitStringType } from '../../lib/inputs.js';
import { ref, reactive, computed, watch } from 'vue';
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import {
  api,
  session,
  loadConfig,
  requireCustomer,
  formatMoney,
  go,
  toast,
  confirmAction,
  shippingDraftKey,
} from '../../lib/api.js';

const draftOwnerId = session.user?.role === 'customer' ? session.user.id : '';
const draftKey = draftOwnerId ? shippingDraftKey(draftOwnerId) : '';
const saved = (draftKey && uni.getStorageSync(draftKey)) || {};
const form = reactive({
  sender: { name: saved.sender?.name || '', phone: saved.sender?.phone || '' },
  recipient: { name: saved.recipient?.name || '', phone: saved.recipient?.phone || '' },
  routeId: saved.routeId || '',
  stationId: saved.stationId || '',
  destinationStationId: saved.destinationStationId || '',
  bookingDate: saved.bookingDate || '',
  goods: saved.goods || '',
  weight: saved.weight ?? 1,
  idempotencyKey:
    saved.idempotencyKey || `ship-${Date.now()}-${Math.random().toString(36).slice(2)}`,
});
const routes = ref([]),
  stations = ref([]),
  savedContacts = ref([]),
  contactError = ref(''),
  loading = ref(true),
  error = ref(''),
  selectionLocked = ref(false),
  quote = ref(null),
  quoteError = ref(''),
  quoting = ref(false),
  submitting = ref(false),
  agreed = ref(false);
const isCustomer = computed(() => Boolean(draftOwnerId && session.user?.id === draftOwnerId));
const selectedRoute = computed(() => routes.value.find((route) => route.id === form.routeId));
const statusMissing = computed(() => typeof selectedRoute.value?.bookingAvailability?.available !== 'boolean');
const bookingProblem = computed(() => {
  if (!selectedRoute.value) return '';
  if (statusMissing.value) return '暂时查不到该班次的预约状态';
  const status = selectedRoute.value.bookingAvailability;
  return status.available ? '' : status.reason || '暂无可预约班次';
});
const bookingDates = computed(() => selectedRoute.value?.bookingAvailability?.dates || []);
const bookingDateIndex = computed(() => Math.max(0, bookingDates.value.indexOf(form.bookingDate)));
const availableStations = computed(() => {
  const stops = selectedRoute.value?.stops || [];
  const lastLinked = stops.map((stop) => Boolean(stop.stationId)).lastIndexOf(true);
  return stops.slice(0, Math.max(0, lastLinked))
    .map((stop) => stations.value.find((station) => station.id === stop.stationId))
    .filter((station) => station && !station.directoryOnly);
});
const selectedStation = computed(() =>
  availableStations.value.find((station) => station.id === form.stationId),
);
const receivingStations = computed(() => {
  const stops = selectedRoute.value?.stops || [];
  const from = stops.findIndex((stop) => stop.stationId === form.stationId);
  if (from < 0) return [];
  return stops
    .slice(from + 1)
    .map((stop) => stations.value.find((station) => station.id === stop.stationId))
    .filter((station) => station && !station.directoryOnly);
});
const receivingStation = computed(() =>
  receivingStations.value.find((station) => station.id === form.destinationStationId),
);
const routeIndex = computed(() =>
  Math.max(
    0,
    routes.value.findIndex((route) => route.id === form.routeId),
  ),
);
const stationIndex = computed(() =>
  Math.max(
    0,
    availableStations.value.findIndex((station) => station.id === form.stationId),
  ),
);
const destinationIndex = computed(() =>
  Math.max(
    0,
    receivingStations.value.findIndex((station) => station.id === form.destinationStationId),
  ),
);

function keepValidDestination(preferred = form.destinationStationId) {
  form.destinationStationId = receivingStations.value.some((station) => station.id === preferred)
    ? preferred
    : receivingStations.value[receivingStations.value.length - 1]?.id || '';
}
function changeRoute(event) {
  form.routeId = routes.value[Number(event.detail.value)]?.id || '';
  form.stationId = availableStations.value[0]?.id || '';
  keepValidDestination('');
  form.bookingDate = bookingDates.value[0] || '';
}
function changeBookingDate(event) {
  form.bookingDate = bookingDates.value[Number(event.detail.value)] || '';
}
function changeStation(event) {
  form.stationId = availableStations.value[Number(event.detail.value)]?.id || '';
  keepValidDestination();
}
function changeDestination(event) {
  form.destinationStationId = receivingStations.value[Number(event.detail.value)]?.id || '';
}
function stationAddress(station, contact) {
  return {
    name: String(contact.name || '').trim(),
    phone: String(contact.phone || '').trim(),
    province: station?.province || '',
    city: station?.city || '',
    district: station?.district || '',
    detail: station?.address || station?.name || '',
  };
}
function payload() {
  return {
    sender: stationAddress(selectedStation.value, form.sender),
    recipient: stationAddress(receivingStation.value, form.recipient),
    routeId: form.routeId,
    stationId: form.stationId,
    destinationStationId: form.destinationStationId,
    bookingDate: form.bookingDate || undefined,
    goods: form.goods.trim(),
    weight: Number(form.weight),
    service: 'standard',
    paymentMethod: 'cod',
    insuredValue: 0,
    couponCode: '',
    remark: '',
    pickupMethod: 'station_dropoff',
    pickupTime: '按线路班次到站交件',
    idempotencyKey: form.idempotencyKey,
  };
}
function loginForShipping() {
  const target = `/pages/ship/index?routeId=${encodeURIComponent(form.routeId)}&stationId=${encodeURIComponent(form.stationId)}&destinationStationId=${encodeURIComponent(form.destinationStationId)}&bookingDate=${encodeURIComponent(form.bookingDate)}`;
  go(`/pages/profile/index?returnTo=${encodeURIComponent(target)}`);
}
async function loadContacts() {
  const user = session.user;
  if (!isCustomer.value) {
    savedContacts.value = [];
    return;
  }
  contactError.value = '';
  try {
    const contacts = await api('/addresses');
    if (session.user?.id === user.id)
      savedContacts.value = contacts.map((contact) => ({
        ...contact,
        label: `${contact.name}（尾号 ${contact.phone.slice(-4)}）`,
      }));
  } catch {
    if (session.user?.id !== user.id) return;
    savedContacts.value = [];
    contactError.value = '常用联系人加载失败，可直接填写姓名和手机号。';
  }
}
function chooseContact(side, event) {
  const contact = savedContacts.value[Number(event.detail.value)];
  if (contact) Object.assign(form[side], { name: contact.name, phone: contact.phone });
}
function openContacts() {
  uni.navigateTo({ url: '/pages/addresses/index?from=ship' });
}
let quoteTimer,
  quoteSequence = 0,
  draftSubmitted = false;
let entryOptions = {};
watch(
  form,
  () => {
    if (isCustomer.value && !draftSubmitted)
      uni.setStorageSync(draftKey, JSON.parse(JSON.stringify(form)));
  },
  { deep: true },
);
watch(
  () => [selectedStation.value?.id, receivingStation.value?.id, form.weight, loading.value],
  () => {
    clearTimeout(quoteTimer);
    quoteSequence++;
    quote.value = null;
    quoteError.value = '';
    quoting.value = false;
    if (
      !loading.value &&
      selectedStation.value &&
      receivingStation.value &&
      Number(form.weight) > 0
    )
      quoteTimer = setTimeout(() => calculate(false), 400);
  },
);
async function calculate(showErrors = true, data = payload()) {
  clearTimeout(quoteTimer);
  const sequence = ++quoteSequence;
  quoting.value = true;
  quoteError.value = '';
  try {
    const result = await api('/quotes', { method: 'POST', data });
    if (sequence === quoteSequence) quote.value = result;
    return result;
  } catch (e) {
    if (sequence === quoteSequence) quoteError.value = e.message;
    if (showErrors) toast(e.message);
    return null;
  } finally {
    if (sequence === quoteSequence) quoting.value = false;
  }
}
async function submit() {
  if (submitting.value || !requireCustomer() || !isCustomer.value) return;
  if (bookingProblem.value) return toast(bookingProblem.value);
  if (!selectedRoute.value || !selectedStation.value || !receivingStation.value)
    return toast('请先选好寄件点和收货站');
  for (const [label, contact] of [
    ['寄件人', form.sender],
    ['收件人', form.recipient],
  ]) {
    if (!String(contact.name || '').trim()) return toast(`请填写${label}姓名`);
    if (!/^1[3-9]\d{9}$/.test(String(contact.phone || '').trim()))
      return toast(`请填写${label}的11位手机号`);
  }
  if (!form.goods.trim()) return toast('请填写物品名称');
  if (
    !Number.isFinite(Number(form.weight)) ||
    Number(form.weight) <= 0 ||
    Number(form.weight) > 1000
  )
    return toast('请填写大于0、最多1000公斤的大约重量');
  if (!agreed.value) return toast('请先勾选同意寄递服务协议');
  const data = payload();
  const fromName = selectedStation.value.name,
    toName = receivingStation.value.name;
  submitting.value = true;
  error.value = '';
  try {
    const latest = await calculate(true, data);
    if (!latest) return;
    const confirmed = await confirmAction(
      '确认寄件',
      `${fromName} → ${toName}\n交件日期：${data.bookingDate || '按线路班次'}\n收件人：${data.recipient.name} ${data.recipient.phone}\n预估运费 ¥${formatMoney(latest.totalCents)}，收货时付款。实际以站点核重为准。`,
    );
    if (!confirmed || !isCustomer.value) return;
    const order = await api('/orders', { method: 'POST', data });
    draftSubmitted = true;
    clearTimeout(quoteTimer);
    uni.removeStorageSync(draftKey);
    if (isCustomer.value) go(`/pages/order-detail/index?id=${order.id}&created=1`);
  } catch (e) {
    if (e.code === 'ROUTE_DATE_UNAVAILABLE' || e.code === 'ROUTE_BOOKING_CLOSED')
      await loadNetwork();
    error.value = e.message;
    toast(e.message);
  } finally {
    submitting.value = false;
  }
}
async function loadNetwork() {
  loading.value = true;
  error.value = '';
  try {
    await loadConfig();
    const [routeList, stationList] = await Promise.all([api('/routes'), api('/stations')]);
    routes.value = routeList.filter((route) => route.bookingMode !== 'by_request');
    stations.value = stationList;
    form.routeId = entryOptions.routeId || form.routeId || routes.value[0]?.id || '';
    if (!selectedRoute.value) form.routeId = routes.value[0]?.id || '';
    form.stationId = entryOptions.stationId || form.stationId;
    if (!selectedStation.value) form.stationId = availableStations.value[0]?.id || '';
    keepValidDestination(entryOptions.destinationStationId || form.destinationStationId);
    const date = entryOptions.bookingDate || form.bookingDate;
    form.bookingDate = bookingDates.value.includes(date) ? date : bookingDates.value[0] || '';
    selectionLocked.value = Boolean(
      !bookingProblem.value &&
      entryOptions.routeId === form.routeId &&
      entryOptions.stationId === form.stationId,
    );
    if (isCustomer.value) {
      if (!form.sender.name) form.sender.name = session.user.name || '';
      if (!form.sender.phone) form.sender.phone = session.user.phone || '';
    }
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
onLoad((options) => {
  entryOptions = options || {};
  loadNetwork();
});
onShow(loadContacts);
onUnload(() => {
  clearTimeout(quoteTimer);
  quoteSequence++;
});
</script>
<style scoped>
.ship-container {
  max-width: 760px;
}
.contact-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 16px;
}
.contact-picker {
  display: flex;
  align-items: center;
  justify-content: center;
}
.shipping-card,
.submit-card,
.login-card {
  margin-top: 20px;
}
.section-title {
  display: block;
  margin-bottom: 22px;
}
.demo-note {
  background: #fff3e6;
  color: #8b511c;
  padding: 14px 18px;
  border-radius: 12px;
  font-size: 16px;
  line-height: 1.7;
}
.picker-input {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  height: auto;
  min-height: 54px;
  line-height: 1.5;
}
.picker-input > text:first-child {
  flex: 1;
}
.station-summary {
  background: #f4f8f5;
  border-radius: 12px;
  padding: 18px;
}
.station-summary > text {
  display: block;
  line-height: 1.7;
}
.summary-label {
  color: #536a60;
  font-size: 16px;
}
.station-name {
  color: #253f32;
  font-size: 21px;
  font-weight: 700;
  margin-top: 5px;
}
.station-address,
.route-name {
  color: #586b61;
  font-size: 16px;
  margin-top: 7px;
}
.change-station {
  margin-top: 14px;
  width: 100%;
}
.receiving-field {
  margin-top: 24px;
  margin-bottom: 0;
}
.station-value {
  height: auto;
  min-height: 54px;
  display: flex;
  align-items: center;
  line-height: 1.6;
}
.field-note {
  display: block;
  margin-top: 10px;
  font-size: 16px;
  line-height: 1.7;
  color: #5f6e7b;
}
.last-field {
  margin-bottom: 0;
}
.login-card .btn {
  width: 100%;
  margin-top: 20px;
}
.price-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  font-size: 18px;
}
.price {
  color: #cf5b1f;
  font-size: 30px;
  font-weight: 700;
}
.payment-note {
  display: block;
  color: #4e5e6f;
  font-size: 17px;
  line-height: 1.7;
  margin-top: 10px;
}
.quote-error {
  color: #b34d32;
  line-height: 1.7;
  margin-top: 14px;
  font-size: 16px;
}
.quote-error .btn {
  width: 100%;
  margin-top: 12px;
}
.agreement {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  line-height: 1.8;
  color: #4f5f70;
  margin: 24px 0;
  font-size: 17px;
  cursor: pointer;
}
.agreement-box {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border: 2px solid #8393a2;
  border-radius: 6px;
  margin-top: 2px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  line-height: 1;
}
.agreement-box.checked {
  background: #ed6b28;
  border-color: #ed6b28;
  color: #fff;
}
.submit {
  width: 100%;
}
.after-submit {
  display: block;
  text-align: center;
  margin-top: 16px;
  font-size: 16px;
  line-height: 1.7;
  color: #5f6e7b;
}
.empty {
  display: flex;
  flex-direction: column;
  gap: 18px;
  font-size: 18px;
}
.empty .btn {
  width: 100%;
}
@media (max-width: 700px) {
  .shipping-card,
  .submit-card,
  .login-card {
    padding: 20px 16px;
  }
}
</style>
