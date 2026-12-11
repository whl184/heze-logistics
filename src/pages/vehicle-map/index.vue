<template>
  <view class="vehicle-page">
    <AppHeader title="车辆位置" />
    <view class="vehicle-content">
      <button class="back-button" @click="back">‹ 返回物流线路</button>
      <view v-if="!route" class="card">
        <text class="card-message">{{ error || '正在加载车辆与线路…' }}</text>
        <button v-if="error && routeId" class="btn btn-outline" @click="refresh">重新加载</button>
      </view>
      <template v-else>
        <view class="card vehicle-summary">
          <view>
            <text class="vehicle-title">{{ route.name }}</text>
            <text v-if="route.vehicleNo" class="vehicle-number">{{ route.vehicleNo }}</text>
          </view>
          <text class="vehicle-status" :class="{ live: position }">{{ statusLabel }}</text>
        </view>

        <view class="map-frame">
          <!-- #ifdef MP-WEIXIN -->
          <map
            id="vehicle-map"
            class="map-surface"
            :latitude="initialPoint.latitude"
            :longitude="initialPoint.longitude"
            :scale="mapBounds.length ? 14 : 10"
            :include-points="mapBounds"
            :markers="markers"
            :polyline="polyline"
          />
          <!-- #endif -->
          <!-- #ifdef H5 -->
          <VehicleMapWeb
            ref="webMap"
            class="map-surface"
            :path="path"
            :stops="mappedStops"
            :center="defaultCenter"
            :position="position"
            :schematic="schematic"
          />
          <!-- #endif -->
        </view>

        <view class="map-controls">
          <text v-if="path.length > 1" class="legend-item">
            <text class="legend-line" :class="{ dashed: schematic }" />
            {{ schematic ? '站点连线示意' : '运输线路' }}
          </text>
          <text v-else class="legend-item">线路点位待配置</text>
          <view class="map-actions">
            <button v-if="routeBounds.length > 1" class="map-button" @click="fitRoute">全览线路</button>
            <button v-if="position" class="map-button" @click="focusVehicle">定位车辆</button>
          </view>
        </view>
        <view class="location-note">
          <text>{{ error || locationNote }}</text>
          <button v-if="error" class="map-button" @click="refresh">重试</button>
        </view>

        <view class="card">
          <text class="stops-title">沿途站点</text>
          <view v-for="(stop, index) in route.stops" :key="index" class="stop-row">
            <text class="stop-index">{{ index + 1 }}</text>
            <text>{{ stop.name }}</text>
          </view>
        </view>
      </template>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue';
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import { api, formatDate, go } from '../../lib/api.js';
// #ifdef H5
import VehicleMapWeb from '../../components/VehicleMapWeb.vue';
const webMap = ref(null);
// #endif

const routeId = ref('');
const route = ref(null);
const error = ref('');
const locationStatus = ref('offline');
const position = ref(null);
const firstPosition = ref(null);
const defaultCenter = { latitude: 35.2473, longitude: 115.4402 };
let refreshTimer;
let expiryTimer;
let requestVersion = 0;
let visible = false;

const mappedStops = computed(() => (route.value?.stops || []).filter((stop) => stop.point));
const schematic = computed(() => !route.value?.path.length);
const path = computed(() => schematic.value ? mappedStops.value.map((stop) => stop.point) : route.value.path);
const routeBounds = computed(() =>
  schematic.value ? path.value : [...path.value, ...mappedStops.value.map((stop) => stop.point)],
);

// #ifdef MP-WEIXIN
const mapBounds = computed(() =>
  firstPosition.value ? [...routeBounds.value, firstPosition.value] : routeBounds.value,
);
const initialPoint = computed(() => mapBounds.value[0] || defaultCenter);
const markers = computed(() => [
  ...mappedStops.value.map((stop, index) => ({
    id: index + 1,
    ...stop.point,
    iconPath: '/static/icons/station-marker.png',
    width: 16,
    height: 16,
    anchor: { x: 0.5, y: 0.5 },
    callout: { content: stop.name, display: 'BYCLICK', padding: 8, borderRadius: 8 },
  })),
  ...(position.value ? [{
    id: 100,
    latitude: position.value.latitude,
    longitude: position.value.longitude,
    iconPath: '/static/icons/vehicle-marker.png',
    width: 42,
    height: 42,
    anchor: { x: 0.5, y: 0.5 },
    zIndex: 10,
    callout: { content: '车辆当前位置', display: 'BYCLICK', padding: 8, borderRadius: 8 },
  }] : []),
]);
const polyline = computed(() => path.value.length > 1 ? [{
  points: path.value,
  color: '#1c61a8',
  width: 5,
  dottedLine: schematic.value,
}] : []);
// #endif

