<template>
  <view class="ad-panel">
    <view class="ad-heading">
      <view>
        <text class="ad-title">首页广告轮播</text>
        <text class="ad-note">最多10张，数字越小越靠前。建议使用宽幅图片，保存后首页生效。</text>
      </view>
      <button class="ad-button" :disabled="busy || !loaded || items.length >= 10" @click="add">
        ＋ 添加广告
      </button>
    </view>
    <view v-if="error" class="ad-error">{{ error }}</view>
    <view v-if="loading" class="ad-empty">正在加载广告…</view>
    <view v-else-if="!items.length" class="ad-empty">
      还没有广告。添加图片并启用后，会显示在用户首页。
    </view>
    <view v-for="(item, index) in items" :key="item.id" class="ad-editor">
      <view class="ad-row">
        <text class="ad-row-title">{{ item.title || `广告 ${index + 1}` }}</text>
        <button class="ad-remove" :disabled="busy" @click="remove(index)">删除</button>
      </view>
      <view class="ad-preview">
        <image v-if="item.imageUrl" :src="resolveAssetUrl(item.imageUrl)" mode="aspectFill" />
        <text v-else>请上传广告图片</text>
      </view>
      <button class="ad-button upload-button" :disabled="busy" @click="upload(item)">
        {{
          uploadingId === item.id
            ? '正在上传…'
            : item.imageUrl
              ? '重新选择图片'
              : '从手机或电脑选择图片'
        }}
      </button>
      <text class="ad-note">支持 PNG、JPG、WebP，每张不超过2MB。</text>
      <view class="ad-fields">
        <view class="ad-field">
          <text>广告标题（可选）</text>
          <input
            v-model="item.title"
            class="ad-input"
            :disabled="busy"
            placeholder="例如：春季寄件服务"
            maxlength="80"
          />
        </view>
        <view class="ad-field">
          <text>排列顺序</text>
          <input
            v-model="item.sortOrder"
            class="ad-input"
            :disabled="busy"
            type="number"
            maxlength="4"
          />
        </view>
        <view class="ad-field ad-wide">
          <text>图片地址（上传后自动填写，也可使用 HTTPS 地址）</text>
          <input
            v-model="item.imageUrl"
            class="ad-input"
            :disabled="busy"
            placeholder="上传图片，或粘贴 https:// 开头的图片地址"
            maxlength="2048"
          />
        </view>
      </view>
      <view class="ad-active">
        <switch
          :checked="item.active"
          :disabled="busy"
          color="#ef6d2c"
          @change="item.active = $event.detail.value"
        />
        <text>{{ item.active ? '启用：保存后在首页展示' : '停用：保存后从首页隐藏' }}</text>
      </view>
    </view>
    <view class="ad-actions">
      <button class="ad-primary" :disabled="busy || !loaded" @click="save">
        {{ saving ? '正在保存…' : '保存全部广告' }}
      </button>
      <button class="ad-button" :disabled="busy" @click="load">重新加载</button>
    </view>
  </view>
</template>
<script setup>
import { ref, computed, onMounted } from 'vue';
import { api, toast, confirmAction, resolveAssetUrl } from '../lib/api.js';

const items = ref([]),
  revision = ref(''),
  loading = ref(false),
  loaded = ref(false),
  saving = ref(false),
  uploadingId = ref(''),
  error = ref('');
