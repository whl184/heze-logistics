<template>
  <view class="page simple-page">
    <AppHeader title="我的" />
    <view class="container profile-container">
      <view class="page-heading">
        <text class="title">我的</text>
        <text class="subtitle">查看自己寄出的包裹和收到的包裹。</text>
      </view>
      <view v-if="error" class="error-banner">
        <text>{{ error }}</text>
        <button v-if="loadFailed" class="btn btn-outline" @click="loadProfile">重新连接</button>
      </view>
      <button v-if="session.user && session.user.role !== 'customer'" class="btn btn-outline" :disabled="working" @click="switchToCustomer">
        切换到收寄账号
      </button>
      <StaffEntrances v-if="staffExpanded || session.user?.role && session.user.role !== 'customer'" />
      <view v-if="!session.user && !staffExpanded" class="card login-card">
        <Icon name="user" :size="38" tone="orange" />
        <text class="section-title">登录后查看自己的包裹</text>
        <view class="privacy-consent">
          <button class="consent-control" :aria-pressed="consent" @click="consent = !consent">
            <text :class="['consent-check', consent ? 'checked' : '']">{{ consent ? '✓' : '' }}</text>
            <text>我已阅读并同意以下条款</text>
          </button>
          <view class="consent-links">
            <button class="link consent-link" @click="go('/pages/support/index?tab=privacy')">隐私政策</button>
            <button class="link consent-link" @click="go('/pages/support/index?tab=terms')">服务协议</button>
          </view>
        </view>
        <!-- #ifdef MP-WEIXIN -->
        <button
          v-if="session.config?.wechatEnabled"
          class="btn btn-primary"
          :disabled="working"
          @click="wechat"
        >
          {{ working ? '正在登录…' : '微信登录' }}
        </button>
        <!-- #endif -->
        <CustomerLogin v-if="session.config && !session.config.demoMode" :consent="consent" @ready="continueAfterLogin" />
      </view>
      <view v-if="session.user?.role === 'customer'" class="card phone-card">
        <view v-if="session.user.username" class="field">
          <text class="section-title">我的收寄账号</text>
          <text class="phone-number">{{ session.user.username }}</text>
          <text class="account-note">把账号告诉发件人，对方可以在运单里关联你为收件人。</text>
        </view>
        <view class="phone-heading">
          <Icon name="user" :size="28" tone="orange" />
          <text class="section-title">我的手机号</text>
        </view>
        <text class="phone-number">{{ session.user.phone || '还没有验证手机号' }}</text>
        <text class="phone-state">
          {{
            session.user.phoneVerified ? '已验证，可按手机号接收包裹提醒' : '已关联你的运单可在「我收到的」查看。'
          }}
        </text>
        <!-- #ifdef MP-WEIXIN -->
        <button
          v-if="session.config?.wechatEnabled && !session.user.username"
          class="btn btn-primary bind-phone"
          open-type="getPhoneNumber"
          :disabled="working"
          @getphonenumber="bindPhone"
        >
          {{ session.user.phoneVerified ? '更换手机号' : '微信验证手机号' }}
        </button>
        <!-- #endif -->
        <!-- #ifndef MP-WEIXIN -->
        <text v-if="!session.user.phoneVerified && !session.user.username && session.config?.wechatEnabled" class="account-note">
          请在微信小程序中验证手机号。
        </text>
        <!-- #endif -->
      </view>
      <view class="card menu-card">
        <template v-if="session.user?.role === 'customer'">
          <button class="menu-item" @click="go('/pages/orders/index?direction=sent')">
            <Icon name="send" :size="26" tone="orange" />
            <text>我寄出的</text>
            <Icon name="chevron" :size="20" tone="muted" />
          </button>
          <button class="menu-item" @click="go('/pages/orders/index?direction=received')">
            <Icon name="box" :size="26" tone="orange" />
            <text>我收到的</text>
            <Icon name="chevron" :size="20" tone="muted" />
          </button>
          <button class="menu-item" @click="go('/pages/shipping-requests/index')">
            <Icon name="clock" :size="26" tone="orange" />
            <text>我的寄件申请</text>
            <Icon name="chevron" :size="20" tone="muted" />
          </button>
          <button class="menu-item" @click="go('/pages/addresses/index')">
            <Icon name="address" :size="26" tone="orange" />
            <text>常用联系人</text>
            <Icon name="chevron" :size="20" tone="muted" />
          </button>
        </template>
        <button class="menu-item" @click="go('/pages/support/index?tab=tickets')">
          <Icon name="headphones" :size="26" tone="orange" />
          <text>帮助</text>
          <Icon name="chevron" :size="20" tone="muted" />
        </button>
      </view>
      <StaffEntrances v-if="!staffExpanded && (!session.user || session.user.role === 'customer')" />
      <button v-if="session.user" class="btn logout-button" :disabled="working" @click="signOut">
        退出当前账号
      </button>
    </view>
    <BottomNav active="profile" />
  </view>
