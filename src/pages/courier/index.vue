<template>
  <view class="courier-page">
    <AppHeader title="运输员工作台" subtitle="让每一件包裹，安心抵达" />
    <view class="courier-container">
      <OpsAccess v-if="session.user?.role !== 'courier'" role="courier" @ready="loadTasks" />
      <template v-else>
        <view class="courier-welcome">
          <view>
            <text class="welcome-eyebrow">COURIER WORKSPACE</text>
            <text class="welcome-title">出发，让安心准时抵达。</text>
            <text class="welcome-copy">
              {{ session.user.name }}，你好！这里是分配给你的收货运输任务。
            </text>
          </view>
          <view class="courier-controls">
            <button class="outline-btn" :disabled="loading" @click="loadTasks">
              {{ loading ? '同步中…' : '刷新任务' }}
            </button>
            <button class="outline-btn" @click="signOut">退出登录</button>
          </view>
        </view>
        <VehicleLocationSharing ref="vehicleSharing" />
        <view class="summary-strip">
          <view class="summary-item" @click="activeTab = 'pickup'">
            <text class="summary-number orange">{{ counts.pickup }}</text>
            <text class="summary-label">待到站交件</text>
          </view>
          <view class="summary-item" @click="activeTab = 'transit'">
            <text class="summary-number">{{ counts.transit }}</text>
            <text class="summary-label">运输中</text>
          </view>
          <view class="summary-item" @click="activeTab = 'delivery'">
            <text class="summary-number blue">{{ counts.delivery }}</text>
            <text class="summary-label">到站待取</text>
          </view>
          <view class="summary-item" @click="activeTab = 'completed'">
            <text class="summary-number green">{{ counts.completed }}</text>
            <text class="summary-label">已完成</text>
          </view>
        </view>
        <view v-if="error" class="courier-error">
          <text>{{ error }}</text>
          <button class="link-btn" @click="loadTasks">重新加载</button>
        </view>
        <view class="task-layout">
          <view class="task-list-panel">
            <view class="task-tabs">
              <button
                v-for="item in tabs"
                :key="item.id"
                class="task-tab"
                :class="{ active: activeTab === item.id }"
                @click="activeTab = item.id"
              >
                {{ item.label }}
                <text>{{ counts[item.id] }}</text>
              </button>
            </view>
            <view class="search-bar">
              <input v-model="query" maxlength="80" class="task-search" placeholder="搜索运单号、姓名或城市" @confirm="loadTasks" />
              <text class="search-symbol">⌕</text>
            </view>
            <view v-if="!filteredTasks.length" class="task-empty">
              <view class="empty-icon"><Icon name="box" :size="34" /></view>
              <text class="empty-title">
                {{ loading ? '正在同步任务…' : query ? '没有匹配的任务' : '当前没有待处理任务' }}
              </text>
              <text class="empty-copy">
                {{
                  query
                    ? '试试其他运单号、姓名或城市。'
                    : '调度人员分配运输任务后，会自动显示在这里。'
                }}
              </text>
            </view>
            <view
              v-for="task in filteredTasks"
              :key="task.id"
              class="task-card"
              :class="{ selected: selected?.id === task.id }"
              @click="selectTask(task)"
            >
              <view class="task-head">
                <text class="task-waybill">{{ task.waybillNo }}</text>
                <text class="task-status" :class="task.status">{{ label(task.status) }}</text>
              </view>
              <view class="task-contact">
                <view
                  class="address-marker"
                  :class="{
                    delivery: task.status === 'delivering' || task.status === 'delivered',
                  }"
                >
                  {{
                    task.status === 'delivering' || task.status === 'delivered'
                      ? '收'
                      : task.stationSnapshot
                        ? '站'
                        : '寄'
                  }}
                </view>
                <view class="contact-content">
                  <text class="contact-heading">
                    {{ contact(task)?.name }}
                    <text>{{ contact(task)?.phone }}</text>
                  </text>
                  <text class="task-address">{{ fullAddress(contact(task)) }}</text>
                </view>
              </view>
              <view class="task-bottom">
                <text>{{ task.goods }} · {{ task.weight }}kg</text>
                <text v-if="task.status === 'pending_pickup'">
                  预约：{{ task.pickupTime || '营业时间内交件' }}
                </text>
                <text v-else>
                  ¥{{ formatMoney(task.amountCents) }} ·
                  {{ task.paymentMethod === 'cod' ? '到付' : '在线支付' }}
                </text>
              </view>
              <view class="task-cta">
                <text>
                  {{
                    task.status === 'delivered'
                      ? '查看签收详情'
                      : `处理任务 · ${nextStatus(task.status)?.label || label(task.status)}`
                  }}
                </text>
                <text>→</text>
              </view>
            </view>
            <view v-if="total > pageSize" class="courier-controls">
              <button class="outline-btn" :disabled="loading || page <= 1" @click="setPage(page - 1)">上一页</button>
              <text>{{ page }} / {{ Math.ceil(total / pageSize) }}</text>
              <button class="outline-btn" :disabled="loading || page * pageSize >= total" @click="setPage(page + 1)">下一页</button>
            </view>
          </view>
          <view class="task-detail-panel" :class="{ 'is-empty': !selected }">
            <template v-if="selected">
              <view class="detail-heading">
                <view>
                  <text class="detail-eyebrow">TASK DETAILS</text>
                  <text class="detail-title">任务详情</text>
                </view>
                <button class="link-btn" @click="selected = null">收起 ×</button>
              </view>
              <view class="detail-waybill-row">
                <text class="detail-waybill">{{ selected.waybillNo }}</text>
                <text class="task-status" :class="selected.status">
                  {{ label(selected.status) }}
                </text>
              </view>
              <view v-if="selected.routeSnapshot || selected.stationSnapshot" class="village-task">
                <view v-if="selected.routeSnapshot">
                  <text class="village-kicker">所属运输线路</text>
                  <text class="village-route-name">{{ selected.routeSnapshot.name }}</text>
                  <text class="village-line">
                    {{ selected.routeSnapshot.origin }} → {{ selected.routeSnapshot.destination }} ·
                    {{ selected.routeSnapshot.departureTime }} 始发
                  </text>
                  <text class="village-line">
                    {{ selected.routeSnapshot.schedule }} · {{ selected.routeSnapshot.vehicleNo }}
                  </text>
                </view>
                <view v-if="selected.stationSnapshot" class="village-station">
                  <text class="village-kicker">寄件人到站交件</text>
                  <text class="village-route-name">{{ selected.stationSnapshot.name }}</text>
                  <text class="village-line">
                    {{
                      [
                        selected.stationSnapshot.province,
                        selected.stationSnapshot.city,
                        selected.stationSnapshot.district,
                        selected.stationSnapshot.address,
                      ]
                        .filter(Boolean)
                        .join(' ')
                    }}
                  </text>
                  <text class="village-line">
                    {{ selected.stationSnapshot.contactName || '联系人待补充' }} ·
                    {{ selected.stationSnapshot.phone || '电话待补充' }}
                  </text>
                  <button
                    v-if="selected.stationSnapshot.phone"
                    class="phone-link"
                    @click="call(selected.stationSnapshot.phone)"
                  >
                    联系交件站
                  </button>
                </view>
              </view>
              <view
                v-if="selected.destinationStationSnapshot"
                class="village-task destination-task"
              >
                <text class="village-kicker">目的地提货站</text>
                <text class="village-route-name">
                  {{ selected.destinationStationSnapshot.name }}
                </text>
                <text class="village-line">
                  {{
                    [
                      selected.destinationStationSnapshot.province,
                      selected.destinationStationSnapshot.city,
                      selected.destinationStationSnapshot.district,
                      selected.destinationStationSnapshot.address,
                    ]
                      .filter(Boolean)
                      .join(' ')
                  }}
                </text>
                <text class="village-line">
                  {{ selected.destinationStationSnapshot.contactName || '联系人待补充' }}
                  ·
                  {{ selected.destinationStationSnapshot.phone || '电话待补充' }}
                </text>
                <button
                  v-if="selected.destinationStationSnapshot.phone"
                  class="phone-link"
                  @click="call(selected.destinationStationSnapshot.phone)"
                >
                  联系提货站
                </button>
              </view>
              <view class="shipment-route">
                <view class="route-address">
                  <view class="address-marker">寄</view>
                  <view class="address-content">
                    <text class="route-name">
                      {{ selected.sender?.name }}
                      <text>{{ selected.sender?.phone }}</text>
                    </text>
                    <text class="route-detail">{{ fullAddress(selected.sender) }}</text>
                    <button class="phone-link" @click="call(selected.sender?.phone)">
                      联系寄件人
                    </button>
                  </view>
                </view>
                <view class="route-address">
                  <view class="address-marker delivery">收</view>
                  <view class="address-content">
                    <text class="route-name">
                      {{ selected.recipient?.name }}
                      <text>{{ selected.recipient?.phone }}</text>
                    </text>
                    <text class="route-detail">{{ fullAddress(selected.recipient) }}</text>
                    <button class="phone-link" @click="call(selected.recipient?.phone)">
                      联系收件人
                    </button>
                  </view>
                </view>
              </view>
              <view class="detail-meta">
                <view>
                  <text>物品信息</text>
                  <text>{{ selected.goods }} · {{ selected.actualWeight == null ? '登记 ' + selected.weight : '实称 ' + selected.actualWeight }}kg</text>
                </view>
                <view>
                  <text>寄件服务</text>
                  <text>{{ selected.service === 'express' ? '加急物流' : '常规物流' }}</text>
                </view>
                <view>
                  <text>交件时间</text>
                  <text>{{ selected.pickupTime || '营业时间内交件' }}</text>
                </view>
                <view>
                  <text>运费</text>
                  <text class="fee-text">
                    ¥{{ formatMoney(selected.amountCents) }}
                    <text>
                      {{ selected.paymentMethod === 'cod' ? (selected.paymentStatus === 'paid' ? '（到付已收款）' : '（到付）') : '（在线支付）' }}
                    </text>
                  </text>
                </view>
                <view v-if="selected.remark">
                  <text>用户备注</text>
                  <text>{{ selected.remark }}</text>
                </view>
              </view>
              <view v-if="nextStatus(selected.status)" class="action-box">
                <text class="action-title">下一步 · {{ nextStatus(selected.status).label }}</text>
                <text class="action-copy">{{ nextStatus(selected.status).hint }}</text>
                <text class="field-label">所在网点 / 城市</text>
                <input
                  v-model="eventLocation"
                  class="detail-input"
                  placeholder="填写当前所在网点或城市"
                  maxlength="80"
                  :disabled="Boolean(handoverLocation(selected))"
                />
                <text class="field-label">物流备注（选填）</text>
                <textarea
                  v-model="eventDescription"
                  class="detail-textarea"
                  :placeholder="nextStatus(selected.status).placeholder"
                  maxlength="280"
                  :auto-height="true"
                />
                <FulfillmentFields v-model="fulfillment" :order="selected" />
                <button
                  class="action-button"
                  :disabled="saving"
                  @click="advanceTask"
                >
                  {{ saving ? '正在提交…' : `确认${nextStatus(selected.status).label}` }}
                </button>
                <text class="action-note">提交后将同步更新用户的运单轨迹。</text>
              </view>
              <view v-if="selected.deliveryReceipt" class="completed-note">
                <text>{{ selected.deliveryReceipt.receiverName }}在{{ selected.deliveryReceipt.stationName }}签收</text>
                <text>{{ formatDate(selected.deliveryReceipt.signedAt) }} · {{ selected.deliveryReceipt.operatorName }}</text>
              </view>
              <view v-else-if="!nextStatus(selected.status)" class="completed-note">
                <Icon name="check" :size="20" />
                <text>
                  {{
                    selected.status === 'delivered'
                      ? '包裹已完成签收，辛苦了！'
                      : '此任务无需继续操作。'
                  }}
                </text>
              </view>
              <ShipmentException :order="selected" @changed="refreshException" />
              <view class="track-section">
                <text class="track-heading">物流记录</text>
                <view
                  v-for="(event, index) in selected.events || []"
                  :key="event.id || index"
                  class="track-row"
                >
                  <view class="track-dot" :class="{ latest: index === 0 }"></view>
                  <view>
                    <text class="track-title">{{ event.title || label(event.status) }}</text>
                    <text class="track-copy">
                      {{ event.description }}{{ event.location ? ` · ${event.location}` : '' }}
                    </text>
                    <text class="track-date">{{ formatDate(event.createdAt) }}</text>
                  </view>
                </view>
              </view>
            </template>
            <view v-else class="detail-placeholder">
              <view class="placeholder-illustration"><Icon name="truck" :size="50" /></view>
              <text class="placeholder-title">今天的每一次出发，都值得认真对待</text>
              <text class="placeholder-copy">
                选择一个任务，查看收货运输地址与详细信息，按实际进度更新物流轨迹。
              </text>
              <view class="placeholder-tip">
                <text class="tip-label">工作提醒</text>
                <text>
                  收货前请核实寄件物品和地址；签收前请与收件人确认包裹完好。到付订单请先完成收款。
                </text>
              </view>
            </view>
          </view>
        </view>
        <view class="courier-footer">
          <text>菏泽乡运通 · 用心服务每一程</text>
          <button class="link-btn" @click="go('/pages/index/index')">返回用户首页 →</button>
        </view>
      </template>
    </view>
  </view>
