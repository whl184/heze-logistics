<template>
  <view class="card accounts">
    <text class="section-title">站点工作账号</text>
    <text>站点人员只可办理所属站点的运单。</text>
    <text v-if="error" class="error-banner">{{ error }}</text>
    <button class="btn btn-outline" @click="reload">刷新账号列表</button>
    <view v-for="user in accounts" :key="user.id" class="staff-row">
      <text>
        {{ user.name }} · {{ user.username }} · {{ stationName(user.stationId) }} ·
        {{ user.enabled ? '在岗' : '已停用' }}
      </text>
      <button class="btn btn-quiet" @click="edit(user)">管理</button>
    </view>
    <text class="section-title">{{ editing ? '管理账号' : '新增站点账号' }}</text>
    <input
      v-if="!editing"
      v-model="form.name"
      class="input"
      placeholder="工作人员姓名"
      maxlength="30"
    />
    <input
      v-if="!editing"
      v-model="form.username"
      class="input"
      placeholder="工作账号（字母、数字、短横线或下划线）"
      maxlength="40"
    />
    <picker
      :range="available"
      range-key="name"
      @change="form.stationId = available[Number($event.detail.value)].id"
    >
      <view class="input">
        {{ form.stationId ? stationName(form.stationId) : '选择所属自营站点' }} ⌄
      </view>
    </picker>
    <input
      v-model="form.password"
      class="input"
      password
      :placeholder="editing ? '重设密码时填写，至少12位' : '登录密码，至少12位'"
      maxlength="128"
    />
    <view v-if="editing" class="staff-row">
      <text>允许登录</text>
      <switch :checked="form.enabled" @change="form.enabled = $event.detail.value" />
    </view>
    <button class="btn btn-primary" :disabled="busy" @click="save">
      {{ editing ? '保存账号设置' : '创建站点账号' }}
    </button>
    <button v-if="editing" class="btn btn-quiet" @click="clear">取消编辑</button>
  </view>
</template>
<script setup>
import { computed, onMounted, ref } from 'vue';
import { api, confirmAction, toast } from '../lib/api.js';
const props = defineProps({ stations: { type: Array, required: true } });
const available = computed(() => props.stations.filter((s) => !s.directoryOnly));
const stationName = (id) => props.stations.find((s) => s.id === id)?.name || '原站点已移除';
const fresh = () => ({ name: '', username: '', password: '', stationId: '', enabled: true });
const accounts = ref([]),
  editing = ref(''),
  form = ref(fresh()),
  busy = ref(false),
  error = ref('');
async function reload() {
  try {
    accounts.value = await api('/admin/station-accounts');
    error.value = '';
  } catch (e) {
    error.value = e.message;
  }
}
function edit(user) {
  editing.value = user.id;
  form.value = { ...user, password: '', enabled: Boolean(user.enabled) };
}
function clear() {
  editing.value = '';
  form.value = fresh();
}
async function save() {
  if (busy.value) return;
  const data = form.value;
  if (!data.stationId || (!editing.value && (!data.name.trim() || !data.username.trim())))
    return toast('请填写姓名、账号并选择站点');
  if ((!editing.value || data.password) && data.password.length < 12) return toast('密码至少12位');
  busy.value = true;
  try {
    const path = '/admin/station-accounts';
    if (editing.value) {
      if (!(await confirmAction('保存站点账号', '修改后该账号需要重新登录。'))) return;
      await api(path + '/' + editing.value, {
        method: 'PATCH',
        data: {
          enabled: data.enabled,
          stationId: data.stationId,
          password: data.password || undefined,
        },
      });
    } else
      await api(path, {
        method: 'POST',
        data: {
          name: data.name,
          username: data.username,
          password: data.password,
          stationId: data.stationId,
        },
      });
    clear();
    await reload();
    toast('站点账号已保存');
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
onMounted(reload);
</script>
<style scoped>
.accounts {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 18px;
  padding: 18px;
}
.accounts button {
  margin: 0;
}
.staff-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid #e3e8ee;
  padding: 8px 0;
}
</style>
