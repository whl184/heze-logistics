<template>
  <view v-if="districts.length" class="area-picker">
    <button class="area-toggle" @click="expanded = !expanded">
      {{ expanded ? '收起乡镇选择' : '不会输入？选乡镇' }}
    </button>
    <view v-if="expanded" class="area-panel">
      <view class="area-field">
        <text>先选区县</text>
        <picker :range="districtOptions" :value="districtIndex + 1" @change="chooseDistrict">
          <view class="area-select">
            {{ selectedDistrict?.name || '请选择区县' }}
            <text>⌄</text>
          </view>
        </picker>
      </view>
      <view class="area-field">
        <text>再选乡镇或街道</text>
        <picker
          :range="townshipOptions"
          :value="townshipIndex + 1"
          :disabled="!selectedDistrict"
          @change="chooseTownship"
        >
          <view :class="['area-select', !selectedDistrict ? 'disabled' : '']">
            {{ selectedTownship || '请选择乡镇或街道' }}
            <text>⌄</text>
          </view>
        </picker>
      </view>
      <button
        v-if="sourceDate || asOf"
        class="area-source-toggle"
        @click="showSource = !showSource"
      >
        地区资料说明 {{ showSource ? '⌃' : '⌄' }}
      </button>
      <text v-if="showSource" class="area-source">
        {{ asOf ? `名单截至 ${asOf}。` : ''
        }}{{ sourceDate ? `资料日期 ${sourceDate}。` : '' }}是否有寄件点，以查询结果和电话确认为准。
      </text>
    </view>
  </view>
</template>
<script setup>
import { ref, computed } from 'vue';
const props = defineProps({
  districts: { type: Array, default: () => [] },
  sourceDate: { type: String, default: '' },
  asOf: { type: String, default: '' },
});
const emit = defineEmits(['select']);
const expanded = ref(false),
  showSource = ref(false),
  districtIndex = ref(-1),
  townshipIndex = ref(-1);
const districtOptions = computed(() => [
  '请选择区县',
  ...props.districts.map((district) => district.name),
]);
const selectedDistrict = computed(() => props.districts[districtIndex.value]);
const townships = computed(() =>
  (selectedDistrict.value?.townships || [])
    .map((township) => (typeof township === 'string' ? township : township.name))
    .filter(Boolean),
);
const townshipOptions = computed(() => ['请选择乡镇或街道', ...townships.value]);
const selectedTownship = computed(() => townships.value[townshipIndex.value] || '');
function chooseDistrict(event) {
  districtIndex.value = Number(event.detail.value) - 1;
  townshipIndex.value = -1;
}
function chooseTownship(event) {
  townshipIndex.value = Number(event.detail.value) - 1;
  if (!selectedTownship.value) return;
  const shortName =
    selectedTownship.value.replace(/(?:街道办事处|街道|乡|镇)$/, '') || selectedTownship.value;
  emit('select', shortName);
}
</script>
<style scoped>
.area-picker {
  margin-top: 12px;
}
.area-toggle {
  min-height: 44px;
  padding: 8px 12px;
  background: #fff3e8;
  color: #b2511d;
  font-size: 17px;
  text-align: left;
}
.area-panel {
  padding: 16px;
  margin-top: 12px;
  border-radius: 12px;
  background: #f5f8fb;
}
.area-field {
  margin-bottom: 16px;
  font-size: 17px;
  color: #334c64;
}
.area-field > text {
  display: block;
  margin-bottom: 10px;
}
.area-select {
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  background: white;
  border: 1px solid #d9e2eb;
  border-radius: 10px;
  padding: 12px;
  font-size: 18px;
}
.area-select.disabled {
  color: #8590a0;
}
.area-source-toggle {
  background: transparent;
  color: #697a8b;
  text-align: left;
  font-size: 17px;
  padding: 8px 0;
}
.area-source {
  display: block;
  font-size: 17px;
  color: #697a8b;
  line-height: 1.8;
  margin-top: 10px;
}
</style>
