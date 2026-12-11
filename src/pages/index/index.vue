<template>
  <view class="page simple-page">
    <AppHeader />
    <view class="container home">
      <ParcelSearch />

      <button class="send-entry" @click="go('/pages/routes/index')">
        <Icon name="send" :size="32" tone="white" />
        <view class="entry-copy">
          <text class="send-title">我要寄件</text>
          <text class="send-description">找附近的寄件点</text>
        </view>
        <Icon name="chevron" :size="25" tone="white" />
      </button>
      <view class="account-links">
        <button class="btn btn-outline" @click="go('/pages/profile/index')">
          {{ session.user ? '我的账号' : '收寄人注册 / 登录' }}
        </button>
        <button class="btn btn-outline" @click="go('/pages/shipping-requests/index')">我的寄件申请</button>
      </view>

      <StaffEntrances />
      <button class="help-entry" @click="go('/pages/support/index')">
        <Icon name="headphones" :size="22" />
        联系客服与帮助
      </button>
      <AdBanner ref="adBanner" />
    </view>
    <BottomNav active="home" />
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onShow, onShareAppMessage } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import AdBanner from '../../components/AdBanner.vue';
import ParcelSearch from '../../components/ParcelSearch.vue';
import StaffEntrances from '../../components/StaffEntrances.vue';
import BottomNav from '../../components/BottomNav.vue';
import Icon from '../../components/Icon.vue';
import { session, go } from '../../lib/api.js';

const adBanner = ref(null);
onShareAppMessage(() => ({
  title: '菏泽乡运通｜查我的包裹、找站点寄件',
  path: '/pages/index/index',
}));
onShow(() => adBanner.value?.refresh());
</script>

<style scoped>
.home { max-width: 760px; }
.send-entry {
  display: flex;
  align-items: center;
  width: 100%;
  margin-top: 22px;
  gap: 16px;
  padding: 16px 20px;
  border-radius: 14px;
  background: #173b56;
  color: #fff;
  text-align: left;
}
.entry-copy { flex: 1; min-width: 0; }
.send-title, .send-description { display: block; }
.send-title { font-size: 26px; font-weight: 750; line-height: 1.4; }
.send-description { font-size: 17px; line-height: 1.5; }
.account-links {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin: 12px 0 20px;
}
.page .account-links .btn { padding-inline: 6px; font-size: 18px; }
.help-entry {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  min-height: 52px;
  margin: 14px 0;
  color: #203a50;
  background: #fff;
  border: 1px solid #94a8b7;
  font-size: 18px;
}
@media (max-width: 350px) {
  .account-links { grid-template-columns: 1fr; }
}
</style>
