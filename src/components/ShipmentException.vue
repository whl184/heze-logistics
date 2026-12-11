<template>
  <view v-if="active || mayReport" class="case-panel">
    <text v-if="active" class="section-title">
      {{ order.status === 'returning' ? '退回原寄件站' : '包裹异常处理中' }}
    </text>
    <text v-if="active">{{ types[active.type] }} · {{ active.note }}</text>
    <button v-if="!expanded && choices.length" class="btn btn-outline" @click="expanded = true">
      {{ active ? '处理当前异常' : '拒收、退回或其他异常' }}
    </button>
    <template v-if="expanded && choices.length">
      <picker :range="choices" range-key="label" @change="choose">
        <view class="input">{{ selected?.label }} ⌄</view>
      </picker>
      <picker
        v-if="selected?.key === 'redirect' && active"
        :range="destinations"
        range-key="name"
        @change="destination = destinations[Number($event.detail.value)]?.stationId"
      >
        <view class="input">
          {{ destinations.find((s) => s.stationId === destination)?.name || '选择新的提货站' }} ⌄
        </view>
      </picker>
      <textarea
        v-model="note"
        maxlength="200"
        class="input case-note"
        placeholder="填写原因、处理结果或交接说明"
      />
      <text v-if="error" class="error-banner">{{ error }}</text>
      <button class="btn btn-primary" :disabled="busy" @click="submit">
        {{ busy ? '正在提交…' : '确认提交' }}
      </button>
      <button class="btn btn-quiet" :disabled="busy" @click="reset">收起</button>
    </template>
  </view>
</template>
<script setup>
import { ref, computed, watch } from 'vue';
import { api, session, toast, confirmAction } from '../lib/api.js';
const props = defineProps({ order: { type: Object, required: true } });
const emit = defineEmits(['changed']);
const types = {
  refused: '拒收',
  damage: '包裹破损',
  missing: '疑似遗失',
  overdue: '超期未取',
  redirect: '申请变更提货站',
  return: '申请退回',
  other: '其他异常',
};
const actions = {
  resume: '恢复原进度',
  redirect: '更换提货站',
  return: '安排退回原寄件站',
  returned: '确认已交回寄件站',
  lost: '确认遗失结案',
};
const expanded = ref(false),
  busy = ref(false),
  index = ref(0),
  note = ref(''),
  destination = ref(''),
  error = ref('');
const active = computed(() => props.order.activeException);
const mayReport = computed(() =>
  ['picked_up', 'in_transit', 'delivering'].includes(props.order.status),
);
const destinations = computed(() => {
  const stops = props.order.routeSnapshot?.stops || [];
  const threshold = stops.findIndex(
    (s) =>
      s.stationId ===
      (active.value?.previousStatus === 'delivering'
        ? props.order.destinationStationId
        : props.order.stationId),
  );
  return stops.filter(
    (s, i) => i > threshold && s.stationId && s.stationId !== props.order.destinationStationId,
  );
});
const choices = computed(() => {
  let keys;
  if (!active.value)
    keys = Object.keys(types).filter(
      (k) => props.order.status === 'delivering' || !['refused', 'overdue'].includes(k),
    );
  else if (props.order.status === 'returning')
    keys =
      ['admin', 'courier'].includes(session.user?.role) ||
      (session.user?.role === 'station' && session.user.stationId === props.order.stationId)
        ? ['returned']
        : [];
  else
    keys =
      session.user?.role === 'admin'
        ? ['resume', ...(destinations.value.length ? ['redirect'] : []), 'return', 'lost']
        : [];
  return keys.map((key) => ({ key, label: (active.value ? actions : types)[key] }));
});
const selected = computed(() => choices.value[index.value]);
function choose(event) {
  index.value = Number(event.detail.value);
  destination.value = '';
}
function reset() {
  expanded.value = false;
  index.value = 0;
  note.value = '';
  destination.value = '';
  error.value = '';
}
watch(() => [props.order.id, props.order.status], reset);
async function submit() {
  if (busy.value || !selected.value) return;
  if (note.value.trim().length < 2) return toast('请填写至少两个字的说明');
  const key = selected.value.key;
  if (active.value && key === 'redirect' && !destination.value) return toast('请选择新的提货站');
  busy.value = true;
  error.value = '';
  try {
    if (
      !(await confirmAction(
        selected.value.label,
        active.value
          ? '将按此结果更新运单并通知收件人。'
          : '登记后将暂停当前配送，等待运营人员处理。',
      ))
    )
      return;
    const path = '/orders/' + encodeURIComponent(props.order.id) + '/exceptions';
    const data = active.value
      ? { action: key, stationId: destination.value || undefined, note: note.value }
      : { type: key, note: note.value };
    await api(active.value ? path + '/' + encodeURIComponent(active.value.id) + '/resolve' : path, {
      method: 'POST',
      data,
    });
    reset();
    emit('changed');
    toast('运单已更新');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.case-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  background: #fff;
  border: 1px solid #e3e8ee;
  border-radius: 14px;
  padding: 16px;
  margin: 14px 0;
}
.case-note {
  height: 76px;
  width: 100%;
  box-sizing: border-box;
}
.case-panel button {
  width: 100%;
  margin: 0;
}
</style>
