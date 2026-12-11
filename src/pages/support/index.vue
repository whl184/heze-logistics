<template>
  <view class="page">
    <AppHeader title="服务中心" />
    <view class="container">
      <view class="page-heading">
        <text class="title">您的托付，我们认真回应</text>
        <text class="subtitle">站点咨询、运输进度、售后问题，都能在这里找到帮助。</text>
      </view>
      <view class="support-layout">
        <view class="card support-nav">
          <view
            v-for="item in tabs"
            :key="item.id"
            :class="['support-tab', tab === item.id ? 'active' : '']"
            @click="changeTab(item.id)"
          >
            <Icon :name="item.icon" :size="18" :tone="tab === item.id ? 'orange' : 'muted'" />
            <text>{{ item.label }}</text>
            <Icon name="chevron" :size="13" tone="muted" />
          </view>
          <view class="contact-box">
            <Icon name="headphones" :size="30" tone="orange" />
            <text>需要直接联系？</text>
            <text v-if="session.config?.supportPhone" class="support-phone" @click="contact">
              {{ session.config.supportPhone }}
            </text>
            <text v-else class="phone-placeholder">请在寄件点或线路页联系站点与司机</text>
            <text class="contact-note">也可提交工单，等待工作人员回复</text>
          </view>
        </view>
        <view class="support-content">
          <view v-if="tab === 'tickets'" class="card">
            <view class="between">
              <text class="section-title">问题反馈与售后</text>
              <text class="link" @click="loadTickets">刷新回复</text>
            </view>
            <view v-if="!session.user" class="empty">
              <view>登录后可提交问题并查看处理回复。</view>
              <button class="btn btn-quiet" @click="go('/pages/profile/index')">前往登录</button>
            </view>
            <template v-else>
              <view class="ticket-form">
                <view class="two-columns">
                  <view class="field">
                    <text class="field-label">问题类型</text>
                    <picker
                      :range="ticketTypes"
                      :value="typeIndex"
                      @change="typeIndex = Number($event.detail.value)"
                    >
                      <view class="input picker-input">
                        {{ ticketTypes[typeIndex] }}
                        <text>⌄</text>
                      </view>
                    </picker>
                  </view>
                  <view class="field">
                    <text class="field-label">联系电话</text>
                    <input
                      v-model="ticket.phone"
                      class="input"
                      :type="digitStringType" inputmode="numeric"
                      placeholder="11位手机号"
                      maxlength="11"
                    />
                  </view>
                </view>
                <view class="field">
                  <text class="field-label">问题描述</text>
                  <textarea
                    v-model="ticket.content"
                    class="input textarea"
                    placeholder="请详细说明情况，至少5个字。请勿填写密码、验证码等敏感信息。"
                    maxlength="1000"
                  />
                </view>
                <text v-if="ticket.orderId" class="attached-order">已关联当前包裹</text>
                <button class="btn btn-primary" :disabled="working" @click="submitTicket">
                  {{ working ? '提交中…' : '提交问题' }}
                </button>
              </view>
              <view class="divider" />
              <text class="section-title">我的反馈记录</text>
              <view v-if="!tickets.length" class="empty">还没有反馈记录</view>
              <view v-for="item in tickets" :key="item.id" class="ticket-item">
                <view class="between">
                  <text class="ticket-title">{{ item.type }}</text>
                  <text class="tag">{{ ticketStatus[item.status] || item.status }}</text>
                </view>
                <text class="ticket-content">{{ item.content }}</text>
                <text class="ticket-date">{{ formatDate(item.createdAt) }}</text>
                <view v-if="item.reply" class="reply">
                  <text>工作人员回复</text>
                  <text>{{ item.reply }}</text>
                </view>
                <text v-else class="awaiting">等待工作人员处理，请稍后刷新查看。</text>
              </view>
            </template>
          </view>
          <view v-else-if="tab === 'standards'" class="card article">
            <text class="article-title">收寄标准</text>
            <text class="article-intro">
              到站交件前，请检查包装和物品类型；无法确认的物品请先联系站点。
            </text>
            <view v-for="section in standards" :key="section.title" class="article-section">
              <text>{{ section.title }}</text>
              <text>{{ section.content }}</text>
            </view>
            <button class="btn btn-quiet" @click="go('/pages/routes/index?tab=stations')">
              查看站点与联系电话
            </button>
          </view>
          <view v-else-if="tab === 'privacy'" class="card article">
            <text class="article-title">隐私政策</text>
            <text class="article-intro">
              服务由{{ session.config?.operatorName || '您选择的物流运营方' }}提供。
            </text>
            <view class="article-section">
              <text>收集与使用的信息</text>
              <text>
                为登记寄件、运输交付和联系收寄双方，我们处理姓名、手机号、收寄地址、包裹说明、线路站点、运单轨迹和售后反馈。个人账号登录使用账号名及密码校验信息，微信登录使用微信提供的用户标识。
              </text>
            </view>
            <view class="article-section">
              <text>手机号与收件提醒</text>
              <text>
                发件人可将单笔运单关联到收件人提供的账号。通过微信验证的收件手机号也可用于匹配包裹。站内消息用于告知运输进度。微信订阅消息由您授权开启。
              </text>
            </view>
            <view class="article-section">
              <text>信息访问与保存</text>
              <text>
                收寄双方登录后可使用手机后四位筛选自己有权访问的包裹，查询结果会遮挡姓名和手机号。负责运输的工作人员和运营人员可按职责处理运单。个人地址和订单草稿可能保存在当前设备，以方便下次填写。
              </text>
            </view>
            <view class="article-section">
              <text>运输员车辆定位</text>
              <text>
                运输员主动开启共享后，工作台使用手机定位，线路地图向访客展示本次运输的最新位置。系统只保存每台共享车辆最后一次上报的位置，停止共享会清除该位置。设备超过一分钟未更新时，地图停止展示车辆位置。
              </text>
            </view>
            <view class="article-section">
              <text>您的权利</text>
              <text>
                您可以修改资料、删除常用地址、退出登录或通过服务中心申请导出、更正、删除个人信息。依法必须保存的交易与运输记录将在法定期间内保留。
              </text>
              <text v-if="session.config?.supportPhone" class="link" @click="contact">
                个人信息保护联系电话 {{ session.config.supportPhone }}
              </text>
            </view>
            <view class="article-section">
              <text>数据与消息安全</text>
              <text>
                请妥善保管账号，勿转发含个人信息的页面。微信授权数据仅用于相应物流服务。我们不会要求您提供支付密码或短信验证码。
              </text>
            </view>
          </view>
          <view v-else-if="tab === 'terms'" class="card article">
            <text class="article-title">寄递服务协议</text>
            <text class="article-intro">提交登记前，请确认线路、站点、收寄资料与运费信息。</text>
            <view class="article-section">
              <text>寄件与交付</text>
              <text>
                申请寄件后，请在「我的寄件申请」核对运营人员给出的方案。确认生成运单后，按约定时间到站交件，由工作人员核验并收货。车辆线路、班次和停靠信息由运营方维护；出发前建议电话确认。登记后未交件的包裹不会自动进入运输。
              </text>
            </view>
            <view class="article-section">
              <text>运价与付款</text>
              <text>
                运费根据重量、体积、服务类型和保价金额计算。请如实填写信息，重量与尺寸由站点交件时核对。到付订单由收件人在交付时付款，工作人员确认收款后完成签收。
              </text>
            </view>
            <view class="article-section">
              <text>收件提醒与运输进度</text>
              <text>
                发货人应准确填写收件手机号并告知收件人。收件人授权验证手机号后可查看包裹及站内消息，微信消息须经主动订阅。运输进度以工作人员登记为准，天气、道路和班次变化可能影响到达时间。
              </text>
            </view>
            <view class="article-section">
              <text>取消、保价与售后</text>
              <text>
                站点收件前，发货人可以取消登记。收件后可在运单详情申请更换提货站、拒收或退回。运营人员处理期间会暂停配送，处理结果可在包裹进度查看。赔付金额和实际支付由运营方根据承运约定处理，可通过售后工单提交凭证说明。
              </text>
            </view>
            <view class="article-section">
              <text>禁止与限制寄递</text>
              <text>
                不得寄递法律禁止或限制运输的物品。包装应满足运输要求；易碎、易腐、液体、食品及超重超大件须事先向站点说明并确认承运条件。
              </text>
            </view>
          </view>
        </view>
      </view>
    </view>
    <BottomNav active="profile" />
  </view>
