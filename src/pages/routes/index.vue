<template>
  <view class="page simple-page">
    <AppHeader title="去哪里寄件" />
    <view class="container station-container">
      <view class="mode-tabs">
        <button
          class="btn"
          :class="online ? 'btn-outline' : 'btn-primary'"
          @click="selectTab('stations')"
        >全部网点</button>
        <button
          class="btn"
          :class="online ? 'btn-primary' : 'btn-outline'"
          @click="selectTab('booking')"
        >按线路寄件</button>
      </view>
      <button class="btn btn-outline filter-toggle" @click="filtersOpen = !filtersOpen">
        {{ filtersOpen ? '收起筛选' : '按乡镇或目的地筛选' }}
      </button>
      <view v-if="filtersOpen" class="card search-card">
        <view class="field">
          <text class="field-label">你在哪个乡镇</text>
          <input
            v-model="origin"
            class="input"
            placeholder="输入乡镇、村名或区县"
            @confirm="search"
          />
          <AreaPicker
            :districts="hezeAreas.districts"
            :source-date="hezeAreas.sourceDate"
            :as-of="hezeAreas.asOf"
            @select="selectArea"
          />
        </view>
        <view class="field">
          <text class="field-label">寄到哪里（可不填）</text>
          <input
            v-model="destination"
            class="input"
            placeholder="输入收货的乡镇或区县"
            @confirm="search"
          />
        </view>
        <view class="search-actions">
          <button class="btn btn-primary" :disabled="loading" @click="search">
            {{ loading ? '正在查找…' : '查找寄件点' }}
          </button>
          <button class="btn btn-outline" :disabled="loading" @click="reset">清除筛选</button>
        </view>
      </view>
      <view class="request-links">
        <button class="btn btn-outline" @click="requestShipping()">按地址申请寄件</button>
        <button class="btn btn-quiet" @click="go('/pages/shipping-requests/index')">我的寄件申请</button>
      </view>
      <view v-if="error" class="error-banner">
        <text>{{ error }}</text>
        <button class="btn btn-outline" @click="search">重新查找</button>
      </view>
      <view v-else-if="online && statusMissing && !loading" class="card empty-card">
        <text>部分线路的预约状态暂时无法查询。</text>
        <button class="btn btn-outline" @click="search">重新查询班次</button>
        <button class="btn btn-outline" @click="selectTab('stations')">查网点电话</button>
      </view>
      <view v-if="!error" class="results-heading">
        <text v-if="loading || !online || !statusMissing || stationCards.length" class="section-title">
          {{ loading ? '正在查找…' : online ? `${stationCards.length} 个线路寄件点` : `找到 ${stationCards.length} 个网点` }}
        </text>
        <text v-if="searchedOrigin || searchedDestination" class="filter-summary">
          {{ searchedOrigin || '不限出发地' }} → {{ searchedDestination || '不限目的地' }}
        </text>
      </view>
      <view v-if="!loading && !error && !stationCards.length && !(online && statusMissing)" class="card empty-card">
        <text class="section-title">{{ !online ? '暂时没找到网点' : routes.length ? '暂时没有符合条件的可预约班次' : '暂未开通在线寄件线路' }}</text>
        <text>可按地址提交寄件申请，查看运营人员安排的站点、日期和预估运费。</text>
        <button v-if="online" class="btn btn-outline" @click="selectTab('stations')">查看全部网点</button>
        <button v-if="searchedOrigin || searchedDestination" class="btn btn-outline" @click="reset">清除筛选</button>
      </view>
      <view v-for="station in visibleStations" :key="station.id" class="card station-card">
        <view class="station-heading">
          <Icon name="location" :size="26" tone="orange" />
          <text class="station-name">{{ station.name }}</text>
        </view>
        <view v-if="!station.canBook" class="request-station">
          <button class="btn btn-primary" @click="requestShipping(station)">选这里寄件</button>
          <text class="pickup-note">先提交寄件申请，工作人员安排后，在「我的寄件申请」确认交件地点和日期。</text>
        </view>
        <text v-if="!online && !station.directoryOnly" class="section-title vehicles-heading">从本站寄出的线路</text>
        <view v-if="!station.directoryOnly && !station.routes.length" class="no-vehicles">
          本站暂时没有可直接预约的班次。
        </view>
        <view v-for="route in station.routes" :key="route.id" class="vehicle-card">
          <button class="vehicle-map-link" @click="openVehicleMap(route)">
            <view class="vehicle-map-name">
              <text class="route-name">{{ route.name }}</text>
              <text class="vehicle-map-caption">{{ route.vehicleNo ? route.vehicleNo + ' · ' : '' }}查看车辆位置</text>
            </view>
            <Icon name="location" :size="24" />
          </button>
          <text class="route-destination">从这里可寄往：{{ onwardPlaces(route, station.id) }}</text>
          <button
            v-if="route.bookingMode !== 'by_request' && route.bookingAvailability?.available"
            class="btn btn-primary choose-station"
            @click="choose(station, route)"
          >选这里寄件</button>
          <text v-else-if="route.bookingMode === 'by_request'" class="pickup-note">提交寄件申请后，由运营人员安排交件日期。</text>
          <text v-else class="pickup-note">{{ route.bookingAvailability?.reason || (route.bookingAvailability?.available === false ? '暂无可预约班次' : '暂时查不到该班次的预约状态') }}</text>
          <text v-if="searchedDestination && route.bookingAvailability?.available" class="pickup-note">
            已选到货站：{{ matchingDestination(route, station.id)?.name }}
          </text>
          <text class="route-info">班次：{{ routeSchedule(route) }}</text>
          <text class="route-info">本站到车时间：{{ stationArrival(route, station.id) }}</text>
          <text v-if="route.bookingAvailability?.cutoffTime" class="route-info">
            交件截止：{{ route.bookingAvailability.cutoffTime }}
          </text>
          <text v-if="route.bookingAvailability?.nextDate" class="route-info">
            最近可交件：{{ route.bookingAvailability.nextDate }}
            <text v-if="route.bookingAvailability.todayReason"> · {{ route.bookingAvailability.todayReason }}</text>
          </text>
          <text v-if="route.driverName" class="route-info">
            {{ route.driverName }}
          </text>
          <button
            v-if="isDialablePhone(route.driverPhone)"
            class="btn btn-outline driver-call"
            @click="call(route.driverPhone)"
          >
            联系司机 {{ route.driverPhone }}
          </button>
          <button class="btn btn-outline" @click="toggleStops(station.id, route.id)">
            {{ expanded === `${station.id}:${route.id}` ? '收起沿途站点' : '看沿途站点' }}
            <text>{{ expanded === `${station.id}:${route.id}` ? '⌃' : '⌄' }}</text>
          </button>
          <view v-if="expanded === `${station.id}:${route.id}`" class="stops-detail">
            <view
              v-for="(stop, index) in route.stops"
              :key="`${route.id}-${index}`"
              class="stop-card"
            >
              <text class="stop-name">{{ index + 1 }}. {{ stop.name }}</text>
              <text v-if="index === route.stops.length - 1" class="last-stop">
                {{ stop.stationId ? '终点站 · 到这里取件' : '线路终点' }}
              </text>
              <text class="stop-info">地址：{{ stopAddress(stop) }}</text>
              <text class="stop-info">到站时间：{{ stop.arrivalTime || '请电话确认' }}</text>
              <text v-if="stop.contactName" class="stop-info">联系人：{{ stop.contactName }}</text>
              <button
                v-if="isDialablePhone(stop.phone)"
                class="btn btn-outline"
                @click="call(stop.phone, stationMap.get(stop.stationId))"
              >
                联系这一站 {{ stop.phone }}
              </button>
            </view>
          </view>
        </view>
        <view class="station-info">
          <text>地址：{{ stationAddress(station) }}</text>
          <text>营业时间：{{ station.hours || '请电话确认' }}</text>
          <text v-if="station.contactName">联系人：{{ station.contactName }}</text>
        </view>
        <button
          v-for="phone in stationPhones(station)"
          :key="phone"
          class="btn btn-primary call-station"
          @click="call(phone, station)"
        >
          <Icon name="headphones" :size="22" tone="white" />
          打电话 {{ phone }}
        </button>
        <button class="btn btn-outline copy-address" @click="copyText(stationAddress(station))">
          复制地址
        </button>
        <view
          v-if="station.sourceUrl || station.sourceName || station.sourceDate || station.checkedAt"
          class="source-note"
        >
          资料来自{{ station.sourceName || '公众号' }}
          <text v-if="station.sourceDate">，资料日期 {{ station.sourceDate }}</text>
          <text v-if="station.checkedAt">，查询于 {{ station.checkedAt }}</text>
          ，请电话确认。
        </view>
        <view v-if="station.directoryOnly" class="directory-details">
          <text class="section-title vehicles-heading">经营、途经地点</text>
          <text class="directory-destinations">
            {{
              station.destinations?.length
                ? station.destinations.join('、')
                : '经营方向待确认，请先打电话询问'
            }}
          </text>
          <text class="directory-note">寄件办法、班次和沿途停靠地点，请打电话确认。</text>
        </view>
      </view>
      <button
        v-if="visibleCount < stationCards.length"
        class="btn btn-outline more-stations"
        @click="visibleCount += 20"
      >
        再看20个寄件点
      </button>
    </view>
    <BottomNav active="ship" />
  </view>
