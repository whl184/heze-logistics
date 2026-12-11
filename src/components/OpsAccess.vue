<template>
  <view class="access-card">
    <view class="access-mark">
      <Icon :name="role === 'admin' ? 'shield' : 'truck'" :size="30" />
    </view>
    <text class="access-title">{{ workspaceTitles[role] }}</text>
    <text class="access-copy">
      {{
        role === 'admin'
          ? '管理运单、分配运输任务、处理售后与维护运价。'
          : role === 'station' ? '核对本站包裹，办理交件、交接和领取。' : '查看分配给你的运输任务，更新运输进度并完成签收。'
      }}
    </text>
    <view v-if="session.user && session.user.role !== role" class="access-note">
      当前是{{ roleNames[session.user.role] || '其他' }}账号，请切换到{{
        roleNames[role]
      }}账号后继续。
    </view>
    <view v-if="staffAccess" class="access-tabs">
      <button
        v-for="item in modes"
        :key="item.id"
        :class="['access-tab', { selected: mode === item.id }]"
        :disabled="busy"
        @click="selectMode(item.id)"
      >
        {{ item.label }}
      </button>
    </view>
    <view v-if="error" class="access-error" role="alert">{{ error }}</view>
    <view v-if="loadingConfig" class="access-note">正在连接服务…</view>
    <view v-if="mode === 'apply'" class="access-note">
      申请{{ roleNames[role] }}账号，管理员审核通过后即可登录。
    </view>
    <view class="access-field">
      <text>工作账号</text>
      <input
        v-model="username"
        class="access-input"
        :placeholder="mode === 'apply' ? '3 至 40 位字母、数字、横线或下划线' : '请输入工作账号'"
        :disabled="busy || (mode === 'apply' && editingApplication)"
        :maxlength="mode === 'apply' ? 40 : 80"
      />
    </view>
    <view class="access-field">
      <text>{{ mode === 'apply' && !editingApplication ? '设置密码' : '工作账号密码' }}</text>
      <input
        v-model="password"
        class="access-input"
        :placeholder="mode === 'apply' && !editingApplication ? '至少 12 位' : '请输入密码'"
        password
        :disabled="busy"
        maxlength="128"
        @confirm="submitCurrent"
      />
    </view>
    <template v-if="mode === 'apply'">
      <view class="access-field">
        <text>姓名</text>
        <input v-model="form.name" class="access-input" placeholder="请输入你的姓名" :disabled="busy" maxlength="30" />
      </view>
      <view class="access-field">
        <text>手机号</text>
        <input
          v-model="form.phone"
          class="access-input"
          :type="digitStringType"
          inputmode="numeric"
          placeholder="请输入 11 位手机号"
          :disabled="busy"
          maxlength="11"
        />
      </view>
      <view v-if="role === 'station'" class="access-field">
        <text>申请加入的自营网点</text>
        <picker
          :range="stations"
          range-key="name"
          :value="selectedStationIndex"
          :disabled="busy || loadingStations || !stations.length"
          @change="form.stationId = stations[Number($event.detail.value)]?.id || ''"
        >
          <view class="access-input station-picker">
            <text>{{ selectedStation?.name || (loadingStations ? '正在查找网点…' : '请选择网点') }}</text>
            <text aria-hidden="true">⌄</text>
          </view>
        </picker>
        <text v-if="stationsError" class="station-note">{{ stationsError }}</text>
        <text v-else-if="stationsLoaded && !stations.length" class="station-note">暂时没有开放申请的自营网点。</text>
        <button
          v-if="stationsError || (stationsLoaded && !stations.length)"
          class="access-button"
          :disabled="busy || loadingStations"
          @click="loadStations(true)"
        >
          重新查找网点
        </button>
      </view>
    </template>
    <button
      class="access-button primary"
      :disabled="busy || (mode === 'apply' && role === 'station' && !selectedStation)"
      @click="submitCurrent"
    >
      {{ busy ? '正在处理…' : actionLabel }}
    </button>
    <view v-if="mode === 'status' && application" class="application-card" aria-live="polite">
      <text class="application-status">{{ applicationLabels[application.status] }}</text>
      <text class="application-detail">{{ application.name }} · {{ application.username }}</text>
      <text v-if="application.stationName" class="application-detail">申请网点 {{ application.stationName }}</text>
      <text v-if="application.status === 'pending'" class="application-detail">请等待管理员审核，可回来查询进度。</text>
      <text v-if="application.reason" class="application-detail">审核意见 {{ application.reason }}</text>
      <button
        v-if="application.status === 'approved'"
        class="access-button"
        :disabled="busy"
        @click="selectMode('login')"
      >
        登录已通过审核的账号
      </button>
      <button
        v-if="application.status === 'rejected'"
        class="access-button"
        :disabled="busy"
        @click="editApplication"
      >
        修改后重新提交
      </button>
    </view>
    <button v-if="error && !session.config" class="access-button" @click="loadConfig">
      重新连接服务
    </button>
    <button class="back-button" @click="go('/pages/index/index')">返回用户首页</button>
  </view>