</template>
<script setup>
import { digitStringType } from '../../lib/inputs.js';
import { ref, reactive } from 'vue';
import { onLoad } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import Icon from '../../components/Icon.vue';
import { api, session, loadConfig, go, toast, formatDate, copyText } from '../../lib/api.js';
const tabs = [
  { id: 'tickets', label: '问题反馈', icon: 'headphones' },
  { id: 'stations', label: '线路与服务网点', icon: 'location' },
  { id: 'standards', label: '收寄标准', icon: 'shield' },
  { id: 'terms', label: '服务协议', icon: 'address' },
  { id: 'privacy', label: '隐私政策', icon: 'user' },
];
const tab = ref('tickets'),
  tickets = ref([]),
  working = ref(false),
  typeIndex = ref(0),
  ticketTypes = ['物流进度咨询', '线路与站点咨询', '包裹破损或遗失', '改址或退回申请', '其他问题'],
  ticket = reactive({ phone: '', content: '', orderId: '' });
const ticketStatus = {
  open: '待处理',
  processing: '处理中',
  resolved: '已解决',
  closed: '已关闭',
};
const standards = [
  {
    title: '不可寄递的物品',
    content:
      '易燃易爆物品、枪支弹药、危险化学品、毒品、管制器具、非法出版物及其他法律禁止寄递的物品均不承运。',
  },
  {
    title: '食品与土特产',
    content:
      '普通干货、密封包装土特产请确认包装完好。鲜活、冷冻、易腐食品涉及温控和时效，必须事先与线路负责人确认，本服务不默认提供冷链。',
  },
  {
    title: '包装要求',
    content:
      '使用结实纸箱和合适缓冲材料，封口牢固，不得使用易破损包装。易碎品请做好防护并主动说明。液体须防漏、加固，经站点确认后寄递。',
  },
  {
    title: '重量与体积',
    content:
      '本系统支持单件0–1000kg范围内登记（重量须大于0）；大件是否承运取决于线路车辆和站点条件，务必提前电话确认。体积较大时按体积重和实际重量的较大值计费。',
  },
  {
    title: '交件与提货',
    content:
      '发车前携包裹到所选站点，出示运单号并接受必要的实名与安全核验。收件人按工作人员通知在约定地点提货，核对包裹情况后签收。',
  },
];
function changeTab(value) {
  if (value === 'stations') return go('/pages/routes/index?tab=stations');
  tab.value = value;
  if (value === 'tickets') loadTickets();
}
async function loadTickets() {
  if (!session.user) return;
  try {
    tickets.value = await api('/tickets');
  } catch (e) {
    toast(e.message);
  }
}
async function submitTicket() {
  if (!/^1[3-9]\d{9}$/.test(ticket.phone)) return toast('请填写正确的联系电话');
  if (ticket.content.trim().length < 5) return toast('问题描述请至少填写5个字');
  working.value = true;
  try {
    await api('/tickets', {
      method: 'POST',
      data: {
        ...ticket,
        orderId: ticket.orderId || undefined,
        type: ticketTypes[typeIndex.value],
      },
    });
    ticket.content = '';
    toast('问题已提交');
    await loadTickets();
  } catch (e) {
    toast(e.message);
  } finally {
    working.value = false;
  }
}
function contact() {
  if (session.config?.demoMode) return copyText(session.config.supportPhone);
  uni.makePhoneCall({ phoneNumber: session.config.supportPhone });
}
onLoad(async (options) => {
  if (options.tab === 'stations') return go('/pages/routes/index?tab=stations');
  if (['tickets', 'standards', 'terms', 'privacy'].includes(options.tab)) tab.value = options.tab;
  ticket.orderId = options.orderId || '';
  ticket.phone = session.user?.phone || '';
  try {
    if (!session.config) await loadConfig();
  } catch {}
  if (tab.value === 'tickets') loadTickets();
});
</script>
<style scoped>
.support-layout {
  display: grid;
  grid-template-columns: 245px 1fr;
  gap: 24px;
  align-items: start;
}
.support-nav {
  padding: 10px 16px;
}
.support-tab {
  display: flex;
  gap: 11px;
  align-items: center;
  padding: 17px 10px;
  font-size: 12px;
  color: #8593a7;
  cursor: pointer;
  border-bottom: 1px solid #f0f3f7;
}
.support-tab > text {
  flex: 1;
}
.support-tab.active {
  color: #e56e2b;
}
.contact-box {
  padding: 30px 8px 20px;
  text-align: center;
}
.contact-box > text {
  display: block;
  font-size: 12px;
  margin-top: 13px;
}
.contact-box > .support-phone {
  font-size: 20px;
  color: #e77230;
  font-weight: 700;
  cursor: pointer;
}
.contact-box > .contact-note {
  font-size: 10px;
  line-height: 1.8;
  color: #a0aabb;
}
.contact-box > .phone-placeholder {
  font-size: 11px;
  color: #9ca7b6;
  line-height: 1.8;
}
.support-content .between > .link {
  font-size: 11px;
}
.ticket-form {
  margin-top: 28px;
}
.two-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 18px;
}
.picker-input {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
}
.attached-order {
  display: block;
  color: #929fb0;
  font-size: 11px;
  margin-bottom: 18px;
}
.ticket-form > .btn {
  min-width: 150px;
  font-size: 12px;
}
.ticket-item {
  padding: 22px 0;
  border-bottom: 1px solid #edf0f4;
}
.ticket-item:last-child {
  border: 0;
  padding-bottom: 0;
}
.ticket-title {
  font-size: 13px;
  font-weight: 600;
}
.ticket-content {
  display: block;
  color: #8493a8;
  font-size: 12px;
  margin-top: 13px;
  line-height: 1.9;
}
.ticket-date {
  display: block;
  color: #a9b1be;
  font-size: 10px;
  margin-top: 10px;
}
.reply {
  background: #f2f7fb;
  padding: 13px;
  border-radius: 8px;
  margin-top: 15px;
}
.reply > text {
  display: block;
  font-size: 11px;
  color: #6e849e;
  line-height: 1.9;
}
.reply > text:first-child {
  font-weight: 600;
  margin-bottom: 5px;
}
.awaiting {
  color: #b0a393;
  font-size: 10px;
  display: block;
  margin-top: 15px;
}
.article {
  padding: 32px;
}
.article-title {
  display: block;
  font-size: 23px;
  font-weight: 700;
}
.article-intro {
  display: block;
  color: #95a1b2;
  font-size: 12px;
  line-height: 1.9;
  margin-top: 18px;
}
.article-section {
  margin-top: 29px;
}
.article-section > text {
  display: block;
  font-size: 14px;
  font-weight: 600;
}
.article-section > text:last-child {
  color: #8291a5;
  font-size: 12px;
  line-height: 2.1;
  font-weight: 400;
  margin-top: 11px;
}
.article > .btn {
  margin-top: 28px;
}
@media (max-width: 700px) {
  .support-layout {
    grid-template-columns: 1fr;
    gap: 17px;
  }
  .support-nav {
    display: flex;
    flex-wrap: wrap;
    padding: 7px 12px;
  }
  .support-tab {
    gap: 6px;
    padding: 12px 10px;
    font-size: 11px;
    border: 0;
  }
  .support-tab > image:last-child {
    display: none;
  }
  .contact-box {
    display: none;
  }
  .two-columns {
    gap: 12px;
  }
  .article {
    padding: 23px;
  }
  .article-title {
    font-size: 21px;
  }
  .article-section > text:last-child {
    font-size: 11px;
  }
  .support-content {
    min-width: 0;
  }
}
</style>