</template>
<script setup>
import { ref, computed } from 'vue';
import { onLoad, onShareAppMessage } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import Icon from '../../components/Icon.vue';
import AreaPicker from '../../components/AreaPicker.vue';
import hezeAreas from '../../../data-import/heze-townships.json';
import { api, session, loadConfig, go, toast, copyText } from '../../lib/api.js';

onShareAppMessage(() => ({
  title: '菏泽乡运通｜找附近的寄件点',
  path: online.value ? '/pages/routes/index?tab=booking' : '/pages/routes/index',
}));
const tab = ref('stations');
const online = computed(() => tab.value === 'booking');
const filtersOpen = ref(false);
const origin = ref(''),
  destination = ref(''),
  searchedOrigin = ref(''),
  searchedDestination = ref(''),
  routes = ref([]),
  stations = ref([]),
  loading = ref(false),
  error = ref(''),
  expanded = ref(''),
  visibleCount = ref(20);
let networkLoadedAt = 0;
const statusMissing = computed(() =>
  routes.value.some((route) => typeof route.bookingAvailability?.available !== 'boolean'),
);
const stationMap = computed(() => new Map(stations.value.map((station) => [station.id, station])));
const directoryPriority = (station) =>
  Number(Boolean(station.directoryOnly && (station.sourceUrl || station.sourceName)));
