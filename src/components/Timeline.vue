<template>
  <view class="timeline">
    <view
      v-for="(event, index) in events"
      :key="event.id || index"
      :class="['timeline-event', index === 0 ? 'latest' : '']"
    >
      <view class="timeline-marker"><view /></view>
      <view class="timeline-body">
        <view class="between">
          <text class="event-title">{{ event.title || statusLabels[event.status] }}</text>
          <text class="event-time">{{ formatDate(event.createdAt) }}</text>
        </view>
        <text class="event-description">{{ event.description }}</text>
        <text v-if="event.location" class="event-location">
          <Icon name="location" :size="16" tone="muted" />
          <text>{{ event.location }}</text>
        </text>
      </view>
    </view>
    <view v-if="!events?.length" class="empty">登记后将显示运输动态</view>
  </view>
</template>
<script setup>
import Icon from './Icon.vue';
import { formatDate, statusLabels } from '../lib/api.js';
defineProps({ events: { type: Array, default: () => [] } });
</script>
<style scoped>
.timeline {
  margin-top: 25px;
}
.timeline-event {
  display: flex;
  gap: 18px;
  position: relative;
}
.timeline-event:not(:last-child)::before {
  content: '';
  position: absolute;
  top: 14px;
  bottom: 0;
  left: 5px;
  border-left: 1px solid #e8edf2;
}
.timeline-marker {
  width: 12px;
  height: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #edf0f5;
  border-radius: 50%;
  flex-shrink: 0;
  margin-top: 3px;
}
.timeline-marker > view {
  width: 6px;
  height: 6px;
  background: #c7cfda;
  border-radius: 50%;
}
.latest .timeline-marker {
  background: #ffe2cd;
}
.latest .timeline-marker > view {
  background: #f46a23;
}
.timeline-body {
  flex: 1;
  padding-bottom: 30px;
  min-width: 0;
  overflow-wrap: anywhere;
}
.event-title {
  font-size: 13px;
  font-weight: 600;
  color: #7e8da0;
}
.latest .event-title {
  color: #eb6f2e;
}
.event-time {
  font-size: 10px;
  color: #a3adbb;
}
.event-description {
  display: block;
  font-size: 12px;
  color: #8d9aac;
  margin-top: 9px;
  line-height: 1.8;
}
.latest .event-description {
  color: #596f87;
}
.event-location {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: #a1acb9;
  margin-top: 8px;
}
.timeline-body .between {
  flex-wrap: wrap;
  gap: 7px;
}
@media (max-width: 700px) {
  .timeline-event {
    gap: 13px;
  }
  .event-description {
    font-size: 11px;
  }
  .event-time {
    font-size: 9px;
  }
}
</style>
