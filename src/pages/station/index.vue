<template>
  <view class="page">
    <AppHeader title="站点工作台" />
    <view class="container station-work">
      <OpsAccess v-if="session.user?.role !== 'station'" role="station" @ready="search" />
      <template v-else>
        <view class="card pane">
          <text class="section-title">{{ stationName || '本站运单' }}</text>
          <input class="input" v-model="query" placeholder="输入运单号查询" @confirm="search" />
          <view class="buttons">
            <button class="btn btn-primary" @click="changeList(false)">待办理</button>
            <button class="btn btn-outline" @click="changeList(true)">历史运单</button>
            <button class="btn btn-outline" @click="search">查询</button>
          </view>
          <text>{{ history ? '历史运单' : '待办理运单' }}</text>
          <text v-if="!loading && !items.length">当前条件没有运单。</text>
          <button
            v-for="item in items"
            :key="item.id"
            class="btn btn-quiet task"
            @click="open(item.id)"
          >
            {{ item.waybillNo }} · {{ item.goods }} · {{ statusLabels[item.status] }}
          </button>
          <button v-if="hasMore" class="btn btn-outline" :disabled="loading" @click="more">
            加载更多
          </button>
        </view>
        <view v-if="error" class="error-banner">{{ error }}</view>
        <view v-if="order" class="card pane">
          <text class="section-title">{{ order.goods }} · {{ statusLabels[order.status] }}</text>
          <text>{{ order.waybillNo }}</text>
          <text>
            {{ order.stationSnapshot?.name }} → {{ order.destinationStationSnapshot?.name }}
          </text>
          <text>承运人 · {{ order.courierName || '待指派' }}</text>
          <text>收件人 · {{ order.recipient.name }} {{ order.recipient.phone }}</text>
          <text>运费 · ¥{{ formatMoney(order.amountCents) }}</text>
          <template v-if="action">
            <FulfillmentFields :order="order" v-model="fulfillment" />
            <textarea
              v-model="handoverNote"
              class="input note"
              maxlength="200"
              placeholder="交接备注（选填）"
            />
            <button class="btn btn-primary" :disabled="busy" @click="advance">
              {{ action.label }}
            </button>
          </template>
          <view v-else-if="order.status === 'picked_up' && !order.courierId && order.stationId === session.user?.stationId">
            <text>包裹已收件，等待管理员指派运输员。</text>
            <button class="btn btn-outline" @click="refreshOrder">刷新派单状态</button>
          </view>
          <ShipmentException :order="order" @changed="refreshOrder" />
          <Timeline :events="order.events" />
        </view>
        <button class="btn btn-outline" @click="signOut">退出站点账号</button>
      </template>
    </view>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import OpsAccess from '../../components/OpsAccess.vue';
import FulfillmentFields from '../../components/FulfillmentFields.vue';
import ShipmentException from '../../components/ShipmentException.vue';
import Timeline from '../../components/Timeline.vue';
import {
  api,
  session,
  confirmAction,
  formatMoney,
  logout,
  statusLabels,
  toast,
} from '../../lib/api.js';
const query = ref(''),
  history = ref(false),
  items = ref([]),
  page = ref(1),
  hasMore = ref(false),
  loading = ref(false),
  busy = ref(false),
  error = ref('');
const order = ref(null),
  stationName = ref(''),
  fulfillment = ref({}),
  handoverNote = ref('');
let requestNumber = 0,
  selectionNumber = 0;
const actions = {
  pending_pickup: { next: 'picked_up', label: '称重并接收包裹', description: '寄件站已接收包裹', origin: true },
  picked_up: { next: 'in_transit', label: '交给已指派运输员并发运', description: '寄件站已将包裹交给运输员发运', origin: true },
  in_transit: { next: 'delivering', label: '接收运输员交件并登记到站', description: '提货站已接收包裹', origin: false },
  delivering: { next: 'delivered', label: '核验领件并签收', description: '站点已核验领件并完成签收', origin: false },
};
const action = computed(() => {
  const data = actions[order.value?.status];
  if (!data) return null;
  if (order.value.status === 'picked_up' && !order.value.courierId) return null;
  const stationId = data.origin ? order.value.stationId : order.value.destinationStationId;
  return stationId === session.user?.stationId ? data : null;
});
async function fetchPage(next) {
  if (session.user?.role !== 'station') return;
  const seq = ++requestNumber;
  loading.value = true;
  error.value = '';
  try {
    const result = await api(
      '/station/tasks?page=' +
        next +
        '&history=' +
        (history.value ? '1' : '0') +
        '&q=' +
        encodeURIComponent(query.value.trim()),
    );
    if (seq !== requestNumber) return;
    items.value =
      next === 1
        ? result.items
        : [
            ...items.value,
            ...result.items.filter((row) => !items.value.some((old) => old.id === row.id)),
          ];
    stationName.value = result.stationName;
    page.value = next;
    hasMore.value = result.hasMore;
  } catch (e) {
    if (seq === requestNumber) error.value = e.message;
  } finally {
    if (seq === requestNumber) loading.value = false;
  }
}
function search() {
  ++selectionNumber;
  order.value = null;
  return fetchPage(1);
}
function more() {
  if (!loading.value) fetchPage(page.value + 1);
}
function changeList(value) {
  history.value = value;
  search();
}
async function open(id) {
  const seq = ++selectionNumber;
  try {
    const result = await api('/orders/' + encodeURIComponent(id));
    if (seq !== selectionNumber) return;
    order.value = result;
    fulfillment.value = {};
    handoverNote.value = '';
    error.value = '';
  } catch (e) {
    if (seq === selectionNumber) error.value = e.message;
  }
}
async function refreshOrder() {
  if (order.value) await open(order.value.id);
  await fetchPage(1);
}
async function advance() {
  if (!action.value || busy.value) return;
  busy.value = true;
  try {
    const next = action.value;
    if (!(await confirmAction(next.label, '请按实际交接情况登记运单 ' + order.value.waybillNo)))
      return;
    await api('/orders/' + order.value.id + '/events', {
      method: 'POST',
      data: {
        ...fulfillment.value,
        status: next.next,
        description: [next.description, handoverNote.value.trim()].filter(Boolean).join('。'),
        location: stationName.value,
      },
    });
    await refreshOrder();
    toast('交接已登记');
  } catch (e) {
    error.value = e.message;
    toast(e.message);
  } finally {
    busy.value = false;
  }
}
async function signOut() {
  try {
    await logout();
  } catch (e) {
    toast(e.message);
  } finally {
    ++requestNumber;
    search();
    items.value = [];
    error.value = '';
  }
}
onShow(search);
</script>
<style scoped>
.station-work {
  max-width: 780px;
  padding-bottom: 32px;
}
.pane {
  display: flex;
  flex-direction: column;
  gap: 13px;
  padding: 18px;
  margin: 14px 0;
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.pane button {
  margin: 0;
}
.task {
  height: auto;
  white-space: normal;
  text-align: left;
}
.note {
  width: 100%;
  height: 74px;
  box-sizing: border-box;
}
</style>
