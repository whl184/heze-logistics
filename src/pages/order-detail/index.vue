<template>
  <view class="page simple-page">
    <AppHeader title="包裹进度" />
    <view class="container">
      <button v-if="fromSearch" class="btn btn-outline back-to-search" @click="backToSearch">返回查询结果</button>
      <view v-if="created" class="success-banner">登记好了！请把包裹送到下面的寄件点。</view>
      <view v-if="error" class="error-banner">{{ error }}</view>
      <view v-if="accessAction" class="card empty">
        <button class="btn btn-primary" @click="loginForOrder">{{ accessAction }}</button>
      </view>
      <view v-if="loading && !order" class="card empty">正在查询包裹…</view>
      <template v-if="order">
        <view class="card progress-card">
          <view class="between">
            <text class="detail-status">{{ statusLabels[order.status] }}</text>
            <button class="btn btn-outline" :disabled="loading" @click="load">刷新</button>
          </view>
          <text class="package-route">
            {{ order.stationSnapshot?.district || order.sender?.district }} →
            {{ order.destinationStationSnapshot?.district || order.recipient?.district }}
          </text>
          <text class="package-goods">
            {{ order.goods }} · {{ order.actualWeight == null ? '约 ' + order.weight : '实称 ' + order.actualWeight }} 公斤
          </text>
          <text class="fee">
            {{ order.actualWeight == null ? '登记运费' : '核重运费' }} ¥{{ formatMoney(order.amountCents) }} ·
            {{ order.paymentMethod === 'cod' && order.paymentStatus === 'paid' ? '已收款' : paymentLabels[order.paymentStatus] }}
          </text>
          <text v-if="order.actualWeight != null && order.estimatedAmountCents !== order.amountCents" class="package-goods">
            登记时预估 ¥{{ formatMoney(order.estimatedAmountCents) }}
          </text>
          <Timeline :events="order.events" />
          <!-- #ifdef MP-WEIXIN -->
          <button
            v-if="
              session.config?.subscriptionEnabled &&
              !session.config.demoMode &&
              order.canSubscribeToOrder &&
              ['pending_payment', 'pending_pickup', 'picked_up', 'in_transit'].includes(order.status)
            "
            class="btn btn-quiet"
            @click="subscribeForOrder(order.id)"
          >
            到站时用微信提醒我
          </button>
          <!-- #endif -->
        </view>
        <view v-if="order.pickupCode" class="card station-card">
          <text class="section-title">取件码</text>
          <text class="station-name">{{ order.pickupCode }}</text>
          <text class="station-hours">领件时向站点工作人员出示。</text>
        </view>
        <view v-else-if="order.status === 'delivering' && order.pickupVerificationRequired" class="card station-card">
          <text class="section-title">到站领件</text>
          <text class="station-hours">收件人登录关联账号或验证微信手机号后可查看取件码，也可到站当面核验。</text>
        </view>
        <view v-if="order.deliveryReceipt" class="card station-card">
          <text class="section-title">签收凭证</text>
          <text class="station-name">{{ order.deliveryReceipt.receiverName }}已签收</text>
          <text class="station-address">{{ order.deliveryReceipt.stationName }} · {{ formatDate(order.deliveryReceipt.signedAt) }}</text>
        </view>
        <view v-if="canManage && (canLinkRecipient || order.recipientAccount)" class="card station-card">
          <text class="section-title">关联收件账号</text>
          <text v-if="order.recipientAccount" class="station-hours">已关联 {{ order.recipientAccount.username }}</text>
          <template v-if="canLinkRecipient">
            <text class="station-hours">请收件人提供注册时的账号名。关联后，对方登录即可查这份包裹并收到到站提醒。</text>
            <view class="field recipient-account-field">
              <text class="field-label">收件人注册账号</text>
              <input
                v-model="recipientUsername"
                class="input"
                maxlength="32"
                placeholder="字母、数字或下划线"
                :disabled="linkingRecipient"
              />
            </view>
            <text v-if="linkError" class="error-banner link-error">{{ linkError }}</text>
            <button class="btn btn-outline" :disabled="linkingRecipient || !recipientUsername.trim()" @click="linkRecipientAccount">
              {{ linkingRecipient ? '正在关联…' : order.recipientAccount ? '更改收件账号' : '确认关联' }}
            </button>
          </template>
        </view>
        <view v-for="item in shipmentStations" :key="item.label" class="card station-card">
          <text class="section-title">{{ item.label }}</text>
          <text class="station-name">{{ item.station.name }}</text>
          <text class="station-address">{{ stationAddress(item.station) }}</text>
          <text
            v-if="item.station.id === order.stationId && order.routeSnapshot?.bookingDate && order.status === 'pending_pickup'"
            class="station-hours"
          >
            {{ order.pickupTime }}
          </text>
          <text class="station-hours">营业时间：{{ item.station.hours || '请电话确认' }}</text>
          <text v-if="item.station.contactName" class="station-hours">
            联系人：{{ item.station.contactName }}
          </text>
          <button
            v-if="item.station.phone"
            class="btn btn-primary"
            @click="callStation(item.station.phone)"
          >
            打电话 {{ item.station.phone }}
          </button>
          <button class="btn btn-outline" @click="copyText(stationAddress(item.station))">
            复制地址
          </button>
        </view>
        <ShipmentException :order="order" @changed="load" />
        <view class="card more-card">
          <button class="btn btn-outline" @click="showMore = !showMore">
            {{ showMore ? '收起包裹资料' : '看包裹资料和更多操作' }}
          </button>
          <view v-if="showMore" class="more-details">
            <text>寄件人：{{ order.sender.name }} {{ order.sender.phone }}</text>
            <text>收件人：{{ order.recipient.name }} {{ order.recipient.phone }}</text>
            <text>登记时间：{{ formatDate(order.createdAt) }}</text>
            <text v-if="order.routeSnapshot">运输线路：{{ order.routeSnapshot.name }}</text>
            <text class="waybill" @click="copyText(order.waybillNo)">
              工作人员查单用：{{ order.waybillNo }}（点此复制）
            </text>
            <button
              v-if="canManage && ['pending_payment', 'pending_pickup'].includes(order.status)"
              class="btn btn-outline"
              :disabled="working"
              @click="cancel"
            >
              取消这次寄件
            </button>
            <text v-if="order.cancelReason">取消原因：{{ order.cancelReason }}</text>
          </view>
        </view>
        <button
          class="btn btn-outline help-button"
          @click="go(`/pages/support/index?tab=tickets&orderId=${order.id}`)"
        >
          有问题，联系工作人员
        </button>
      </template>
    </view>
    <BottomNav active="orders" />
  </view>
