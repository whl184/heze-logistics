<template>
  <view class="page">
    <AppHeader title="常用联系人" />
    <view class="container">
      <view class="page-heading between">
        <view>
          <text class="title">常用联系人</text>
          <text class="subtitle">寄件时可以直接填写已保存的姓名和手机号。</text>
        </view>
        <button v-if="session.user?.role === 'customer'" class="btn btn-primary" @click="startEdit()">
          <Icon name="plus" :size="17" tone="white" />
          新增地址
        </button>
      </view>
      <button v-if="fromShip" class="btn btn-outline" @click="backToShipping">返回寄件</button>
      <view v-if="!session.user || session.user.role !== 'customer'" class="card empty">
        <view>请先登录收寄账号管理地址。</view>
        <button class="btn btn-quiet" @click="loginForAddresses">前往登录</button>
      </view>
      <template v-else>
        <view v-if="error" class="error-banner">{{ error }}</view>
        <view v-if="editing" class="card editor">
          <view class="between">
            <text class="section-title">{{ editingId ? '编辑地址' : '新增地址' }}</text>
            <text class="muted" @click="editing = false">取消 ×</text>
          </view>
          <AddressFields v-model="form" />
          <view class="default-option" @click="form.isDefault = !form.isDefault">
            <view :class="['checkbox', form.isDefault ? 'checked' : '']">
              {{ form.isDefault ? '✓' : '' }}
            </view>
            <text>设为默认寄件地址</text>
          </view>
          <button class="btn btn-primary" :disabled="saving" @click="save">
            {{ saving ? '保存中…' : '保存地址' }}
          </button>
        </view>
        <view class="addresses-grid">
          <view v-for="address in addresses" :key="address.id" class="card address-card">
            <view class="between">
              <view class="address-title">
                <text>{{ address.name }}</text>
                <text>{{ address.phone }}</text>
              </view>
              <text v-if="address.isDefault" class="tag">默认地址</text>
            </view>
            <text class="full-address">{{ addressLine(address) }}</text>
            <view class="address-actions">
              <text v-if="!address.isDefault" class="link" @click="setDefault(address)">
                设为默认
              </text>
              <view class="action-buttons">
                <text @click="startEdit(address)">
                  <Icon name="edit" :size="14" tone="muted" />
                  编辑
                </text>
                <text @click="remove(address)">删除</text>
              </view>
            </view>
          </view>
        </view>
        <view v-if="!loading && !addresses.length" class="card empty">
          <Icon name="address" :size="38" tone="muted" />
          <view>还没有保存地址，点击“新增地址”开始。</view>
        </view>
        <view v-if="loading" class="empty">正在获取地址…</view>
      </template>
    </view>
    <BottomNav active="profile" />
  </view>
</template>
<script setup>
import { ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import AppHeader from '../../components/AppHeader.vue';
import BottomNav from '../../components/BottomNav.vue';
import AddressFields from '../../components/AddressFields.vue';
import Icon from '../../components/Icon.vue';
import { api, session, go, toast, addressLine, confirmAction } from '../../lib/api.js';
const addresses = ref([]),
  fromShip = ref(false),
  loading = ref(false),
  error = ref(''),
  editing = ref(false),
  editingId = ref(''),
  saving = ref(false),
  form = ref({});
async function load() {
  if (session.user?.role !== 'customer') return;
  loading.value = true;
  error.value = '';
  try {
    addresses.value = await api('/addresses');
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
function startEdit(address) {
  if (session.user?.role !== 'customer') return loginForAddresses();
  editingId.value = address?.id || '';
  form.value = address
    ? { ...address }
    : {
        name: '',
        phone: '',
        province: '',
        city: '',
        district: '',
        detail: '',
        isDefault: addresses.value.length === 0,
      };
  editing.value = true;
  uni.pageScrollTo({ scrollTop: 0, duration: 200 });
}
function loginForAddresses() {
  const target = `/pages/addresses/index${fromShip.value ? '?from=ship' : ''}`;
  go(`/pages/profile/index?returnTo=${encodeURIComponent(target)}`);
}
function backToShipping() {
  uni.navigateBack({ fail: () => go('/pages/ship/index') });
}
async function save() {
  saving.value = true;
  try {
    await api(editingId.value ? `/addresses/${editingId.value}` : '/addresses', {
      method: editingId.value ? 'PATCH' : 'POST',
      data: form.value,
    });
    editing.value = false;
    toast('地址已保存');
    await load();
  } catch (e) {
    toast(e.message);
  } finally {
    saving.value = false;
  }
}
async function setDefault(address) {
  try {
    await api(`/addresses/${address.id}`, {
      method: 'PATCH',
      data: { isDefault: true },
    });
    await load();
    toast('已设为默认地址');
  } catch (e) {
    toast(e.message);
  }
}
async function remove(address) {
  if (
    !(await confirmAction(
      '删除地址',
      `确认删除 ${address.name} 的地址？已登记的运单不会受到影响。`,
    ))
  )
    return;
  try {
    await api(`/addresses/${address.id}`, { method: 'DELETE' });
    await load();
  } catch (e) {
    toast(e.message);
  }
}
onLoad((options) => {
  fromShip.value = options.from === 'ship';
});
onShow(load);
</script>
<style scoped>
.addresses-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
}
.address-title {
  display: flex;
  align-items: center;
  gap: 18px;
  font-size: 15px;
  font-weight: 600;
}
.address-title > text:last-child {
  color: #8c9aad;
  font-size: 12px;
  font-weight: 400;
}
.full-address {
  display: block;
  color: #8d9aab;
  font-size: 12px;
  margin: 20px 0;
  line-height: 1.9;
}
.address-actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 17px;
  border-top: 1px solid #edf0f4;
  font-size: 11px;
}
.action-buttons {
  display: flex;
  align-items: center;
  gap: 20px;
  margin-left: auto;
  color: #91a0b2;
}
.action-buttons > text {
  display: flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}
.editor {
  max-width: 760px;
  margin-bottom: 25px;
}
.editor > .between {
  margin-bottom: 25px;
}
.editor > .between > .muted {
  font-size: 12px;
  cursor: pointer;
}
.default-option {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #8d99ab;
  font-size: 12px;
  cursor: pointer;
  margin-bottom: 23px;
}
.checkbox {
  display: flex;
  justify-content: center;
  align-items: center;
  height: 16px;
  width: 16px;
  border-radius: 4px;
  border: 1px solid #cdd6e2;
  font-size: 11px;
}
.checkbox.checked {
  background: #ef792f;
  border-color: #ef792f;
  color: #fff;
}
.editor > .btn {
  min-width: 140px;
}
@media (max-width: 700px) {
  .addresses-grid {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .page-heading .title {
    font-size: 21px;
  }
  .page-heading .subtitle {
    font-size: 10px;
  }
  .page-heading > .btn {
    font-size: 11px;
    padding: 9px 11px;
  }
  .address-title {
    font-size: 14px;
    gap: 12px;
  }
}
</style>