</template>

<script setup>
import ShipmentException from '../../components/ShipmentException.vue';
import { ref, nextTick, watch } from 'vue';
import { onHide, onShow, onUnload } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import Icon from '../../components/Icon.vue';
import OpsAccess from '../../components/OpsAccess.vue';
import FulfillmentFields from '../../components/FulfillmentFields.vue';
import VehicleLocationSharing from '../../components/VehicleLocationSharing.vue';
import {
  api,
  session,
  logout,
  formatMoney,
  statusLabels,
  formatDate,
  go,
  toast,
  confirmAction,
} from '../../lib/api.js';

const tasks = ref([]);
const selected = ref(null);
const activeTab = ref('pickup');
const query = ref('');
const loading = ref(false);
const vehicleSharing = ref(null);
const saving = ref(false);
const error = ref('');
const eventLocation = ref('');
const eventDescription = ref('');
const fulfillment = ref({});
const counts = ref({ pickup: 0, transit: 0, delivery: 0, exceptions: 0, completed: 0 });
const page = ref(1);
const total = ref(0);
const pageSize = ref(30);
let taskRequest = 0;
let searchTimer;
const tabs = [
  { id: 'pickup', label: '待交件' },
  { id: 'transit', label: '运输中' },
  { id: 'delivery', label: '到站待取' },
  { id: 'exceptions', label: '异常与退回' },
  { id: 'completed', label: '已完成' },
];
const groups = {
  pickup: ['pending_pickup'],
  transit: ['picked_up', 'in_transit'],
  delivery: ['delivering'],
  exceptions: ['exception', 'returning'],
  completed: ['delivered', 'cancelled', 'returned', 'lost'],
};
const transitions = {
  pending_pickup: {
    status: 'picked_up',
    label: '站点收货',
    hint: '寄件人将包裹送到交件站后，核实物品和实际重量，确认站点已收货。',
    placeholder: '例如：站点已收件并装车，物品核验无误。',
  },
  picked_up: {
    status: 'in_transit',
    label: '发出运输',
    hint: '包裹交接至分拣网点后，填写真实发运信息。',
    placeholder: '例如：包裹已离开发件网点，正在前往目的城市。',
  },
  in_transit: {
    status: 'delivering',
    label: '到达收件站',
    hint: '确认包裹已到达收件站点，并联系收件人安排到站提货。',
    placeholder: '例如：货物已到目的站，等待收件人领取。',
  },
  delivering: {
    status: 'delivered',
    label: '完成签收',
    hint: '确认收件人已收到包裹；到付订单请先完成收款。',
    placeholder: '例如：收件人本人签收，包裹完好。',
  },
};
const filteredTasks = tasks;
const label = (status) => statusLabels[status] || status;
const nextStatus = (status) => transitions[status];
const contact = (task) =>
  ['delivering', 'delivered'].includes(task.status)
    ? task.recipient
    : task.stationSnapshot
      ? {
          ...task.stationSnapshot,
          name: task.stationSnapshot.name,
          detail: task.stationSnapshot.address,
        }
      : task.sender;
