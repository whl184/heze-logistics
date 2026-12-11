<template>
  <view class="staff-entrances">
    <view class="staff-heading">
      <text>工作人员</text>
      <button class="btn btn-quiet admin-entry" @click="go('/pages/admin/index')">管理员登录</button>
    </view>
    <view class="staff-roles">
      <button class="btn btn-outline" @click="go('/pages/courier/index')">
        <text>运输员</text>
        <text class="action">{{ session.user?.role === 'courier' ? '进入工作台' : '注册 / 登录' }}</text>
      </button>
      <button class="btn btn-outline" @click="go('/pages/station/index')">
        <text>站点人员</text>
        <text class="action">{{ session.user?.role === 'station' ? '进入工作台' : '注册 / 登录' }}</text>
      </button>
    </view>
  </view>
</template>
<script setup>
import { go, session } from '../lib/api.js';
</script>
<style scoped>
.staff-entrances {
  margin: 16px 0;
}
.staff-heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 20px;
  font-weight: 700;
}
.admin-entry {
  min-height: 48px;
  padding: 6px 10px;
  font-size: 17px;
}
.staff-roles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.staff-roles .btn {
  min-width: 0;
  min-height: 64px;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  font-size: 20px;
  line-height: 1.4;
  text-align: center;
  background: #fff;
}
.action {
  font-size: 16px;
  color: #42536a;
}
</style>
