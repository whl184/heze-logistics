<template>
  <div class="web-vehicle-map">
    <div ref="element" class="map-canvas" aria-label="车辆位置地图"></div>
    <div v-if="tilesUnavailable" class="tile-notice">底图暂不可用，仍可查看线路与定位标记</div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import coordinates from 'coordtransform';

const props = defineProps({
  path: Array,
  stops: Array,
  position: Object,
  center: Object,
  schematic: Boolean,
});
const element = ref(null);
const tilesUnavailable = ref(false);
let map;
let routeLayer;
let vehicle;
const latLng = ({ latitude, longitude }) => {
  const [lng, lat] = coordinates.gcj02towgs84(longitude, latitude);
  return [lat, lng];
};
const vehicleIcon = L.icon({
  iconUrl: '/static/icons/vehicle-marker.png',
  iconSize: [42, 42],
  iconAnchor: [21, 21],
});
const tileUrl = import.meta.env.VITE_VEHICLE_MAP_TILES || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const tileAttribution = import.meta.env.VITE_VEHICLE_MAP_ATTRIBUTION ||
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function fitRoute() {
  if (!map) return;
  const points = [...props.path, ...props.stops.map((stop) => stop.point)];
  if (props.position) points.push(props.position);
  if (points.length) {
    map.fitBounds(points.map(latLng), { padding: [34, 34], maxZoom: 15 });
  } else {
    map.setView(latLng(props.center), 10);
  }
}

function focusVehicle() {
  if (props.position) map?.setView(latLng(props.position), 15);
}

function drawRoute() {
  routeLayer.clearLayers();
  if (props.path.length > 1) {
    L.polyline(props.path.map(latLng), {
      color: '#1c61a8',
      weight: 5,
      opacity: 0.9,
      dashArray: props.schematic ? '8 8' : undefined,
    }).addTo(routeLayer);
  }
  for (const stop of props.stops) {
    const label = document.createElement('span');
    label.textContent = stop.name;
    L.circleMarker(latLng(stop.point), {
      radius: 5,
      color: '#175a9b',
      weight: 2,
      fillColor: '#fff',
      fillOpacity: 1,
    }).bindTooltip(label).addTo(routeLayer);
  }
}

function drawVehicle() {
  if (!props.position) {
    vehicle?.remove();
    vehicle = null;
    return;
  }
  if (vehicle) {
    vehicle.setLatLng(latLng(props.position));
  } else {
    vehicle = L.marker(latLng(props.position), { icon: vehicleIcon, alt: '车辆当前位置' })
      .bindTooltip('车辆当前位置', { offset: [0, -14], direction: 'top' })
      .addTo(map);
  }
}

onMounted(() => {
  map = L.map(element.value, { scrollWheelZoom: false, attributionControl: false });
  L.control.attribution({ prefix: false }).addTo(map);
  const tiles = L.tileLayer(tileUrl, {
    attribution: tileAttribution,
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin',
  });
  tiles.on('tileerror', () => { tilesUnavailable.value = true; });
  tiles.on('tileload', () => { tilesUnavailable.value = false; });
  tiles.addTo(map);
  routeLayer = L.layerGroup().addTo(map);
  drawRoute();
  drawVehicle();
  fitRoute();
});
watch(() => [props.path, props.stops, props.schematic], () => {
  if (!map) return;
  drawRoute();
  fitRoute();
});
watch(() => props.position, (position, previous) => {
  if (!map) return;
  drawVehicle();
  if (position && !previous) fitRoute();
});
onBeforeUnmount(() => map?.remove());
defineExpose({ fitRoute, focusVehicle });
</script>

<style scoped>
.web-vehicle-map {
  position: relative;
  isolation: isolate;
}
.map-canvas {
  height: 100%;
  background: #e7edf0;
}
.tile-notice {
  position: absolute;
  z-index: 500;
  top: 12px;
  right: 12px;
  max-width: 70%;
  padding: 4px 8px;
  border-radius: 4px;
  background: #fff;
  color: #536578;
  font-size: 12px;
  line-height: 16px;
  pointer-events: none;
}
</style>