const statusLabel = computed(() => {
  if (position.value) return '定位共享中';
  if (error.value) return '更新失败';
  return locationStatus.value === 'unconfigured' ? '待开通定位' : '暂未共享';
});
const locationNote = computed(() => {
  if (position.value) {
    const { updatedAt } = position.value;
    const seconds = String(new Date(updatedAt).getSeconds()).padStart(2, '0');
    return `位置更新于 ${formatDate(updatedAt)}:${seconds}`;
  }
  if (locationStatus.value === 'unconfigured') return '这台车辆的实时定位待开通。';
  return '运输员开启共享后，地图上会显示车辆位置。';
});

function applyLocation(location) {
  clearTimeout(expiryTimer);
  locationStatus.value = location.status;
  if (route.value && location.vehicleNo !== undefined) route.value.vehicleNo = location.vehicleNo;
  if (!position.value && location.position) firstPosition.value = location.position;
  position.value = location.position;
  if (location.position) {
    expiryTimer = setTimeout(() => {
      position.value = null;
      locationStatus.value = 'offline';
    }, location.position.expiresIn);
  }
}

async function refresh(includeRoute = true) {
  if (!visible || !routeId.value) return;
  clearTimeout(refreshTimer);
  const version = ++requestVersion;
  const resource = `/routes/${encodeURIComponent(routeId.value)}`;
  try {
    const result = await api(`${resource}/${includeRoute ? 'vehicle-map' : 'vehicle-location'}`);
    if (version !== requestVersion) return;
    error.value = '';
    if (includeRoute) {
      const { location, ...details } = result;
      route.value = details;
      applyLocation(location);
    } else {
      applyLocation(result);
    }
  } catch (err) {
    if (version !== requestVersion) return;
    applyLocation({ status: 'offline', position: null });
    error.value = err.message;
    if (err.status === 404) route.value = null;
  } finally {
    if (visible && version === requestVersion) {
      refreshTimer = setTimeout(() => refresh(!route.value), 15_000);
    }
  }
}

function stopRefreshing() {
  visible = false;
  requestVersion++;
  clearTimeout(refreshTimer);
  clearTimeout(expiryTimer);
  position.value = null;
  firstPosition.value = null;
}

function fitRoute() {
  // #ifdef MP-WEIXIN
  const points = position.value ? [...routeBounds.value, position.value] : routeBounds.value;
  uni.createMapContext('vehicle-map').includePoints({ points, padding: [36, 36, 36, 36] });
  // #endif
  // #ifdef H5
  webMap.value?.fitRoute();
  // #endif
}

function focusVehicle() {
  if (!position.value) return;
  // #ifdef MP-WEIXIN
  const { latitude, longitude } = position.value;
  uni.createMapContext('vehicle-map').moveToLocation({ latitude, longitude });
  // #endif
  // #ifdef H5
  webMap.value?.focusVehicle();
  // #endif
}

function back() {
  uni.navigateBack({ fail: () => go('/pages/routes/index') });
}

onLoad((options) => {
  routeId.value = options.routeId || '';
  if (!routeId.value) error.value = '请返回物流线路，重新选择车辆。';
});
onShow(() => {
  visible = true;
  refresh();
});
onHide(stopRefreshing);
onUnload(stopRefreshing);
</script>

<style scoped>
.vehicle-content {
  max-width: 760px;
  margin: 0 auto;
  padding: 16px 16px 32px;
}
.back-button,
.map-button {
  padding: 8px 12px;
  border-radius: 8px;
  background: #eef3f8;
  color: #25476a;
  font-size: 14px;
  line-height: 20px;
  font-weight: 600;
  margin: 0;
}
.back-button {
  margin-bottom: 12px;
}
.vehicle-summary {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.vehicle-title, .stops-title {
  display: block;
  color: #172d47;
  font-size: 20px;
  line-height: 28px;
  font-weight: 600;
}
.vehicle-number, .card-message, .location-note {
  display: block;
  color: #536578;
  font-size: 14px;
  line-height: 20px;
}
.vehicle-number {
  margin-top: 4px;
}
.vehicle-status {
  padding: 4px 8px;
  border-radius: 8px;
  background: #eef3f8;
  color: #40566d;
  font-size: 12px;
  line-height: 16px;
}
.vehicle-status.live {
  background: #e7f5ed;
  color: #176044;
}
.map-frame {
  border: 1px solid #dce5ee;
  border-radius: 16px;
  overflow: hidden;
}
.map-surface {
  display: block;
  width: 100%;
  height: 56vh;
  min-height: 280px;
  max-height: 500px;
}
.map-controls, .map-actions, .legend-item, .location-note, .stop-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.map-controls, .location-note {
  justify-content: space-between;
  margin: 8px 0 12px;
}
.map-actions {
  margin-left: auto;
}
.legend-item {
  color: #536578;
  font-size: 12px;
  line-height: 16px;
}
.legend-line {
  width: 24px;
  border-top: 3px solid #1c61a8;
}
.legend-line.dashed {
  border-top-style: dashed;
}
.stop-row {
  margin-top: 12px;
  font-size: 14px;
  line-height: 20px;
}
.stop-index {
  width: 24px;
  border-radius: 50%;
  background: #eaf2fb;
  color: #175a9b;
  text-align: center;
}
</style>
