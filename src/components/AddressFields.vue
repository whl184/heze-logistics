<template>
  <view>
    <view class="fields-grid">
      <view class="field">
        <text class="field-label">姓名</text>
        <input
          class="input"
          :value="modelValue.name"
          placeholder="真实姓名"
          maxlength="30"
          @input="update('name', $event.detail.value)"
        />
      </view>
      <view class="field">
        <text class="field-label">手机号</text>
        <input
          class="input"
          :type="digitStringType"
          inputmode="numeric"
          :value="modelValue.phone"
          placeholder="11 位手机号"
          maxlength="11"
          @input="update('phone', $event.detail.value)"
        />
      </view>
    </view>
    <view class="region-grid">
      <view class="field">
        <text class="field-label">省 / 直辖市</text>
        <input
          class="input"
          :value="modelValue.province"
          placeholder="如：山东省"
          maxlength="30"
          @input="update('province', $event.detail.value)"
        />
      </view>
      <view class="field">
        <text class="field-label">城市</text>
        <input
          class="input"
          :value="modelValue.city"
          placeholder="如：菏泽市"
          maxlength="30"
          @input="update('city', $event.detail.value)"
        />
      </view>
      <view class="field">
        <text class="field-label">区 / 县</text>
        <input
          class="input"
          :value="modelValue.district"
          placeholder="如：牡丹区"
          maxlength="30"
          @input="update('district', $event.detail.value)"
        />
      </view>
    </view>
    <view class="field">
      <text class="field-label">详细地址</text>
      <input
        class="input"
        :value="modelValue.detail"
        placeholder="街道、门牌号等（请勿重复填写省市区）"
        maxlength="150"
        @input="update('detail', $event.detail.value)"
      />
    </view>
  </view>
</template>
<script setup>
import { digitStringType } from '../lib/inputs.js';
const props = defineProps({ modelValue: { type: Object, required: true } });
const emit = defineEmits(['update:modelValue']);
function update(key, value) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
</script>
<style scoped>
.fields-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.region-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 12px;
}
@media (max-width: 420px) {
  .region-grid {
    gap: 7px;
  }
  .input {
    padding: 0 9px;
    font-size: 12px;
  }
}
</style>
