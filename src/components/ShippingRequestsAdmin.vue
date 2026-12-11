<template>
  <view class="card requests-panel">
    <view class="between requests-toolbar">
      <text class="section-title">寄件需求</text>
      <view class="request-actions">
        <picker
          :range="filters"
          range-key="label"
          :value="filterIndex"
          :disabled="loading || saving"
          @change="changeFilter"
        >
          <view class="btn btn-outline">{{ filters[filterIndex].label }} ▾</view>
        </picker>
        <button class="btn btn-outline" :disabled="loading || saving" @click="loadList()">
          {{ loading ? '正在加载…' : '刷新' }}
        </button>
      </view>
    </view>
    <text v-if="listError" class="error-banner request-error">{{ listError }}</text>
    <view v-if="!loading && !listError && !items.length" class="empty">暂无寄件需求</view>

    <view v-for="item in items" :key="item.id" class="request-row">
      <view class="between request-summary">
        <text class="request-name">{{ item.origin }} → {{ item.destination }}</text>
        <text class="tag">{{ statusLabels[item.status] || item.status }}</text>
      </view>
      <text class="request-detail">{{ item.goods }} · 约 {{ item.weight }} 公斤</text>
      <view class="request-contacts">
        <text>寄件人 {{ item.senderName }} {{ item.senderPhone }}</text>
        <text>收件人 {{ item.recipientName }} {{ item.recipientPhone }}</text>
      </view>
      <text v-if="item.requestedStationName" class="request-detail">意向网点 {{ item.requestedStationName }}</text>
      <text class="request-time">登记于 {{ formatDate(item.createdAt) }}</text>

      <view v-if="item.offer" class="request-offer">
        <text class="offer-title">{{ item.offer.routeName }}</text>
        <text>{{ item.offer.stationName }} → {{ item.offer.destinationStationName }}</text>
        <text v-if="item.offer.stationAddress">交件地点 {{ item.offer.stationAddress }}</text>
        <text v-if="item.offer.destinationStationAddress">取货地点 {{ item.offer.destinationStationAddress }}</text>
        <text>{{ item.offer.bookingDate }} 交件 · 预估 ¥{{ formatMoney(item.offer.amountCents) }}</text>
      </view>
      <text v-if="item.reason" class="request-detail">{{ item.reason }}</text>

      <view v-if="['pending', 'offered'].includes(item.status)" class="request-actions">
        <button class="btn btn-outline" :disabled="loading || saving" @click="openEditor(item, 'offer')">
          {{ item.status === 'offered' ? '修订方案' : '提议方案' }}
        </button>
        <button class="btn btn-quiet" :disabled="loading || saving" @click="openEditor(item, 'decline')">
          拒绝需求
        </button>
      </view>
      <button
        v-if="item.orderId"
        class="btn btn-quiet order-button"
        @click="emit('open-order', item.orderId)"
      >
        查看已生成运单
      </button>

      <view v-if="editor?.id === item.id" class="request-editor">
        <text v-if="actionError" class="error-banner request-error">{{ actionError }}</text>
        <template v-if="editor.mode === 'offer'">
          <text v-if="loadingCatalog">正在读取可预约班次…</text>
          <template v-else-if="catalogError">
            <text class="error-banner request-error">{{ catalogError }}</text>
            <view class="request-actions">
              <button class="btn btn-outline" @click="loadCatalog">重新读取班次</button>
            </view>
          </template>
          <template v-else-if="!routes.length">
            <text>当前没有可预约的合作班次。</text>
            <view class="request-actions">
              <button class="btn btn-outline" @click="emit('configure', 'stations')">配置网点</button>
              <button class="btn btn-outline" @click="emit('configure', 'routes')">配置线路</button>
            </view>
          </template>
          <template v-else>
            <view class="offer-fields">
              <view v-for="field in offerFields" :key="field.name" class="field">
                <text class="field-label">{{ field.label }}</text>
                <button
                  class="input picker-value"
                  :disabled="saving || field.options.length < 2"
                  @click="expandedField = expandedField === field.name ? '' : field.name"
                >
                  {{ field.options[selectedIndex(field)].label }} ▾
                </button>
                <scroll-view v-if="expandedField === field.name" scroll-y class="offer-choices">
                  <button
                    v-for="option in field.options.slice(1)"
                    :key="option.id"
                    class="offer-choice"
                    @click="changeOfferField(field, option.id)"
                  >{{ option.label }}</button>
                </scroll-view>
              </view>
              <view class="field">
                <text class="field-label">具体交件地点（选填）</text>
                <input
                  v-model="plan.stationAddress"
                  class="input"
                  placeholder="填写街道、门牌或地标"
                  maxlength="160"
                  :disabled="saving || !plan.stationId"
                />
              </view>
              <view class="field">
                <text class="field-label">具体取货地点（选填）</text>
                <input
                  v-model="plan.destinationStationAddress"
                  class="input"
                  placeholder="填写街道、门牌或地标"
                  maxlength="160"
                  :disabled="saving || !plan.destinationStationId"
                />
              </view>
            </view>
            <button class="btn btn-primary" :disabled="saving || !canOffer" @click="submit(item)">
              {{ saving ? '正在提交…' : '发给客户' }}
            </button>
          </template>
        </template>
        <template v-else>
          <view class="field">
            <text class="field-label">拒绝原因（客户可见）</text>
            <textarea
              v-model="reason"
              class="textarea decline-reason"
              placeholder="说明目前无法安排的原因"
              :maxlength="300"
              :disabled="saving"
            />
          </view>
          <button class="btn btn-primary" :disabled="saving || !reason.trim()" @click="submit(item)">
            {{ saving ? '正在提交…' : '确认拒绝' }}
          </button>
        </template>
        <button class="btn btn-quiet" :disabled="saving" @click="closeEditor">返回列表</button>
      </view>
    </view>

    <view v-if="total > 0" class="between requests-pagination">
      <text>{{ total }} 条 · 第 {{ page }} / {{ pageCount }} 页</text>
      <view class="request-actions">
        <button class="btn btn-outline" :disabled="loading || saving || page <= 1" @click="loadList(page - 1)">
          上一页
        </button>
        <button
          class="btn btn-outline"
          :disabled="loading || saving || page >= pageCount"
          @click="loadList(page + 1)"
        >
          下一页
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { api, formatDate, formatMoney, toast } from '../lib/api.js';

