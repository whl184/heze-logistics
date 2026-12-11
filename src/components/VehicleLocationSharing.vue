<template>
  <view class="card sharing-panel">
    <text class="sharing-title">共享车辆位置</text>
    <text class="sharing-note">
      {{ routes.length ? '开启后，查看线路的用户可看到车辆位置。运输途中请保持工作台在前台。' : '运营人员绑定车辆后，可在这里共享位置。' }}
    </text>
    <view class="sharing-controls">
      <picker
        v-if="routes.length"
        class="sharing-picker"
        :range="routes"
        range-key="label"
        :value="selectedIndex"
        :disabled="starting || Boolean(sharingId)"
        @change="selectedIndex = Number($event.detail.value)"
      >
        <view>{{ routes[selectedIndex]?.label }} <text v-if="routes.length > 1">⌄</text></view>
      </picker>
      <button v-if="sharingId" class="btn btn-outline" @click="stop">停止共享</button>
      <button v-else-if="routes.length" class="btn btn-primary" :disabled="starting" @click="start">
        {{ starting ? '正在获取定位…' : '开启共享' }}
      </button>
      <button v-else class="btn btn-outline" :disabled="loading" @click="loadRoutes">
        {{ loading ? '正在加载…' : '刷新车辆' }}
      </button>
    </view>
    <text v-if="error || sharingId" class="sharing-note" :class="{ 'sharing-error': error }" role="status">
      {{ error || '正在共享车辆位置' }}
    </text>
  </view>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { api } from '../lib/api.js';
// #ifdef H5
import coordinates from 'coordtransform';
// #endif

const routes = ref([]);
const selectedIndex = ref(0);
const loading = ref(false);
const starting = ref(false);
const sharingId = ref('');
const error = ref('');
let version = 0;
let updateTimer;

async function loadRoutes() {
  if (loading.value || starting.value || sharingId.value) return;
  loading.value = true;
  error.value = '';
  try {
    const previousRouteId = routes.value[selectedIndex.value]?.id;
    const assigned = await api('/courier/vehicle-routes');
    routes.value = assigned.map((route) => ({ ...route, label: `${route.vehicleNo} · ${route.name}` }));
    selectedIndex.value = Math.max(0, routes.value.findIndex((route) => route.id === previousRouteId));
  } catch (err) {
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

function readLocation() {
  return new Promise((resolve, reject) => {
    const unavailable = () => reject(new Error('无法获取手机定位，请检查设备和小程序的定位权限后重试。'));
    // #ifdef MP-WEIXIN
    uni.getLocation({
      type: 'gcj02',
      isHighAccuracy: true,
      highAccuracyExpireTime: 5000,
      success: ({ latitude, longitude }) => resolve({ latitude, longitude }),
      fail: unavailable,
    });
    // #endif
    // #ifdef H5
    if (!navigator.geolocation) return unavailable();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const [longitude, latitude] = coordinates.wgs84togcj02(coords.longitude, coords.latitude);
      resolve({ latitude, longitude });
    }, unavailable, { enableHighAccuracy: true, timeout: 8000 });
    // #endif
  });
}

const endSharing = (id) => api(`/courier/vehicle-location/${id}`, { method: 'DELETE' });

async function start() {
  const routeId = routes.value[selectedIndex.value]?.id;
  if (starting.value || sharingId.value || !routeId) return;
  const run = ++version;
  starting.value = true;
  error.value = '';
  try {
    const position = await readLocation();
    if (run !== version) return;
    const result = await api('/courier/vehicle-location', { method: 'POST', data: { routeId, ...position } });
    if (run !== version) {
      await endSharing(result.sharingId);
      return;
    }
    sharingId.value = result.sharingId;
    scheduleUpdate(run);
  } catch (err) {
    if (run === version) error.value = err.message;
  } finally {
    if (run === version) starting.value = false;
  }
}

function scheduleUpdate(run) {
  updateTimer = setTimeout(() => update(run), 15_000);
}

async function update(run) {
  const id = sharingId.value;
  if (run !== version || !id) return;
  try {
    const position = await readLocation();
    if (run !== version) return;
    await api(`/courier/vehicle-location/${id}`, { method: 'PUT', data: position });
    if (run === version) error.value = '';
  } catch (err) {
    if (run !== version) return;
    error.value = err.message;
    if (err.code === 'VEHICLE_SHARING_ENDED' || err.status === 401) sharingId.value = '';
  } finally {
    if (run === version && sharingId.value) scheduleUpdate(run);
  }
}

async function stop() {
  const run = ++version;
  clearTimeout(updateTimer);
  starting.value = false;
  const id = sharingId.value;
  sharingId.value = '';
  if (!id) return;
  error.value = '';
  try {
    await endSharing(id);
  } catch {
    if (run === version) error.value = '停止共享的请求未送达，最后一次位置将在一分钟内失效。';
  }
}

// #ifdef H5
function stopWhenHidden() {
  if (document.hidden) stop();
}
onMounted(() => document.addEventListener('visibilitychange', stopWhenHidden));
onBeforeUnmount(() => document.removeEventListener('visibilitychange', stopWhenHidden));
// #endif

onMounted(loadRoutes);
onBeforeUnmount(stop);
defineExpose({ loadRoutes, stop });
</script>

<style scoped>
.sharing-panel { margin-bottom: 16px; }
.sharing-title {
  display: block;
  font-size: 18px;
  line-height: 28px;
  font-weight: 600;
}
.sharing-note {
  display: block;
  margin-top: 4px;
  color: #536578;
  font-size: 14px;
  line-height: 20px;
}
.sharing-error { color: #a33c23; }
.sharing-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 12px 0 0;
}
.sharing-controls .btn { width: auto; margin: 0; }
.sharing-picker {
  padding: 8px 12px;
  border-radius: 8px;
  background: #eef3f8;
  color: #25476a;
  font-size: 14px;
  line-height: 20px;
}
</style>