const fullAddress = (a) =>
  a ? [a.province, a.city, a.district, a.detail].filter(Boolean).join(' ') : '';
const handoverLocation = (order) => {
  if (order.status === 'pending_pickup') return order.stationSnapshot?.name;
  if (['in_transit', 'delivering'].includes(order.status)) return order.destinationStationSnapshot?.name;
  return '';
};

function resetEventForm() {
  const order = selected.value;
  if (!order) return;
  eventLocation.value = handoverLocation(order) || order.stationSnapshot?.name || order.sender?.city || '';
  eventDescription.value = '';
  fulfillment.value = {};
}

function setPage(next) {
  page.value = next;
  loadTasks();
}

async function refreshException() {
  const id = selected.value?.id;
  if (!id) return;
  try {
    const updated = await api(`/orders/${id}`);
    if (selected.value?.id !== id) return;
    selected.value = updated;
    resetEventForm();
    if (!moveToSelectedGroup()) await loadTasks();
  } catch (err) {
    toast(err.message || '运单同步失败，请重新打开运单。');
  }
}

function moveToSelectedGroup() {
  const group = Object.entries(groups).find(([, statuses]) => statuses.includes(selected.value?.status));
  if (!group || activeTab.value === group[0]) return false;
  activeTab.value = group[0];
  return true;
}