const emit = defineEmits(['configure', 'open-order']);
const statusLabels = {
  pending: '待处理',
  offered: '已提议',
  declined: '已拒绝',
  cancelled: '已取消',
  booked: '已登记运单',
};
const filters = [
  { value: '', label: '全部状态' },
  ...Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
];
const filterIndex = ref(0);
const items = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));
const loading = ref(false);
const listError = ref('');
const editor = ref(null);
const saving = ref(false);
const actionError = ref('');
const reason = ref('');
const expandedField = ref('');
const plan = reactive({
  routeId: '', stationId: '', destinationStationId: '', bookingDate: '',
  stationAddress: '', destinationStationAddress: '',
});
const routes = ref([]);
const catalogError = ref('');
const loadingCatalog = ref(false);

const route = computed(() => routes.value.find((item) => item.id === plan.routeId));
const originStations = computed(() => route.value?.stations.slice(0, -1) || []);
const destinationStations = computed(() => {
  const stations = route.value?.stations || [];
  const origin = stations.findIndex((item) => item.id === plan.stationId);
  return origin < 0 ? [] : stations.slice(origin + 1);
});
const dates = computed(() => route.value?.bookingAvailability.dates || []);
const canOffer = computed(() =>
  Boolean(route.value &&
    originStations.value.some((station) => station.id === plan.stationId) &&
    destinationStations.value.some((station) => station.id === plan.destinationStationId) &&
    dates.value.includes(plan.bookingDate)),
);

const offerFields = computed(() => [
  { name: 'routeId', label: '运输线路', choices: routes.value },
  { name: 'stationId', label: '寄件站', choices: originStations.value },
  { name: 'destinationStationId', label: '提货站', choices: destinationStations.value },
  { name: 'bookingDate', label: '交件日期', choices: dates.value.map((value) => ({ id: value, name: value })) },
].map(({ name, label, choices }) => ({
  name,
  label,
  options: [{ id: '', label: `请选择${label}` }, ...choices.map((item) => ({ id: item.id, label: item.name }))],
})));

function selectedIndex(field) {
  return Math.max(0, field.options.findIndex((item) => item.id === plan[field.name]));
}

function changeOfferField(field, id) {
  plan[field.name] = id;
  expandedField.value = '';
  if (field.name === 'routeId') {
    plan.stationId = '';
    plan.bookingDate = '';
  }
  if (field.name === 'routeId' || field.name === 'stationId') plan.stationAddress = '';
  if (field.name === 'destinationStationId') plan.destinationStationAddress = '';
  if (!destinationStations.value.some((item) => item.id === plan.destinationStationId)) {
    plan.destinationStationId = '';
    plan.destinationStationAddress = '';
  }
}

function closeEditor() {
  editor.value = null;
  actionError.value = '';
}

async function loadList(targetPage = page.value, targetFilter = filterIndex.value) {
  if (loading.value) return;
  loading.value = true;
  listError.value = '';
  const status = filters[targetFilter].value;
  const fetchPage = (value) => api(`/admin/shipping-requests?page=${value}${status ? `&status=${status}` : ''}`);
  try {
    let result = await fetchPage(targetPage);
    const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
    if (!result.items.length && targetPage > lastPage) result = await fetchPage(lastPage);
    items.value = result.items;
    total.value = result.total;
    page.value = result.page;
    pageSize.value = result.pageSize;
    filterIndex.value = targetFilter;
    if (editor.value && !items.value.some((item) => item.id === editor.value.id && item.revision === editor.value.revision))
      closeEditor();
  } catch (error) {
    listError.value = error.message || '寄件需求加载失败。';
  } finally {
    loading.value = false;
  }
}

