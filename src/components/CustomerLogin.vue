<template>
  <view class="account-form">
    <text class="section-title">{{ registering ? '注册收寄账号' : '收寄账号登录' }}</text>
    <view class="field">
      <text class="field-label">账号</text>
      <input v-model="username" class="input" placeholder="4至32位字母、数字或下划线" maxlength="32" />
    </view>
    <view class="field">
      <text class="field-label">密码</text>
      <input v-model="password" class="input" password placeholder="至少10位" maxlength="128" @confirm="submit" />
    </view>
    <text v-if="error" class="error-banner">{{ error }}</text>
    <button class="btn btn-primary" :disabled="busy" @click="submit">{{ registering ? '注册并登录' : '登录' }}</button>
    <button class="btn btn-quiet" :disabled="busy" @click="toggle">{{ registering ? '已有账号，去登录' : '首次使用，注册账号' }}</button>
  </view>
</template>
<script setup>
import { ref } from 'vue';
import { api, assignSession } from '../lib/api.js';
const props = defineProps({ consent: Boolean });
const emit = defineEmits(['ready']);
const username = ref(''), password = ref(''), registering = ref(false), busy = ref(false), error = ref('');
function toggle() {
  registering.value = !registering.value;
  error.value = '';
}
async function submit() {
  if (busy.value) return;
  if (!props.consent) { error.value = '请先勾选隐私政策和服务协议'; return; }
  if (!/^[a-zA-Z0-9_]{4,32}$/.test(username.value.trim())) { error.value = '请输入4至32位字母、数字或下划线的账号'; return; }
  if (password.value.length < 10) { error.value = '密码至少10位'; return; }
  busy.value = true;
  error.value = '';
  try {
    const endpoint = registering.value ? 'register' : 'login';
    const result = await api('/auth/customer/' + endpoint, {
      method: 'POST', data: { username: username.value.trim(), password: password.value },
    });
    password.value = '';
    assignSession(result.token, result.user);
    emit('ready');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>
<style scoped>
.account-form { width: 100%; text-align: left; }
.account-form .section-title { display: block; margin-bottom: 16px; }
.account-form .field { margin-bottom: 16px; }
.account-form .btn { width: 100%; margin-top: 10px; }
</style>
