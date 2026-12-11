<template>
  <view class="card staff-review">
    <view class="between review-header">
      <text class="section-title">工作账号审核</text>
      <button class="btn btn-outline" :disabled="busy" @click="load()">
        {{ loading ? '正在加载…' : '刷新申请' }}
      </button>
    </view>
    <view class="review-filters">
      <button
        v-for="option in filters"
        :key="option.value"
        :class="['btn', status === option.value ? 'btn-primary' : 'btn-outline']"
        :disabled="busy"
        @click="load(1, option.value)"
      >
        {{ option.label }}
      </button>
    </view>
    <text v-if="error" class="error-banner review-error">{{ error }}</text>
    <view v-if="!loading && !error && !applications.length" class="empty">没有符合条件的申请。</view>

    <view v-for="application in applications" :key="application.id" class="application">
      <view class="between review-header">
        <text class="applicant-name">{{ application.name }}</text>
        <text :class="['tag', 'status-' + application.status]">{{ statusLabels[application.status] }}</text>
      </view>
      <view class="application-details">
        <text>{{ application.role === 'station' ? '站点工作人员' : '运输员' }}</text>
        <text v-if="application.stationName">申请站点 {{ application.stationName }}</text>
        <text>账号 {{ application.username }}</text>
        <text>联系电话 {{ application.phone || '未填写' }}</text>
      </view>
      <text class="application-date">提交于 {{ formatDate(application.createdAt) }}</text>
      <text v-if="application.reviewedAt" class="application-date">审核于 {{ formatDate(application.reviewedAt) }}</text>
      <text v-if="application.reason" class="application-reason">退回原因 {{ application.reason }}</text>

      <template v-if="application.status === 'pending'">
        <view v-if="rejecting === application.id" class="reject-form">
          <text class="field-label">退回原因（申请人可见）</text>
          <textarea
            v-model="reason"
            class="textarea"
            placeholder="说明需要补充或核对的内容"
            :maxlength="300"
            :disabled="busy"
          />
          <view class="review-actions">
            <button class="btn btn-primary" :disabled="busy || !reason.trim()" @click="review(application, 'rejected')">
              确认退回
            </button>
            <button class="btn btn-outline" :disabled="busy" @click="rejecting = ''">取消退回</button>
          </view>
        </view>
        <view v-else class="review-actions">
          <button class="btn btn-primary" :disabled="busy" @click="review(application, 'approved')">
            {{ reviewing === application.id ? '正在审核…' : '同意申请' }}
          </button>
          <button class="btn btn-outline" :disabled="busy" @click="openRejection(application)">
            退回申请
          </button>
        </view>
        <text v-if="reviewError.id === application.id" class="error-banner review-error">{{ reviewError.message }}</text>
      </template>
    </view>

    <view v-if="total > 0" class="between review-header review-pagination">
      <text>{{ total }} 条 · 第 {{ page }} / {{ pageCount }} 页</text>
      <view class="review-actions">
        <button class="btn btn-outline" :disabled="busy || page <= 1" @click="load(page - 1)">上一页</button>
        <button class="btn btn-outline" :disabled="busy || page >= pageCount" @click="load(page + 1)">下一页</button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { api, confirmAction, formatDate, toast } from '../lib/api.js';

const emit = defineEmits(['pending-count', 'reviewed']);
const endpoint = '/admin/staff-applications';
const statusLabels = { pending: '待审核', approved: '已同意', rejected: '已退回' };
const filters = [
  ...Object.entries(statusLabels).map(([value, label]) => ({ value, label })),
  { value: 'all', label: '全部' },
];
const status = ref('pending');
const applications = ref([]);
const page = ref(1);
const total = ref(0);
const pageSize = ref(20);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)));
const error = ref('');
const loading = ref(false);
const reviewing = ref('');
const busy = computed(() => loading.value || Boolean(reviewing.value));
const rejecting = ref('');
const reason = ref('');
const reviewError = ref({});

async function load(targetPage = page.value, targetStatus = status.value) {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    const requestPage = (number) => api(`${endpoint}?status=${targetStatus}&page=${number}`);
    let result = await requestPage(targetPage);
    const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
    if (targetPage > lastPage) result = await requestPage(lastPage);
    applications.value = result.items;
    status.value = targetStatus;
    page.value = result.page;
    total.value = result.total;
    pageSize.value = result.pageSize;
    if (targetStatus === 'pending') emit('pending-count', result.total);
    else await refreshPendingCount();
    if (!applications.value.some((item) => item.id === rejecting.value && item.status === 'pending'))
      rejecting.value = '';
  } catch (e) {
    error.value = e.message || '申请列表加载失败，请刷新重试。';
  } finally {
    loading.value = false;
  }
}

async function refreshPendingCount() {
  try {
    const pending = await api(`${endpoint}?status=pending&page=1`);
    emit('pending-count', pending.total);
  } catch {
    emit('pending-count', null);
  }
}

function openRejection(application) {
  reviewError.value = {};
  reason.value = '';
  rejecting.value = application.id;
}

async function review(application, decision) {
  if (loading.value || reviewing.value) return;
  const rejected = decision === 'rejected';
  if (rejected && !reason.value.trim()) return;
  reviewError.value = {};
  reviewing.value = application.id;
  try {
    if (!rejected && !(await confirmAction('同意工作账号申请', `确认开通 ${application.name}（${application.username}）的工作账号？`)))
      return;
    await api(`${endpoint}/${encodeURIComponent(application.id)}/review`, {
      method: 'POST',
      data: { decision, revision: application.revision, ...(rejected ? { reason: reason.value.trim() } : {}) },
    });
    rejecting.value = '';
    toast(rejected ? '申请已退回' : '申请已同意');
    emit('reviewed', decision);
    await load();
  } catch (e) {
    if (e.status === 409) {
      await load();
      if (!error.value) error.value = e.message || '申请已更新，请查看当前状态。';
    } else {
      reviewError.value = { id: application.id, message: e.message || '审核未提交，请重试。' };
    }
  } finally {
    reviewing.value = '';
  }
}

onMounted(() => load());
</script>

<style scoped>
.staff-review {
  color: #233447;
}
.review-header {
  flex-wrap: wrap;
  gap: 8px 12px;
}
.review-filters,
.review-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.review-filters {
  margin: 12px 0;
}
.staff-review .btn {
  min-height: 44px;
  font-size: 14px;
  text-align: center;
}
.application {
  display: grid;
  gap: 8px;
  border-top: 1px solid #e5eaf0;
  padding: 16px 0;
  overflow-wrap: anywhere;
}
.applicant-name {
  font-size: 17px;
  font-weight: 700;
}
.application-details {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 6px 12px;
  font-size: 15px;
}
.application-date {
  color: #5f6e80;
  font-size: 13px;
}
.status-approved {
  color: #21654c;
  background: #e8f4ef;
}
.status-rejected {
  color: #93381f;
  background: #fff0eb;
}
.application-reason,
.reject-form {
  background: #f5f7fa;
  padding: 12px;
  border-radius: 8px;
}
.reject-form .textarea {
  display: block;
  width: 100%;
  margin-bottom: 8px;
  background: #fff;
}
.review-error {
  display: block;
}
.review-pagination {
  margin-top: 8px;
}
</style>