const busy = computed(() => loading.value || saving.value || Boolean(uploadingId.value));
const maximumSize = 2 * 1024 * 1024;
async function load() {
  if (busy.value) return;
  loading.value = true;
  error.value = '';
  try {
    const snapshot = await api('/admin/banners?format=versioned');
    items.value = snapshot.items;
    revision.value = snapshot.revision;
    loaded.value = true;
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
function add() {
  if (busy.value || !loaded.value || items.value.length >= 10) return;
  items.value.push({
    id: `ad-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: '',
    imageUrl: '',
    sortOrder: items.value.length,
    active: true,
  });
}
async function remove(index) {
  if (busy.value) return;
  if (await confirmAction('删除广告', '保存后这张广告会从首页移除，确认删除？'))
    items.value.splice(index, 1);
}
async function readImage(path, file) {
  // #ifdef H5
  const blob = file;
  if (!(blob instanceof Blob)) throw new Error('读取图片失败，请重新选择');
  if (blob.size > maximumSize) throw new Error('图片不能超过2MB，请压缩后重试');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('读取图片失败，请重新选择'));
    reader.readAsDataURL(blob);
  });
  // #endif
  // #ifndef H5
  return new Promise((resolve, reject) => {
    uni.getFileSystemManager().readFile({
      filePath: path,
      encoding: 'base64',
      success: (result) => resolve(result.data),
      fail: () => reject(new Error('读取图片失败，请重新选择')),
    });
  });
  // #endif
}
async function upload(item) {
  if (busy.value) return;
  uploadingId.value = item.id;
  error.value = '';
  try {
    const selection = await new Promise((resolve, reject) =>
      uni.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: ['album', 'camera'],
        success: resolve,
        fail: reject,
      }),
    );
    if (!selection.tempFilePaths?.[0]) return;
    if (selection.tempFiles?.[0]?.size > maximumSize)
      throw new Error('图片不能超过2MB，请压缩后重试');
    const base64 = await readImage(selection.tempFilePaths[0], selection.tempFiles?.[0]);
    const result = await api('/admin/banner-images', { method: 'POST', data: { base64 } });
    item.imageUrl = result.imageUrl;
    toast('图片已上传，请保存全部广告');
  } catch (e) {
    if (String(e.errMsg || '').includes('cancel')) return;
    error.value = e.message || '图片上传失败，请重试';
    toast(error.value);
  } finally {
    uploadingId.value = '';
  }
}
async function save() {
  if (busy.value || !loaded.value) return;
  error.value = '';
  const data = items.value.map((item) => ({
    id: item.id,
    title: item.title.trim(),
    imageUrl: item.imageUrl.trim(),
    sortOrder: Number(item.sortOrder),
    active: Boolean(item.active),
  }));
  if (data.some((item) => !item.imageUrl)) return toast('请为每张广告选择图片');
  if (
    data.some(
      (item) => !Number.isInteger(item.sortOrder) || item.sortOrder < 0 || item.sortOrder > 9999,
    )
  )
    return toast('排列顺序请填0到9999的整数');
  saving.value = true;
  try {
    const snapshot = await api('/admin/banners', {
      method: 'PUT',
      data: { revision: revision.value, items: data },
    });
    items.value = snapshot.items;
    revision.value = snapshot.revision;
    toast('广告已保存，首页会同步更新');
  } catch (e) {
    error.value = e.message;
    toast(e.message);
  } finally {
    saving.value = false;
  }
}
onMounted(load);
</script>
<style scoped>
.ad-panel {
  background: #fff;
  border: 1px solid #e6ebf1;
  border-radius: 16px;
  padding: 24px;
}
.ad-heading,
.ad-row,
.ad-active,
.ad-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.ad-title {
  display: block;
  font-size: 20px;
  font-weight: 700;
}
.ad-note {
  display: block;
  color: #6f7f91;
  font-size: 13px;
  line-height: 1.7;
  margin-top: 8px;
}
.ad-button,
.ad-primary,
.ad-remove {
  font-size: 14px;
  padding: 10px 16px;
  border-radius: 9px;
  cursor: pointer;
}
.ad-button {
  background: #f5f7fa;
  color: #233a52;
  border: 1px solid #dfe6ee;
}
.ad-primary {
  background: #ed6c2b;
  color: #fff;
  font-weight: 600;
}
.ad-remove {
  color: #bb4f40;
  background: transparent;
}
.ad-empty {
  padding: 35px 12px;
  text-align: center;
  line-height: 1.8;
  color: #79899b;
}
.ad-error {
  background: #fff1ed;
  border-radius: 9px;
  padding: 12px 16px;
  margin-top: 18px;
  line-height: 1.7;
  color: #a74837;
}
.ad-editor {
  border: 1px solid #e1e7ee;
  border-radius: 12px;
  padding: 20px;
  margin-top: 22px;
}
.ad-row-title {
  font-size: 16px;
  font-weight: 600;
}
.ad-preview {
  height: 140px;
  width: 100%;
  max-width: 620px;
  background: #f0f4f7;
  border-radius: 10px;
  margin: 16px 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #7a8b9b;
}
.ad-preview image {
  height: 100%;
  width: 100%;
}
.upload-button {
  min-width: 200px;
}
.ad-fields {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 18px;
  margin-top: 22px;
}
.ad-field > text {
  display: block;
  font-size: 13px;
  color: #677b90;
  margin-bottom: 9px;
}
.ad-input {
  width: 100%;
  height: 44px;
  background: #f8fafc;
  border: 1px solid #dfe6ee;
  border-radius: 8px;
  padding: 0 12px;
  font-size: 14px;
}
.ad-wide {
  grid-column: 1 / -1;
}
.ad-active {
  justify-content: flex-start;
  margin-top: 20px;
  color: #566e83;
  font-size: 14px;
}
.ad-actions {
  justify-content: flex-start;
  flex-wrap: wrap;
  margin-top: 24px;
}
@media (max-width: 650px) {
  .ad-panel {
    padding: 18px 14px;
  }
  .ad-heading {
    align-items: flex-start;
    flex-direction: column;
  }
  .ad-editor {
    padding: 16px 12px;
  }
  .ad-fields {
    grid-template-columns: 1fr;
  }
  .ad-preview {
    height: 95px;
  }
  .ad-actions > button {
    width: 100%;
  }
}
</style>
