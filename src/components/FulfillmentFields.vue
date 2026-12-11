<template>
  <view v-if="order?.status === 'pending_pickup' && order.weighingRequired" class="fulfillment-fields">
    <label>
      <text>站点实称重量（公斤）</text>
      <input type="digit" :value="modelValue.actualWeight" placeholder="输入电子秤显示的重量" @input="set('actualWeight', $event.detail.value || undefined)" />
    </label>
    <text class="field-hint">
      {{ order.legacyPricing ? '本单为历史运单，提交后按系统升级时的运价更新到付金额。' : '提交后会按登记时的运价更新到付金额。' }}
    </text>
  </view>
  <view v-else-if="order?.status === 'delivering'" class="fulfillment-fields">
    <template v-if="order.pickupVerificationRequired">
      <text class="field-title">取件核验</text>
      <view class="field-options">
        <button :class="{ active: verification === 'code' }" @click="chooseVerification('code')">取件码</button>
        <button :class="{ active: verification === 'manual' }" @click="chooseVerification('manual')">人工核验</button>
      </view>
      <input
        v-if="verification === 'code'" :type="digitStringType" inputmode="numeric" maxlength="6"
        :value="modelValue.pickupCode" placeholder="请看收件人出示的6位取件码"
        @input="set('pickupCode', $event.detail.value || undefined)"
      />
      <template v-else>
        <text class="field-hint">请当面核对领件人身份并记录实际核对的凭证。勿填写身份证号码。</text>
        <input maxlength="30" :value="modelValue.manualVerification?.receiverName" placeholder="实际领件人姓名" @input="setManual('receiverName', $event.detail.value)" />
        <input :type="digitStringType" inputmode="numeric" maxlength="4" :value="modelValue.manualVerification?.phoneLast4" placeholder="请领件人告知收件手机号后4位" @input="setManual('phoneLast4', $event.detail.value)" />
        <textarea maxlength="160" :value="modelValue.manualVerification?.note" placeholder="填写核验依据，例如证件姓名一致或寄件人确认代领" @input="setManual('note', $event.detail.value)" />
      </template>
    </template>
    <template v-if="order.paymentMethod === 'cod'">
      <text class="field-title">到付实收 ¥{{ formatMoney(order.amountCents) }}</text>
      <text>选择实际收款方式</text>
      <view class="field-options">
        <button v-for="channel in channels" :key="channel.id"
          :class="{ active: modelValue.paymentChannel === channel.id }"
          @click="set('paymentChannel', channel.id)">{{ channel.label }}</button>
      </view>
      <input maxlength="80" :value="modelValue.paymentReference" placeholder="线下交易号或收据号（选填）" @input="set('paymentReference', $event.detail.value)" />
      <view class="field-options">
        <button :class="{ active: modelValue.codCollected }" @click="set('codCollected', !modelValue.codCollected)">
          {{ modelValue.codCollected ? '✓ 已确认收款' : '确认已收到运费' }}
        </button>
      </view>
    </template>
  </view>
</template>

<script setup>
import { digitStringType } from '../lib/inputs.js';
import { ref, watch } from 'vue';
import { formatMoney } from '../lib/api.js';

const props = defineProps({ order: Object, modelValue: { type: Object, default: () => ({}) } });
const emit = defineEmits(['update:modelValue']);
const verification = ref('code');
const channels = [
  { id: 'cash', label: '现金' },
  { id: 'wechat_offline', label: '线下微信' },
  { id: 'alipay_offline', label: '线下支付宝' },
  { id: 'other', label: '其他线下方式' },
];

function set(key, value) {
  emit('update:modelValue', { ...props.modelValue, [key]: value });
}
function chooseVerification(mode) {
  if (verification.value === mode) return;
  verification.value = mode;
  emit('update:modelValue', { ...props.modelValue, pickupCode: undefined, manualVerification: undefined });
}
function setManual(key, value) {
  set('manualVerification', { ...props.modelValue.manualVerification, [key]: value });
}
watch(() => [props.order?.id, props.order?.status], () => { verification.value = 'code'; });
</script>

<style scoped>
.fulfillment-fields { display: grid; gap: 8px; margin: 12px 0; color: #172d47; font-size: 15px; }
.field-title, label > text { display: block; font-weight: 700; }
.field-hint { color: #536b82; font-size: 14px; }
input, textarea { width: 100%; min-height: 42px; border: 1px solid #c9d6e3; border-radius: 8px; padding: 8px 10px; box-sizing: border-box; background: #fff; }
textarea { height: 70px; }
.field-options { display: flex; flex-wrap: wrap; gap: 8px; }
.field-options button { min-height: 42px; margin: 0; border: 1px solid #c9d6e3; border-radius: 8px; color: #172d47; background: #fff; font-size: 15px; }
.field-options .active { border-color: #135690; color: #0a4e88; background: #e9f4ff; }
</style>