const stationSourceTime = (station) => {
  const time = Date.parse(station.checkedAt || station.sourceDate || '');
  return Number.isNaN(time) ? 0 : time;
};
const contains = (text, query) =>
  String(text || '')
    .toLowerCase()
    .includes(query.toLowerCase());
const stationAddress = (station) =>
  [
    station.province,
    station.city,
    station.district === '待核对' ? '' : station.district,
    station.address,
  ]
    .filter(Boolean)
    .join(' ');
const fromIndex = (route, stationId) =>
  (route.stops || []).findIndex((stop) => stop.stationId === stationId);
function stationArrival(route, stationId) {
  const index = fromIndex(route, stationId);
  return (index === 0 ? route.departureTime : route.stops[index]?.arrivalTime) || '请电话确认';
}
const weekdayNames = ['一', '二', '三', '四', '五', '六', '日'];
function routeSchedule(route) {
  if (!route.serviceWeekdays || route.serviceWeekdays.length === 7)
    return route.schedule || '每天发车';
  return route.serviceWeekdays.map((day) => `周${weekdayNames[day - 1]}`).join('、');
}
function stopAddress(stop) {
  const station = stationMap.value.get(stop.stationId);
  return station ? stationAddress(station) : stop.address || '待补充';
}
function laterStations(route, stationId) {
  const index = fromIndex(route, stationId);
  if (index < 0 || index >= (route.stops || []).length - 1) return [];
  return route.stops.slice(index + 1).filter((stop) => {
    const station = stationMap.value.get(stop.stationId);
    return station && !station.directoryOnly;
  });
}
function matchingDestination(route, stationId) {
  const later = laterStations(route, stationId);
  if (!searchedDestination.value) return later[later.length - 1];
  return later.find((stop) => {
    const text = `${stop.name} ${stopAddress(stop)} ${stop === route.stops[route.stops.length - 1] ? route.destination : ''}`;
    return contains(text, searchedDestination.value);
  });
}
const stationCards = computed(() =>
  stations.value
    .filter((station) => !online.value || !station.directoryOnly)
    .filter(
      (station) =>
        !searchedOrigin.value ||
        contains(`${station.name} ${stationAddress(station)}`, searchedOrigin.value),
    )
    .map((station) => {
      const servingRoutes = station.directoryOnly
        ? []
        : routes.value.filter((route) =>
            (!online.value || route.bookingAvailability?.available) &&
            matchingDestination(route, station.id),
          );
      return { ...station, routes: servingRoutes, canBook: servingRoutes.some((route) => route.bookingMode !== 'by_request' && route.bookingAvailability?.available) };
    })
    .filter((station) => {
      if (online.value) return station.routes.length > 0;
      if (station.directoryOnly)
        return (
          !searchedDestination.value ||
          !station.destinations?.length ||
          station.destinations?.some((place) => contains(place, searchedDestination.value))
        );
      return !searchedDestination.value || station.routes.length > 0;
    })
    .sort(
      (a, b) => {
        const unknownDirection = (station) =>
          Number(Boolean(searchedDestination.value && station.directoryOnly && !station.destinations?.length));
        return unknownDirection(a) - unknownDirection(b) ||
          directoryPriority(b) - directoryPriority(a) ||
          stationSourceTime(b) - stationSourceTime(a);
      },
    ),
);
const visibleStations = computed(() => stationCards.value.slice(0, visibleCount.value));
const isDialablePhone = (phone) => /^(?:1[3-9]\d{9}|0\d{2,3}-?\d{7,8})$/.test(phone || '');
function stationPhones(station) {
  return [...new Set([station.phone, ...(station.phones || [])].filter(isDialablePhone))];
}
function selectArea(name) {
  origin.value = name;
  search();
}
function onwardPlaces(route, stationId) {
  return laterStations(route, stationId)
    .map((stop) => stop.name)
    .join('、');
}
function selectTab(value) {
  tab.value = value;
  expanded.value = '';
  visibleCount.value = 20;
}
async function search() {
  expanded.value = '';
  visibleCount.value = 20;
  searchedOrigin.value = origin.value.trim();
  searchedDestination.value = destination.value.trim();
  if (loading.value || Date.now() - networkLoadedAt < 120000) return;
  loading.value = true;
  error.value = '';
  try {
    if (!session.config) await loadConfig();
    const result = await Promise.all([api('/routes'), api('/stations')]);
    routes.value = result[0];
    stations.value = result[1];
    networkLoadedAt = statusMissing.value ? 0 : Date.now();
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
function reset() {
  origin.value = '';
  destination.value = '';
  search();
}
function toggleStops(stationId, routeId) {
  const key = `${stationId}:${routeId}`;
  expanded.value = expanded.value === key ? '' : key;
}
function openVehicleMap(route) {
  uni.navigateTo({ url: `/pages/vehicle-map/index?routeId=${encodeURIComponent(route.id)}` });
}
async function call(phone, station) {
  if (!isDialablePhone(phone)) return;
  if (session.config?.demoMode && !station?.sourceUrl) {
    return toast('请联系网点确认电话号码');
  }
  uni.makePhoneCall({ phoneNumber: phone, fail: () => toast('未能拨号，请稍后重试') });
}
function choose(station, route) {
  if (station.directoryOnly) return toast('请先打电话确认寄件办法');
  if (!route.bookingAvailability?.available) return toast(route.bookingAvailability?.reason || '暂无可预约班次');
  const target = matchingDestination(route, station.id);
  if (!target) return toast('这条线路暂不能从这里寄件，请先电话确认');
  go(
    `/pages/ship/index?routeId=${encodeURIComponent(route.id)}&stationId=${encodeURIComponent(station.id)}&destinationStationId=${encodeURIComponent(target.stationId)}`,
  );
}

function requestShipping(station) {
  const query = [['action', 'new'], ['stationId', station?.id], ['stationName', station?.name],
    ['origin', origin.value.trim() || (station?.district === '待核对' ? '' : station?.district)],
    ['destination', destination.value.trim()]];
  const parameters = query.filter(([, value]) => value).map(([key, value]) => `${key}=${encodeURIComponent(value)}`);
  go(`/pages/shipping-requests/index?${parameters.join('&')}`);
}

onLoad((options) => {
  if (options?.tab === 'booking') selectTab('booking');
  search();
});
</script>
<style scoped>
.station-container {
  max-width: 860px;
}
.mode-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 16px;
}
.request-links {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.request-station > .btn {
  width: 100%;
  margin-top: 16px;
}
.filter-toggle {
  width: 100%;
  margin-bottom: 12px;
}
.filter-summary {
  display: block;
  margin-top: 6px;
  color: #536273;
}
.demo-note {
  padding: 16px;
  margin-bottom: 18px;
  background: #fff1e5;
  color: #885520;
  border-radius: 12px;
  font-size: 17px;
  line-height: 1.8;
}
.search-card {
  margin-bottom: 24px;
}
.search-card .field {
  margin-bottom: 20px;
}
.search-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.results-heading {
  margin: 24px 0 16px;
}
.empty-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  font-size: 18px;
  line-height: 1.8;
}
.station-card {
  margin-bottom: 22px;
}
.station-heading {
  display: flex;
  align-items: center;
  gap: 10px;
}
.station-name {
  font-size: 24px;
  line-height: 1.5;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.station-info {
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 18px;
  line-height: 1.8;
  margin: 18px 0;
  color: #334a61;
}
.call-station,
.copy-address {
  width: 100%;
  margin-top: 12px;
}
.vehicles-heading {
  display: block;
  margin: 28px 0 14px;
  font-size: 20px;
}
.no-vehicles {
  font-size: 18px;
  color: #68788a;
  line-height: 1.8;
}
.vehicle-card {
  border: 1px solid #e4e9ee;
  border-radius: 14px;
  padding: 18px;
  margin-top: 14px;
  background: #fafbfd;
}
.vehicle-map-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  padding: 8px 12px;
  background: #fff3eb;
  color: #172d47;
  border-radius: 8px;
  text-align: left;
}
.vehicle-map-name {
  min-width: 0;
}
.vehicle-map-caption {
  display: block;
  color: #a84b1c;
  font-size: 14px;
  line-height: 20px;
}
.route-name {
  display: block;
  font-size: 21px;
  font-weight: 700;
  line-height: 1.6;
}
.route-destination {
  display: block;
  color: #b5511d;
  font-size: 18px;
  line-height: 1.8;
  margin-top: 12px;
}
.route-info {
  display: block;
  color: #41566c;
  font-size: 17px;
  line-height: 1.8;
  margin-top: 8px;
}
.vehicle-card > .btn {
  width: 100%;
  margin-top: 14px;
}
.stops-detail {
  margin-top: 18px;
}
.stop-card {
  border-left: 3px solid #f3ba98;
  background: #fff;
  padding: 16px;
  margin-top: 12px;
}
.stop-name {
  display: block;
  font-size: 19px;
  font-weight: 700;
  line-height: 1.6;
}
.last-stop {
  display: block;
  color: #a06435;
  font-size: 17px;
  margin-top: 6px;
}
.stop-info {
  display: block;
  font-size: 17px;
  color: #42566a;
  margin-top: 8px;
  line-height: 1.8;
}
.stop-card > .btn {
  margin-top: 14px;
  width: 100%;
}
.pickup-note {
  display: block;
  margin-top: 12px;
  font-size: 17px;
  line-height: 1.8;
  color: #68788a;
}
.source-note {
  display: block;
  color: #68788a;
  font-size: 17px;
  line-height: 1.8;
  margin-top: 14px;
}
.directory-destinations {
  display: block;
  font-size: 19px;
  line-height: 1.9;
  color: #a84c1d;
}
.directory-note {
  display: block;
  font-size: 17px;
  line-height: 1.8;
  color: #4c6277;
  margin-top: 12px;
}
.more-stations {
  width: 100%;
  margin: 22px 0;
}
@media (max-width: 700px) {
  .search-actions {
    grid-template-columns: 1fr;
  }
  .vehicle-card {
    padding: 16px;
  }
  .station-name {
    font-size: 22px;
  }
}
</style>