async function loadTasks() {
  if (session.user?.role !== 'courier') return;
  const request = ++taskRequest;
  clearTimeout(searchTimer);
  loading.value = true;
  error.value = '';
  try {
    const result = await api(`/courier/tasks?group=${activeTab.value}&page=${page.value}&q=${encodeURIComponent(query.value.trim())}`);
    if (request !== taskRequest) return;
    tasks.value = result.items;
    counts.value = result.counts;
    total.value = result.total;
    pageSize.value = result.pageSize;
  } catch (err) {
    if (request === taskRequest) error.value = err.message || '任务加载失败，请检查服务连接。';
  } finally {
    if (request === taskRequest) loading.value = false;
  }
}
async function selectTask(task) {
  if (saving.value) return;
  try {
    selected.value = await api(`/orders/${task.id}`);
    resetEventForm();
    await nextTick();
    uni.pageScrollTo({ scrollTop: 0, duration: 180 });
  } catch (err) {
    toast(err.message || '任务详情加载失败。');
  }
}
async function advanceTask() {
  if (saving.value || !selected.value) return;
  const transition = nextStatus(selected.value.status);
  if (!transition) return;
  if (!eventLocation.value.trim()) {
    toast('请填写当前所在网点');
    return;
  }
  if (
    selected.value.status === 'delivering' &&
    selected.value.paymentMethod === 'cod' &&
    !fulfillment.value.codCollected
  ) {
    toast('请先确认签收和到付收款');
    return;
  }
  saving.value = true;
  const id = selected.value.id;
  try {
    if (!(await confirmAction(transition.label, `确认 ${selected.value.waybillNo} 已${transition.label}？请按包裹实际进度操作。`))) return;
    await api(`/orders/${id}/events`, {
      method: 'POST',
      data: {
        status: transition.status,
        location: eventLocation.value.trim(),
        description: ['运输员已确认' + transition.label, eventDescription.value.trim()].filter(Boolean).join('。'),
        ...fulfillment.value,
      },
    });
    selected.value = await api(`/orders/${id}`);
    resetEventForm();
    if (!moveToSelectedGroup()) await loadTasks();
    toast('物流进度已更新');
  } catch (err) {
    toast(err.message || '状态更新失败，请重试。');
  } finally {
    saving.value = false;
  }
}
function call(phone) {
  if (!phone) {
    toast('暂无联系电话');
    return;
  }
  uni.makePhoneCall({
    phoneNumber: phone,
    fail: () => toast('拨号未完成，可复制联系电话后拨打'),
  });
}
async function signOut() {
  if (await confirmAction('退出工作台', '确认退出当前运输员账号？')) {
    try {
      await vehicleSharing.value?.stop();
      await logout();
      clearTimeout(searchTimer);
      taskRequest++;
      selected.value = null;
      tasks.value = [];
    } catch (err) {
      toast(err.message || '退出失败，请重试');
    }
  }
}
watch(
  () => session.user?.role,
  (role) => {
    if (role === 'courier') loadTasks();
  },
);
watch(activeTab, () => {
  page.value = 1;
  tasks.value = [];
  loadTasks();
});
watch(query, () => {
  taskRequest++;
  page.value = 1;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadTasks, 280);
});
onShow(() => {
  loadTasks();
  vehicleSharing.value?.loadRoutes();
});
onHide(() => vehicleSharing.value?.stop());
onUnload(() => vehicleSharing.value?.stop());
</script>

