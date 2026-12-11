<template>
  <view class="ad-banner">
    <swiper
      v-if="banners.length"
      class="ad-swiper"
      :autoplay="true"
      :interval="5000"
      :duration="400"
      :circular="true"
      :indicator-dots="true"
      indicator-color="rgba(255, 255, 255, 0.5)"
      indicator-active-color="#ffffff"
    >
      <swiper-item v-for="banner in banners" :key="banner.id">
        <view class="ad-slide">
          <image
            v-if="!failedImages[banner.id]"
            class="ad-image"
            :src="resolveAssetUrl(banner.imageUrl)"
            :alt="banner.title"
            mode="aspectFill"
            @error="imageFailed(banner.id)"
          />
          <view v-else class="image-fallback"><text>村镇寄递 · 便民服务</text></view>
          <view class="ad-caption">
            <text class="ad-badge">广告</text>
            <text class="ad-title">{{ banner.title }}</text>
          </view>
        </view>
      </swiper-item>
    </swiper>
    <view v-else class="ad-placeholder" @click="go('/pages/profile/index?staff=1')">
      <text class="placeholder-badge">广告</text>
      <text class="placeholder-title">广告位招租</text>
      <text class="placeholder-note">联系工作人员</text>
    </view>
  </view>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { api, go, resolveAssetUrl } from '../lib/api.js';

const banners = ref([]);
const failedImages = ref({});
let loading = false;

function imageFailed(id) {
  failedImages.value = { ...failedImages.value, [id]: true };
}

async function refresh() {
  if (loading) return;
  loading = true;
  try {
    const rows = await api('/banners');
    const next = Array.isArray(rows)
      ? rows
          .filter((item) => item?.active && resolveAssetUrl(item.imageUrl))
          .sort((first, second) => first.sortOrder - second.sortOrder)
      : [];
    if (JSON.stringify(next) !== JSON.stringify(banners.value)) {
      failedImages.value = {};
      banners.value = next;
    }
  } catch {
    // Keep the last successful result while a connection is unavailable.
  } finally {
    loading = false;
  }
}
defineExpose({ refresh });
onMounted(refresh);
</script>

<style scoped>
.ad-banner {
  height: 120px;
  margin-bottom: 18px;
  overflow: hidden;
  border-radius: 12px;
  background: #eaf0f5;
}
.ad-swiper,
.ad-slide,
.ad-image,
.image-fallback,
.ad-placeholder {
  width: 100%;
  height: 100%;
}
.ad-slide {
  position: relative;
}
.ad-image {
  display: block;
}
.image-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  color: #53697b;
  background: #eaf0f5;
  font-size: 18px;
}
.ad-caption {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 18px 12px 21px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.72));
  color: #fff;
}
.ad-badge,
.placeholder-badge {
  flex-shrink: 0;
  font-size: 12px;
  line-height: 1.5;
  padding: 1px 5px;
  border: 1px solid currentColor;
  border-radius: 3px;
}
.ad-title {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 16px;
  line-height: 1.5;
}
.ad-placeholder {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 14px;
  padding: 16px;
  color: #425d72;
  border: 1px solid #dae4ec;
  border-radius: 12px;
  background: linear-gradient(110deg, #e7eff5, #f4f7fa);
}
.placeholder-title {
  font-size: 21px;
  font-weight: 600;
}
.placeholder-note {
  font-size: 16px;
}
@media (max-width: 700px) {
  .ad-banner {
    height: 88px;
  }
  .ad-placeholder {
    gap: 10px;
    padding: 12px;
  }
  .placeholder-title {
    font-size: 18px;
  }
  .placeholder-note {
    font-size: 14px;
  }
}
@media (max-width: 360px) {
  .ad-placeholder {
    gap: 7px;
    padding: 10px;
  }
  .placeholder-title {
    font-size: 17px;
  }
  .placeholder-note {
    font-size: 13px;
  }
}
</style>