</template>

<script setup>
import { computed, reactive, ref, watch, onMounted } from 'vue';
import Icon from './Icon.vue';
import { digitStringType } from '../lib/inputs.js';
import { api, session, assignSession, go } from '../lib/api.js';

const props = defineProps({ role: { type: String, required: true } });
const emit = defineEmits(['ready']);
const username = ref('');
const password = ref('');
const mode = ref('login');
const busy = ref(false);
const loadingConfig = ref(false);
const error = ref('');
const form = reactive({ name: '', phone: '', stationId: '' });
const application = ref(null);
const editingApplication = ref(false);
const stations = ref([]);
const loadingStations = ref(false);
const stationsLoaded = ref(false);
const stationsError = ref('');
const staffAccess = computed(() => session.config?.demoMode === false && ['courier', 'station'].includes(props.role));
const selectedStation = computed(() => stations.value.find((station) => station.id === form.stationId));
const selectedStationIndex = computed(() =>
  Math.max(0, stations.value.findIndex((station) => station.id === form.stationId)),
);
const actionLabel = computed(() => {
  if (mode.value === 'apply') return editingApplication.value ? '重新提交申请' : '提交申请';
  if (mode.value === 'status') return application.value ? '刷新进度' : '查询申请进度';
  return '登录工作台';
});
const modes = [
  { id: 'login', label: '登录' },
  { id: 'apply', label: '注册申请' },
  { id: 'status', label: '查进度' },
];
const applicationLabels = { pending: '等待审核', approved: '审核通过', rejected: '申请未通过' };
const roleNames = { admin: '管理员', courier: '运输员', customer: '用户', station: '站点工作人员' };
const workspaceTitles = { admin: '运营管理后台', courier: '运输员工作台', station: '站点工作台' };
watch([username, password], () => { application.value = null; });
watch(username, () => {
  if (mode.value !== 'apply') editingApplication.value = false;
});

async function loadConfig() {
  loadingConfig.value = true;
  error.value = '';
  try {
    session.config = await api('/config');
  } catch (err) {
    error.value = err.message || '服务连接失败，请检查后端是否启动。';
  } finally {
    loadingConfig.value = false;
  }
}

function selectMode(next) {
  if (busy.value || !staffAccess.value) return;
  mode.value = next;
  error.value = '';
  if (next === 'apply' && props.role === 'station') loadStations();
}

async function loadStations(refresh = false) {
  if (loadingStations.value || (!refresh && stationsLoaded.value && stations.value.length)) return;
  loadingStations.value = true;
  stationsError.value = '';
  try {
    const result = await api('/stations');
    stations.value = result.filter((station) => !station.directoryOnly);
    stationsLoaded.value = true;
  } catch (err) {
    stationsError.value = err.message || '网点加载失败，请重试。';
  } finally {
    loadingStations.value = false;
  }
}

function editApplication() {
  if (busy.value || application.value?.status !== 'rejected') return;
  const previous = application.value;
  Object.assign(form, { name: previous.name, phone: previous.phone, stationId: previous.stationId || '' });
  editingApplication.value = true;
  selectMode('apply');
}

function credentials() {
  const account = username.value.trim();
  if (!account || !password.value) throw new Error('请输入工作账号和密码。');
  return { username: account, password: password.value };
}

function verifyRole(actualRole) {
  if (actualRole !== props.role)
    throw new Error(`该账号不属于${roleNames[props.role]}工作台，请使用对应入口。`);
}

async function accountLogin(data) {
  const result = await api('/auth/login', { method: 'POST', data });
  verifyRole(result.user.role);
  assignSession(result.token, result.user);
  password.value = '';
  emit('ready');
}