<style scoped>
.courier-page {
  min-height: 100vh;
  background: #f6f7f9;
  color: #172d47;
}
.courier-container {
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: 32px;
  box-sizing: border-box;
}
.courier-welcome {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 20px;
  margin-bottom: 26px;
}
.welcome-eyebrow {
  display: block;
  font-size: 11px;
  letter-spacing: 2px;
  color: #f46a23;
  font-weight: 700;
}
.welcome-title {
  display: block;
  font-size: 28px;
  font-weight: 750;
  letter-spacing: -0.6px;
  margin-top: 9px;
}
.welcome-copy {
  display: block;
  font-size: 13px;
  color: #909ba8;
  margin-top: 11px;
  line-height: 1.7;
}
.courier-controls {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}
.demo-label {
  font-size: 11px;
  padding: 6px 9px;
  background: #fff0e5;
  color: #dc7a3e;
  border: 1px solid #ffdfca;
  border-radius: 7px;
}
.outline-btn,
.link-btn,
.phone-link,
.action-button,
.task-tab {
  margin: 0;
  border: 0;
  font-size: 12px;
  line-height: 1.6;
  box-sizing: border-box;
}
.outline-btn::after,
.link-btn::after,
.phone-link::after,
.action-button::after,
.task-tab::after {
  border: 0;
}
.outline-btn {
  padding: 8px 13px;
  border: 1px solid #e3e8ef;
  background: #fff;
  color: #7d8c9c;
  border-radius: 8px;
}
.link-btn {
  padding: 4px 0;
  color: #f46a23;
  background: none;
}
.summary-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  background: #fff;
  border: 1px solid #e9edf2;
  border-radius: 17px;
  padding: 24px 0;
  margin-bottom: 25px;
}
.summary-item {
  text-align: center;
  cursor: pointer;
  border-right: 1px solid #edf0f4;
}
.summary-item:last-child {
  border: 0;
}
.summary-number {
  display: block;
  font-size: 30px;
  font-weight: 750;
}
.summary-number.orange {
  color: #f46a23;
}
.summary-number.blue {
  color: #5c8fca;
}
.summary-number.green {
  color: #58a58a;
}
.summary-label {
  display: block;
  font-size: 12px;
  color: #8b98a7;
  margin-top: 8px;
}
.task-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 440px;
  gap: 24px;
  align-items: start;
}
.task-list-panel,
.task-detail-panel {
  background: #fff;
  border: 1px solid #e9edf2;
  border-radius: 18px;
  padding: 24px;
  box-sizing: border-box;
}
.task-tabs {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid #e9edf2;
}
.task-tab {
  padding: 0 0 15px;
  background: none;
  color: #96a1af;
  position: relative;
  font-weight: 650;
  border-radius: 0;
}
.task-tab text {
  display: inline-block;
  font-size: 10px;
  margin-left: 5px;
  color: #b2bbc7;
}
.task-tab.active {
  color: #f46a23;
}
.task-tab.active text {
  color: #e6a67f;
}
.task-tab.active:before {
  content: '';
  height: 3px;
  position: absolute;
  bottom: -1px;
  left: 0;
  right: 0;
  border-radius: 3px;
  background: #f46a23;
}
.search-bar {
  position: relative;
  margin-top: 20px;
  margin-bottom: 6px;
}
.task-search {
  height: 42px;
  min-height: 42px;
  border: 1px solid #e9edf2;
  background: #fafbfd;
  border-radius: 9px;
  padding: 0 36px 0 13px;
  box-sizing: border-box;
  font-size: 12px;
  color: #51667e;
}
.search-symbol {
  position: absolute;
  right: 13px;
  top: 4px;
  font-size: 24px;
  color: #9da9b7;
}
.task-card {
  border: 1px solid #e9edf2;
  border-radius: 12px;
  padding: 18px;
  margin-top: 16px;
  cursor: pointer;
  transition: border-color 0.15s;
}
.task-card.selected {
  border-color: #f4b38d;
  background: #fffcf9;
  box-shadow: 0 2px 10px rgba(244, 106, 35, 0.04);
}
.task-head,
.task-contact,
.task-bottom,
.task-cta,
.detail-heading,
.detail-waybill-row {
  display: flex;
  align-items: center;
}
.task-head,
.task-bottom,
.task-cta,
.detail-heading,
.detail-waybill-row {
  justify-content: space-between;
}
.task-waybill {
  font-size: 12px;
  font-weight: 700;
  word-break: break-all;
  margin-right: 8px;
}
.task-status {
  font-size: 10px;
  line-height: 1.5;
  border-radius: 5px;
  padding: 4px 8px;
  background: #f1f4f8;
  color: #8997a7;
  flex-shrink: 0;
}
.task-status.pending_pickup {
  background: #fff0e3;
  color: #df7a3d;
}
.task-status.picked_up,
.task-status.in_transit,
.task-status.delivering {
  background: #eaf3ff;
  color: #6492c4;
}
.task-status.delivered {
  background: #e8f6ee;
  color: #57a184;
}
.task-contact {
  align-items: flex-start;
  gap: 12px;
  margin: 20px 0 16px;
}
.address-marker {
  width: 26px;
  height: 26px;
  line-height: 26px;
  border-radius: 8px;
  background: #fff0e6;
  color: #eb8b55;
  text-align: center;
  font-size: 11px;
  font-weight: 650;
  flex-shrink: 0;
}
.address-marker.delivery {
  background: #ecf2fa;
  color: #7893b3;
}
.contact-content {
  flex: 1;
  min-width: 0;
}
.contact-heading {
  display: block;
  font-size: 13px;
  font-weight: 650;
  margin-top: 2px;
}
.contact-heading text {
  font-size: 12px;
  color: #8b99aa;
  font-weight: 400;
  margin-left: 10px;
}
.task-address {
  display: block;
  font-size: 12px;
  line-height: 1.8;
  color: #8a98a9;
  margin-top: 7px;
}
.task-bottom {
  font-size: 10px;
  line-height: 1.7;
  color: #9aa6b4;
  gap: 12px;
  flex-wrap: wrap;
}
.task-cta {
  border-top: 1px dashed #ebedf1;
  padding-top: 13px;
  margin-top: 14px;
  font-size: 11px;
  color: #f08a53;
}
.task-cta > text:last-child {
  font-size: 18px;
  line-height: 1;
}
.task-empty {
  text-align: center;
  padding: 52px 10px 44px;
}
.empty-icon {
  width: 70px;
  height: 70px;
  border-radius: 22px;
  background: #fff6ef;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 20px;
}
.empty-title {
  display: block;
  font-size: 15px;
  color: #74869b;
  font-weight: 600;
}
.empty-copy {
  display: block;
  font-size: 12px;
  color: #a1acb8;
  line-height: 1.8;
  margin-top: 12px;
}
.detail-heading {
  margin-bottom: 24px;
}
.detail-eyebrow {
  font-size: 9px;
  letter-spacing: 1.5px;
  color: #b6a18e;
  display: block;
}
.detail-title {
  font-size: 17px;
  font-weight: 700;
  display: block;
  margin-top: 6px;
}
.detail-waybill {
  font-size: 12px;
  font-weight: 700;
  word-break: break-all;
  margin-right: 10px;
}
.shipment-route {
  background: #fafbfd;
  border: 1px solid #eef1f5;
  border-radius: 12px;
  margin-top: 20px;
  padding: 18px;
}
.route-address {
  display: flex;
  gap: 12px;
  position: relative;
  align-items: flex-start;
}
.route-address:first-child {
  padding-bottom: 24px;
}
.route-address:first-child:before {
  position: absolute;
  content: '';
  left: 12px;
  top: 32px;
  bottom: 7px;
  width: 1px;
  background: #e4eaf1;
}
.address-content {
  flex: 1;
  min-width: 0;
}
.route-name {
  display: block;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.9;
}
.route-name text {
  font-weight: 400;
  color: #8293a8;
  margin-left: 8px;
  font-size: 11px;
}
.route-detail {
  display: block;
  color: #93a0ae;
  font-size: 11px;
  line-height: 1.8;
  margin-top: 5px;
}
.phone-link {
  display: inline-block;
  font-size: 10px;
  color: #de8a58;
  background: #fff4e9;
  border: 1px solid #ffe6d2;
  border-radius: 5px;
  margin-top: 9px;
  padding: 3px 8px;
}
.detail-meta {
  padding: 20px 0;
  border-bottom: 1px solid #eef1f5;
}
.detail-meta > view {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 24px;
  font-size: 11px;
  line-height: 1.8;
  margin-bottom: 12px;
}
.detail-meta > view:last-child {
  margin-bottom: 0;
}
.detail-meta > view > text:first-child {
  color: #99a6b5;
  flex-shrink: 0;
}
.detail-meta > view > text:last-child {
  color: #6c8097;
  text-align: right;
  word-break: break-word;
}
.detail-meta .fee-text {
  color: #f46a23 !important;
  font-weight: 700;
}
.fee-text text {
  font-weight: 400;
  font-size: 10px;
  color: #9da8b5;
}
.action-box {
  margin-top: 22px;
}
.action-title {
  display: block;
  font-weight: 650;
  font-size: 14px;
}
.action-copy {
  display: block;
  font-size: 11px;
  line-height: 1.8;
  color: #9ba6b3;
  margin-top: 8px;
}
.field-label {
  display: block;
  font-size: 11px;
  color: #8595a8;
  margin-top: 18px;
  margin-bottom: 8px;
}
.detail-input,
.detail-textarea {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #e6ebf1;
  background: #fbfcfd;
  border-radius: 8px;
  padding: 0 12px;
  min-height: 42px;
  height: 42px;
  font-size: 11px;
  color: #49617b;
}
.detail-textarea {
  height: auto;
  min-height: 72px;
  padding: 11px 12px;
  line-height: 1.8;
}
.cod-confirm {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 16px;
  cursor: pointer;
}
.check-box {
  width: 17px;
  height: 17px;
  border: 1px solid #dce3ec;
  border-radius: 4px;
  flex-shrink: 0;
  box-sizing: border-box;
  font-size: 12px;
  line-height: 15px;
  text-align: center;
  color: #fff;
  margin-top: 2px;
}
.check-box.checked {
  border-color: #f46a23;
  background: #f46a23;
}
.cod-confirm > text {
  font-size: 10px;
  line-height: 1.9;
  color: #b08263;
}
.action-button {
  margin-top: 19px;
  background: #f46a23;
  color: #fff;
  font-weight: 650;
  font-size: 13px;
  line-height: 44px;
  height: 44px;
  border-radius: 9px;
}
.action-button[disabled] {
  background: #f6bea0;
  color: #fff;
  opacity: 0.7;
}
.action-note {
  display: block;
  font-size: 10px;
  color: #afb7c1;
  text-align: center;
  margin-top: 10px;
}
.completed-note {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 24px 0;
  background: #f0f8f3;
  border: 1px solid #e1eee5;
  border-radius: 10px;
  padding: 14px;
  color: #6a9e83;
  font-size: 12px;
}
.track-section {
  margin-top: 28px;
}
.track-heading {
  display: block;
  font-size: 13px;
  font-weight: 650;
  margin-bottom: 22px;
}
.track-row {
  position: relative;
  display: flex;
  gap: 14px;
  padding-bottom: 23px;
}
.track-row:last-child {
  padding-bottom: 0;
}
.track-row:not(:last-child):before {
  content: '';
  position: absolute;
  left: 3px;
  top: 8px;
  bottom: 0;
  width: 1px;
  background: #e7edf3;
}
.track-dot {
  position: relative;
  z-index: 1;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #d7e0e9;
  flex-shrink: 0;
  margin-top: 4px;
}
.track-dot.latest {
  background: #f46a23;
  box-shadow: 0 0 0 4px #fff2e9;
}
.track-title {
  display: block;
  font-size: 11px;
  font-weight: 650;
}
.track-copy {
  display: block;
  font-size: 10px;
  line-height: 1.9;
  color: #9aa6b4;
  margin-top: 5px;
}
.track-date {
  display: block;
  font-size: 9px;
  color: #b3bcc7;
  margin-top: 7px;
}
.detail-placeholder {
  text-align: center;
  padding: 45px 8px 35px;
}
.placeholder-illustration {
  width: 110px;
  height: 110px;
  background: #fff5eb;
  border: 1px solid #ffeddc;
  border-radius: 35px;
  display: flex;
  align-items: center;
  justify-content: center;
  margin: 0 auto 27px;
  transform: rotate(-5deg);
}
.placeholder-title {
  display: block;
  font-size: 15px;
  line-height: 1.8;
  font-weight: 650;
  color: #75869a;
}
.placeholder-copy {
  display: block;
  font-size: 12px;
  line-height: 2;
  color: #a5afbb;
  margin: 12px 12px 0;
}
.placeholder-tip {
  text-align: left;
  margin-top: 40px;
  background: #f8fafc;
  border: 1px solid #edf1f5;
  border-radius: 12px;
  padding: 18px;
}
.tip-label {
  display: block;
  font-weight: 650;
  font-size: 11px;
  color: #8d9caf;
  margin-bottom: 8px;
}
.placeholder-tip > text:last-child {
  display: block;
  font-size: 11px;
  color: #a7b1be;
  line-height: 2;
}
.courier-error {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  border: 1px solid #ffdfd6;
  background: #fff4f0;
  border-radius: 10px;
  padding: 13px 16px;
  font-size: 12px;
  color: #c9826b;
  margin-bottom: 22px;
  line-height: 1.8;
}
.courier-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 25px;
  color: #adb6c2;
  font-size: 11px;
}
.courier-footer .link-btn {
  font-size: 11px;
  color: #94a1b2;
}
.village-task {
  background: #fff8ef;
  border: 1px solid #ffead5;
  border-radius: 12px;
  padding: 17px;
  margin-top: 20px;
}
.village-kicker {
  display: block;
  font-size: 10px;
  color: #b89a7d;
  margin-bottom: 8px;
}
.village-route-name {
  display: block;
  font-size: 12px;
  font-weight: 650;
  color: #8d7056;
  line-height: 1.8;
}
.village-line {
  display: block;
  font-size: 10px;
  line-height: 1.9;
  color: #ac9683;
  margin-top: 6px;
}
.village-station {
  margin-top: 17px;
  border-top: 1px solid #f4e4d2;
  padding-top: 17px;
}
.village-task > .village-station:first-child {
  border: 0;
  padding-top: 0;
  margin-top: 0;
}
@media (max-width: 1000px) {
  .courier-container {
    padding: 26px 22px;
  }
  .task-layout {
    grid-template-columns: minmax(0, 1fr) 380px;
    gap: 18px;
  }
  .task-list-panel,
  .task-detail-panel {
    padding: 20px;
  }
  .welcome-title {
    font-size: 24px;
  }
  .task-tab {
    font-size: 11px;
  }
  .task-tab text {
    font-size: 9px;
  }
  .courier-welcome {
    align-items: flex-start;
  }
  .courier-controls {
    max-width: 170px;
    justify-content: flex-end;
  }
  .task-card {
    padding: 16px;
  }
  .task-waybill {
    font-size: 11px;
  }
  .contact-heading text {
    display: block;
    margin: 5px 0 0;
  }
  .task-bottom {
    font-size: 9px;
  }
}
@media (max-width: 760px) {
  .courier-container {
    padding: 22px 16px;
  }
  .courier-welcome {
    flex-direction: column;
    gap: 16px;
  }
  .welcome-title {
    font-size: 24px;
  }
  .welcome-copy {
    font-size: 12px;
  }
  .courier-controls {
    max-width: none;
    justify-content: flex-start;
  }
  .summary-strip {
    padding: 20px 0;
    margin-bottom: 20px;
    border-radius: 14px;
  }
  .summary-number {
    font-size: 26px;
  }
  .summary-label {
    font-size: 10px;
  }
  .task-layout {
    grid-template-columns: 1fr;
    gap: 18px;
  }
  .task-list-panel,
  .task-detail-panel {
    padding: 18px;
    border-radius: 15px;
  }
  .task-list-panel {
    order: 1;
  }
  .task-detail-panel {
    order: 0;
  }
  .task-detail-panel.is-empty {
    display: none;
  }
  .task-tabs {
    gap: 16px;
  }
  .task-tab {
    font-size: 12px;
  }
  .task-card {
    padding: 16px;
  }
  .task-waybill {
    font-size: 12px;
  }
  .contact-heading text {
    display: inline-block;
    margin: 0 0 0 9px;
  }
  .task-bottom {
    font-size: 10px;
  }
  .detail-heading {
    margin-bottom: 20px;
  }
  .shipment-route {
    padding: 15px;
  }
  .detail-meta > view {
    font-size: 12px;
  }
  .detail-input,
  .detail-textarea {
    font-size: 12px;
  }
  .action-copy {
    font-size: 12px;
  }
  .field-label {
    font-size: 12px;
  }
  .action-button {
    height: 46px;
    line-height: 46px;
  }
  .action-note {
    font-size: 10px;
  }
  .track-title {
    font-size: 12px;
  }
  .track-copy {
    font-size: 11px;
  }
  .track-date {
    font-size: 10px;
  }
  .courier-footer {
    margin-top: 20px;
    font-size: 10px;
  }
  .courier-footer .link-btn {
    font-size: 10px;
  }
}
</style>