function changeFilter(event) {
  closeEditor();
  loadList(1, Number(event.detail.value));
}

async function loadCatalog() {
  const currentEditor = editor.value;
  if (!currentEditor) return;
  loadingCatalog.value = true;
  catalogError.value = '';
  try {
    const [publicRoutes, publicStations] = await Promise.all([api('/routes'), api('/stations')]);
    if (editor.value !== currentEditor) return;
    const validStations = new Map(publicStations.filter((item) => !item.directoryOnly).map((item) => [item.id, item]));
    routes.value = publicRoutes
      .filter((item) => item.active && item.bookingAvailability?.available && item.bookingAvailability.dates?.length)
      .map((item) => ({
        ...item,
        stations: item.stops.map((stop) => validStations.get(stop.stationId)).filter(Boolean),
      }))
      .filter((item) => item.stations.length >= 2);
    if (!route.value) plan.routeId = '';
    if (!originStations.value.some((item) => item.id === plan.stationId)) {
      plan.stationId = '';
      plan.stationAddress = '';
    }
    if (!destinationStations.value.some((item) => item.id === plan.destinationStationId)) {
      plan.destinationStationId = '';
      plan.destinationStationAddress = '';
    }
    if (!dates.value.includes(plan.bookingDate)) plan.bookingDate = '';
  } catch (error) {
    if (editor.value === currentEditor) catalogError.value = error.message || '班次加载失败。';
  } finally {
    if (editor.value === currentEditor) loadingCatalog.value = false;
  }
}

function openEditor(item, mode) {
  expandedField.value = '';
  editor.value = { id: item.id, revision: item.revision, mode };
  actionError.value = '';
  reason.value = '';
  if (mode === 'decline') return;
  const previous = item.offer;
  Object.assign(plan, {
    routeId: previous?.routeId || '',
    stationId: previous?.stationId || '',
    destinationStationId: previous?.destinationStationId || '',
    bookingDate: previous?.bookingDate || '',
    stationAddress: previous?.stationAddress || '',
    destinationStationAddress: previous?.destinationStationAddress || '',
  });
  loadCatalog();
}

async function submit(item) {
  if (saving.value || editor.value?.id !== item.id) return;
  const { mode, revision } = editor.value;
  const isOffer = mode === 'offer';
  if (isOffer ? !canOffer.value : !reason.value.trim()) return;
  const data = isOffer ? { ...plan, revision } : { reason: reason.value.trim(), revision };
  saving.value = true;
  actionError.value = '';
  try {
    await api(`/admin/shipping-requests/${encodeURIComponent(item.id)}/${mode}`, { method: 'POST', data });
    closeEditor();
    toast(isOffer ? '方案已提交' : '已拒绝需求');
    await loadList();
  } catch (error) {
    if (error.status === 409) {
      closeEditor();
      await loadList();
      if (!listError.value) listError.value = error.message || '需求状态已更新，请重新处理。';
    } else {
      actionError.value = error.message || '提交失败，请重试。';
    }
  } finally {
    saving.value = false;
  }
}

onMounted(() => loadList());
</script>

<style scoped>
.requests-toolbar,
.request-summary,
.requests-pagination {
  gap: 12px;
  flex-wrap: wrap;
}
.request-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.request-row {
  display: grid;
  gap: 8px;
  border-top: 1px solid #e5eaf0;
  margin-top: 16px;
  padding-top: 16px;
  overflow-wrap: anywhere;
}
.request-name,
.offer-title {
  font-weight: 700;
}
.request-detail,
.request-contacts {
  color: #43566d;
}
.request-contacts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
}
.request-time {
  color: #5f6e80;
  font-size: 13px;
}
.request-offer,
.request-editor {
  display: grid;
  gap: 8px;
  padding: 12px;
  background: #f8f9fb;
  border-radius: 10px;
}
.request-editor > .btn,
.order-button {
  justify-self: start;
}
.request-error {
  display: block;
  margin: 8px 0;
}
.offer-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
  gap: 8px;
}
.picker-value {
  display: flex;
  align-items: center;
  width: 100%;
  margin: 0;
  text-align: left;
  line-height: 1.45;
  height: auto;
  min-height: 45px;
  overflow-wrap: anywhere;
}
.offer-choices { max-height: 230px; border: 1px solid #c4d3df; border-radius: 8px; background: white; box-sizing: border-box; }
.offer-choice { margin: 0; padding: 10px 12px; min-height: 44px; text-align: left; line-height: 1.45; font-size: 15px; color: #203950; background: white; }
.decline-reason {
  width: 100%;
}
.requests-pagination {
  margin-top: 20px;
}
</style>