async function submitApplication(data) {
  if (!/^[a-z0-9_-]{3,40}$/i.test(data.username))
    throw new Error('工作账号需为 3 至 40 位字母、数字、横线或下划线。');
  if (data.password.length < 12) throw new Error('密码至少需要 12 位。');
  const name = form.name.trim();
  const phone = form.phone.trim();
  if (!name) throw new Error('请输入姓名。');
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请输入有效的 11 位手机号。');
  if (props.role === 'station' && !selectedStation.value) throw new Error('请选择自营网点。');
  const result = await api('/auth/staff-applications', {
    method: 'POST',
    data: { ...data, role: props.role, name, phone, ...(props.role === 'station' ? { stationId: form.stationId } : {}) },
  });
  application.value = result;
  editingApplication.value = false;
  mode.value = 'status';
}

async function lookupApplication(data) {
  const result = await api('/auth/staff-applications/status', { method: 'POST', data });
  verifyRole(result.role);
  application.value = result;
}

async function submitCurrent() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const data = credentials();
    if (mode.value === 'apply') await submitApplication(data);
    else if (mode.value === 'status') await lookupApplication(data);
    else await accountLogin(data);
  } catch (err) {
    if (err.code === 'STAFF_APPLICATION_STATION_INVALID') await loadStations(true);
    error.value = err.message || '操作失败，请重试。';
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  if (!session.config) loadConfig();
});
</script>

<style scoped>
.access-card {
  width: 100%;
  max-width: 460px;
  margin: 56px auto;
  padding: 36px;
  box-sizing: border-box;
  background: #fff;
  border: 1px solid #e9edf2;
  border-radius: 24px;
  box-shadow: 0 12px 36px rgba(23, 45, 71, 0.04);
}
.access-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 60px;
  border-radius: 18px;
  background: #fff1e8;
  margin-bottom: 22px;
}
.access-title {
  display: block;
  font-size: 28px;
  color: #172d47;
  font-weight: 750;
  margin: 10px 0;
}
.access-copy {
  display: block;
  font-size: 16px;
  line-height: 1.8;
  color: #526279;
  margin-bottom: 24px;
}
.access-note,
.access-error {
  padding: 12px 14px;
  background: #f5f7fa;
  border-radius: 10px;
  font-size: 15px;
  line-height: 1.7;
  margin: 16px 0;
  color: #62758b;
}
.access-error {
  background: #fff0ef;
  color: #bf3e35;
}
.access-field {
  margin-top: 18px;
  font-size: 16px;
  color: #526279;
}
.access-input {
  display: block;
  margin-top: 9px;
  border: 1px solid #e3e8ee;
  background: #fbfcfd;
  border-radius: 10px;
  height: 50px;
  min-height: 50px;
  padding: 0 14px;
  font-size: 16px;
  box-sizing: border-box;
}
.access-button {
  margin: 20px 0 0;
  padding: 0 16px;
  min-height: 50px;
  line-height: 50px;
  background: #f3f5f8;
  color: #172d47;
  border: 0;
  border-radius: 10px;
  font-size: 16px;
  font-weight: 650;
}
.access-button::after,
.back-button::after {
  border: 0;
}
.access-button.primary {
  background: #f46a23;
  color: #fff;
}
.access-button[disabled] {
  opacity: 0.55;
}
.back-button {
  padding: 6px;
  margin: 18px 0 0;
  background: none;
  color: #8a96a5;
  font-size: 13px;
}
.access-tabs {
  display: flex;
  gap: 6px;
}
.access-tab {
  flex: 1;
  padding: 6px 2px;
  min-height: 48px;
  font-size: 15px;
  background: #f1f4f7;
  color: #364a61;
}
.access-tab.selected {
  background: #ffede0;
  color: #893c15;
  font-weight: 700;
}
.station-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.station-note,
.application-detail,
.application-status {
  display: block;
  margin-top: 6px;
  line-height: 1.55;
}
.application-card {
  border: 1px solid #dce5ee;
  border-radius: 14px;
  background: #f5f8fc;
  padding: 13px;
  margin-top: 18px;
  font-size: 16px;
}
.application-status {
  font-size: 19px;
  font-weight: 700;
  color: #172d47;
}
@media (max-width: 600px) {
  .access-card {
    margin: 26px auto;
    padding: 26px;
    max-width: 100%;
  }
  .access-title {
    font-size: 25px;
  }
}
</style>