</template>
<script setup>
import { ref, computed } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import Timeline from '../../components/Timeline.vue';
import ShipmentException from '../../components/ShipmentException.vue';
import {
  api,
  session,
  loadConfig,
  go,
  toast,
  formatMoney,
  formatDate,
  statusLabels,
  addressLine,
  copyText,
  confirmAction,
  subscribeForOrder,
} from '../../lib/api.js';
const id = ref(''),
  order = ref(null),
  loading = ref(false),
  error = ref(''),
  accessAction = ref(''),
  created = ref(false),
  working = ref(false),
  showMore = ref(false);
const recipientUsername = ref('');
const fromSearch = ref(false);
function backToSearch() {
  uni.navigateBack({ delta: 1, fail: () => go('/pages/index/index') });
}
const linkError = ref('');
const linkingRecipient = ref(false);
let fromArrivalNotice = false;
const paymentLabels = {
  cod_due: '待到付',
  voided: '已取消',
  unpaid: '待付款',
  paid: '已支付',
  refunded: '已退回',
  pending: '待收款',
  cod_pending: '待到付',
  cancelled: '已取消',
};
const canManage = computed(() => order.value && session.user?.id === order.value.userId);
const canLinkRecipient = computed(() => session.config?.demoMode === false);
const shipmentStations = computed(() =>
  [
    { label: '到这里寄件', station: order.value?.stationSnapshot },
    { label: '到这里取件', station: order.value?.destinationStationSnapshot },
  ].filter((item) => item.station),
);
function stationAddress(station) {
  return addressLine({ ...station, detail: station.address });
}
function callStation(phone) {
  if (!phone) return toast('站点电话还没有填写');
  if (session.config?.demoMode) return toast('请联系网点确认电话号码');
  uni.makePhoneCall({ phoneNumber: phone, fail: () => toast('拨号未完成，请按页面号码联系') });
}
async function load() {
  loading.value = true;
  error.value = '';
  accessAction.value = '';
  order.value = null;
  try {
    if (!session.user) {
      error.value = '登录后可查看这份包裹。';
      accessAction.value = '登录后查看包裹';
      return;
    }
    order.value = await api(`/orders/${encodeURIComponent(id.value)}`);
  } catch (e) {
    error.value = e.message;
    if (e.status === 401) accessAction.value = '重新登录后查看包裹';
    if (e.status === 404 && fromArrivalNotice && session.user?.role === 'customer') {
      error.value = '请核对发件人关联的收件账号，或检查已验证的微信手机号。';
      accessAction.value = '查看当前账号';
    }
  } finally {
    loading.value = false;
  }
}
function loginForOrder() {
  const target = `/pages/order-detail/index?id=${encodeURIComponent(id.value)}${fromArrivalNotice ? '&notice=arrival' : ''}`;
  go(`/pages/profile/index?returnTo=${encodeURIComponent(target)}`);
}
async function linkRecipientAccount() {
  const username = recipientUsername.value.trim();
  if (!canManage.value || !canLinkRecipient.value || linkingRecipient.value) return;
  linkError.value = '';
  if (!/^[a-zA-Z0-9_]{4,32}$/.test(username)) {
    linkError.value = '请输入4至32位字母、数字或下划线组成的账号名。';
    return;
  }
  linkingRecipient.value = true;
  try {
    const confirmed = await confirmAction('核对收件账号', `确认将这份包裹的查询和取件信息授权给 ${username}？`);
    if (!confirmed) return;
    order.value = await api(`/orders/${encodeURIComponent(id.value)}/recipient-account`, {
      method: 'POST',
      data: { username },
    });
    recipientUsername.value = '';
    toast('已关联收件账号');
  } catch (e) {
    linkError.value = e.message;
  } finally {
    linkingRecipient.value = false;
  }
}
async function cancel() {
  if (
    !(await confirmAction('取消寄件登记', '确定不寄这个包裹了吗？取消后请不要再把包裹交到站点。'))
  )
    return;
  working.value = true;
  try {
    order.value = await api(`/orders/${id.value}/cancel`, {
      method: 'POST',
      data: { reason: '发货人取消登记' },
    });
    toast('已取消');
    created.value = false;
  } catch (e) {
    toast(e.message);
  } finally {
    working.value = false;
  }
}
onLoad((options) => {
  fromSearch.value = options.from === 'search' && getCurrentPages().length > 1;
  id.value = options.id || '';
  created.value = options.created === '1';
  fromArrivalNotice = options.notice === 'arrival';
  if (!session.config) loadConfig().catch(() => {});
  load();
});
</script>
<style scoped>
.back-to-search { margin: 0 0 12px; }
.progress-card,
.station-card,
.more-card {
  margin-bottom: 18px;
}
.detail-status {
  font-size: 27px;
  font-weight: 700;
}
.recipient-account-field {
  margin-top: 12px;
}
.link-error {
  display: block;
}
.package-route {
  display: block;
  font-size: 25px;
  font-weight: 600;
  margin: 20px 0 12px;
}
.package-goods {
  display: block;
  font-size: 18px;
  line-height: 1.7;
}
.fee {
  display: block;
  font-size: 17px;
  color: #566579;
  margin-top: 12px;
  line-height: 1.7;
}
.station-name {
  display: block;
  font-size: 21px;
  font-weight: 600;
  margin: 18px 0 10px;
}
.station-address {
  display: block;
  font-size: 18px;
  line-height: 1.8;
  overflow-wrap: anywhere;
}
.station-hours {
  display: block;
  font-size: 17px;
  color: #566579;
  margin-top: 8px;
  line-height: 1.7;
}
.station-card > .btn {
  margin-top: 16px;
}
.more-details > text {
  display: block;
  font-size: 17px;
  line-height: 1.8;
  margin-top: 15px;
  overflow-wrap: anywhere;
}
.more-details > .btn {
  margin-top: 18px;
}
.waybill {
  color: #59697a;
}
.help-button {
  margin-top: 22px;
}
</style>