</template>
<script setup>
import { ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import CustomerLogin from '../../components/CustomerLogin.vue';
import StaffEntrances from '../../components/StaffEntrances.vue';
import BottomNav from '../../components/BottomNav.vue';
import Icon from '../../components/Icon.vue';
import {
  api,
  session,
  loadConfig,
  loginWechat,
  assignSession,
  logout,
  refreshInbox,
  go,
  toast,
  confirmAction,
} from '../../lib/api.js';
const consent = ref(false),
  working = ref(false),
  error = ref(''),
  loadFailed = ref(false),
  staffExpanded = ref(false);
let returnTo = '';
let verifyPhoneBeforeReturn = false;
function continueAfterLogin() {
  if (!returnTo || session.user?.role !== 'customer') return;
  const needsVerifiedPhone = verifyPhoneBeforeReturn;
  if (needsVerifiedPhone && !session.user.phoneVerified) return;
  const target = returnTo;
  returnTo = '';
  go(target);
}
async function wechat() {
  if (working.value) return;
  if (!consent.value) return toast('请先同意隐私政策和服务协议');
  working.value = true;
  error.value = '';
  try {
    await loginWechat();
    await refreshInbox();
    toast(session.user?.phoneVerified ? '登录成功' : '登录成功，请验证手机号');
    continueAfterLogin();
  } catch (e) {
    error.value = e.message || '微信登录未完成';
  } finally {
    working.value = false;
  }
}
async function bindPhone(event) {
  if (!event.detail?.code) return toast('手机号授权未完成，请重试');
  if (working.value) return;
  working.value = true;
  error.value = '';
  try {
    const result = await api('/auth/wechat-phone', {
      method: 'POST',
      data: { code: event.detail.code },
    });
    assignSession(session.token, result.user || result);
    await refreshInbox();
    toast('手机号验证成功');
    continueAfterLogin();
  } catch (e) {
    error.value = e.message;
  } finally {
    working.value = false;
  }
}
async function signOut() {
  if (working.value || !(await confirmAction('退出账号', '确认退出当前账号？'))) return;
  working.value = true;
  try {
    await logout();
    consent.value = false;
    error.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    working.value = false;
  }
}
async function switchToCustomer() {
  await signOut();
  if (!session.user) staffExpanded.value = false;
}
onLoad((options) => {
  staffExpanded.value = options.staff === '1';
  let requested = String(options.returnTo || '');
  if (!requested.startsWith('/pages/')) {
    try {
      requested = decodeURIComponent(requested);
    } catch {
      requested = '';
    }
  }
  if (/^\/pages\/(ship|shipping-requests|notifications|addresses)\/index(?:\?|$)/.test(requested))
    returnTo = requested;
  if (/^\/pages\/order-detail\/index\?id=[\w-]{1,80}(?:&notice=arrival)?$/.test(requested)) {
    returnTo = requested;
  }
  if (
    requested === '/pages/index/index' ||
    /^\/pages\/tracking\/index(?:\?phoneLast4=\d{4})?$/.test(requested)
  ) {
    returnTo = requested;
    verifyPhoneBeforeReturn = options.verifyPhone === '1';
  }
});
async function loadProfile() {
  error.value = '';
  loadFailed.value = false;
  try {
    await loadConfig();
    const token = session.token;
    if (token) {
      const user = await api('/me');
      if (token === session.token) assignSession(token, user);
    }
    await refreshInbox();
  } catch (e) {
    loadFailed.value = true;
    error.value = e.message;
  }
}
onShow(loadProfile);
</script>
<style scoped>
.profile-container {
  max-width: 760px;
}
.login-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
  align-items: center;
  text-align: center;
  margin-bottom: 20px;
}
.login-card > .btn {
  width: 100%;
}
.privacy-consent {
  width: 100%;
}
.consent-control {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 0;
  background: transparent;
  text-align: left;
  font-size: 18px;
  color: #293b4e;
  line-height: 1.6;
}
.consent-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0 12px;
  padding-left: 38px;
}
.consent-link {
  padding: 0 4px;
  background: transparent;
  font-size: 17px;
  text-decoration: underline;
}
.consent-check {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border: 2px solid #53677d;
  border-radius: 6px;
  display: flex;
  justify-content: center;
  align-items: center;
  font-size: 20px;
  line-height: 1;
}
.consent-check.checked {
  background: #a83b12;
  border-color: #a83b12;
  color: white;
}
.phone-card {
  margin-bottom: 20px;
}
.phone-heading {
  display: flex;
  align-items: center;
  gap: 12px;
}
.phone-number {
  display: block;
  font-size: 26px;
  font-weight: 700;
  line-height: 1.6;
  margin-top: 18px;
  overflow-wrap: anywhere;
}
.phone-state {
  display: block;
  color: #47614f;
  font-size: 18px;
  line-height: 1.8;
  margin-top: 8px;
}
.bind-phone {
  width: 100%;
  margin-top: 20px;
}
.menu-card {
  padding-top: 0;
  padding-bottom: 0;
  margin-bottom: 20px;
}
.menu-item {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 64px;
  padding: 10px 0;
  border-radius: 0;
  background: transparent;
  color: #1c2c3d;
  border-bottom: 1px solid #e8edf2;
  text-align: left;
}
.menu-item:last-child {
  border: 0;
}
.menu-item > text {
  flex: 1;
  min-width: 0;
  font-size: 21px;
  font-weight: 600;
}
.experience-card {
  margin-top: 22px;
  background: #fffcf8;
}
.account-note {
  display: block;
  font-size: 18px;
  line-height: 1.8;
  color: #42536a;
  margin-top: 12px;
}
.experience-card > .btn {
  width: 100%;
  margin-top: 16px;
}
.staff-area {
  margin-top: 24px;
}
.staff-toggle {
  width: 100%;
  color: #526477;
}
.staff-entry {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 0 0;
}
.logout-button {
  width: 100%;
  background: transparent;
  color: #42536a;
  margin-top: 22px;
}
</style>
