<template>
  <view class="station-importer">
    <button class="import-toggle" :disabled="disabled" @click="expanded = !expanded">
      批量添加通讯录站点
      <text>{{ expanded ? '⌃' : '⌄' }}</text>
    </button>
    <view v-if="expanded" class="import-content">
      <text class="import-description">
        粘贴 JSON 数组，或从表格复制带表头的内容。先预览、补充资料，再加入待保存列表。
      </text>
      <text class="import-note">
        表格表头：站点名称、街道地址、联系电话、经营线路（列之间用 Tab 分隔）。多个电话用逗号分隔。
      </text>
      <view class="import-defaults">
        <view class="import-field">
          <text>统一所在区县（可选）</text>
          <input
            v-model="defaultDistrict"
            class="import-input"
            :disabled="disabled"
            placeholder="如牡丹区；各行也可单独修改"
            maxlength="30"
          />
        </view>
        <view class="import-field">
          <text>统一来源名称（可选）</text>
          <input
            v-model="defaultSourceName"
            class="import-input"
            :disabled="disabled"
            placeholder="如德邦快递官网"
            maxlength="80"
          />
        </view>
        <view class="import-field">
          <text>统一来源链接（可选）</text>
          <input
            v-model="defaultSourceUrl"
            class="import-input"
            :disabled="disabled"
            placeholder="原文或官方网页链接"
            maxlength="2048"
          />
        </view>
        <view class="import-field">
          <text>资料发布日期（可选）</text>
          <input
            v-model="defaultSourceDate"
            class="import-input"
            :disabled="disabled"
            placeholder="原文发布日期，未知请留空"
            maxlength="40"
          />
        </view>
        <view class="import-field">
          <text>资料查询日期（可选）</text>
          <input
            v-model="defaultCheckedAt"
            class="import-input"
            :disabled="disabled"
            placeholder="如 2026-10-31"
            maxlength="10"
          />
        </view>
      </view>
      <textarea
        v-model="raw"
        class="import-textarea"
        :disabled="disabled"
        :maxlength="1000000"
        placeholder="在这里粘贴 JSON 数组或带表头的表格内容"
      />
      <button class="import-button primary" :disabled="disabled || !raw.trim()" @click="parseInput">
        预览导入内容
      </button>
      <view v-if="parseError" class="import-error">{{ parseError }}</view>
      <view v-if="success" class="import-success">{{ success }}</view>
      <template v-if="rows.length">
        <view class="import-summary">
          共 {{ rows.length }} 条；可追加 {{ readyRows.length }} 条；重复
          {{ duplicateCount }} 条；需补充或核对 {{ reviewCount }} 条。
        </view>
        <text class="import-note">
          重复项不会覆盖原站点。导入需要可拨打的联系电话，区县或经营方向未知时会标出待核对。
        </text>
        <view v-for="entry in pageRows" :key="entry.index" class="preview-row">
          <view class="preview-heading">
            <view class="preview-choice" @click="toggleRow(entry.row)">
              <text class="import-check">{{ entry.row.selected ? '☑' : '☐' }}</text>
              <text>第 {{ entry.index + 1 }} 条</text>
            </view>
            <text v-if="entry.duplicate" class="duplicate-label">重复，跳过</text>
          </view>
          <view v-if="entry.errors.length" class="import-error">{{ entry.errors.join('；') }}</view>
          <view v-if="entry.warnings.length" class="preview-warning">
            {{ entry.warnings.join('；') }}
          </view>
          <view class="preview-fields">
            <view class="import-field">
              <text>站点名称</text>
              <input
                v-model="entry.row.name"
                class="import-input"
                :disabled="disabled"
                maxlength="80"
                placeholder="必填"
              />
            </view>
            <view class="import-field">
              <text>区县</text>
              <input
                v-model="entry.row.district"
                class="import-input"
                :disabled="disabled"
                maxlength="30"
                placeholder="待核对"
              />
            </view>
            <view class="import-field wide">
              <text>街道地址</text>
              <input
                v-model="entry.row.address"
                class="import-input"
                :disabled="disabled"
                maxlength="160"
                placeholder="必填，保留原文地址"
              />
            </view>
            <view class="import-field">
              <text>联系人（可不填）</text>
              <input
                v-model="entry.row.contactName"
                class="import-input"
                :disabled="disabled"
                maxlength="30"
                placeholder="不知道请留空"
              />
            </view>
            <view class="import-field">
              <text>联系电话（多个用逗号分隔）</text>
              <input
                v-model="entry.row.phonesText"
                class="import-input"
                :disabled="disabled"
                maxlength="500"
                placeholder="手机号，或 0530-座机号"
              />
            </view>
            <view class="import-field wide">
              <text>经营目的地（多个用逗号分隔）</text>
              <input
                v-model="entry.row.destinationsText"
                class="import-input"
                :disabled="disabled"
                maxlength="16000"
                placeholder="只填资料列出的经营方向"
              />
            </view>
            <view class="import-field wide">
              <text>来源名称</text>
              <input
                v-model="entry.row.sourceName"
                class="import-input"
                :disabled="disabled"
                maxlength="80"
                placeholder="如德邦快递官网"
              />
            </view>
            <view class="import-field wide">
              <text>来源链接</text>
              <input
                v-model="entry.row.sourceUrl"
                class="import-input"
                :disabled="disabled"
                maxlength="2048"
                placeholder="原文或官方网页链接"
              />
            </view>
            <view class="import-field">
              <text>资料发布日期</text>
              <input
                v-model="entry.row.sourceDate"
                class="import-input"
                :disabled="disabled"
                maxlength="40"
                placeholder="原文发布日期，未知请留空"
              />
            </view>
            <view class="import-field">
              <text>资料查询日期</text>
              <input
                v-model="entry.row.checkedAt"
                class="import-input"
                :disabled="disabled"
                maxlength="10"
                placeholder="如 2026-10-31"
              />
            </view>
            <view class="import-field">
              <text>来源备注</text>
              <input
                v-model="entry.row.sourceNote"
                class="import-input"
                :disabled="disabled"
                maxlength="1000"
                placeholder="如图片页码、待确认事项"
              />
            </view>
          </view>
        </view>
        <view class="import-pagination">
          <button class="import-button" :disabled="disabled || page === 0" @click="page--">
            上一页
          </button>
          <text>{{ page + 1 }} / {{ pageCount }}</text>
          <button
            class="import-button"
            :disabled="disabled || page + 1 >= pageCount"
            @click="page++"
          >
            下一页
          </button>
        </view>
        <button
          class="import-button primary append-button"
          :disabled="disabled || !readyRows.length || overLimit"
          @click="appendRows"
        >
          将 {{ readyRows.length }} 个站点加入待保存列表
        </button>
        <text v-if="overLimit" class="import-error">
          总数不能超过 2000 个站点，请取消部分条目。
        </text>
        <text class="import-note">
          只添加地址、电话和经营方向，不创建车辆、班次或在线寄件线路。加入后仍需点击“保存全部网点”。
        </text>
      </template>
    </view>
  </view>
</template>

<script setup>
import { ref, computed } from 'vue';
import {
  directoryPhonePattern,
  isStationSourceUrl,
  stationDirectoryKey,
} from '../../shared/station-catalog.js';
const props = defineProps({ stations: { type: Array, default: () => [] }, disabled: Boolean });
const emit = defineEmits(['append']);
const expanded = ref(false),
  raw = ref(''),
  defaultDistrict = ref(''),
  defaultSourceName = ref(''),
  defaultSourceUrl = ref(''),
  defaultSourceDate = ref(''),
  defaultCheckedAt = ref(''),
  rows = ref([]),
  parseError = ref(''),
  success = ref(''),
  page = ref(0);
const pageSize = 20;
const asText = (value) =>
  typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
const pick = (record, keys) =>
  keys
    .map((key) => record[key])
    .find((value) => value !== undefined && value !== null && value !== '');
function splitPhones(value) {
  const texts = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      texts.flatMap((item) =>
        asText(item)
          .replace(/[（(]0530[)）]/g, '0530-')
          .replace(/0530[ \t]+(?=\d{7,8}(?:\D|$))/g, '0530-')
          .replace(/[—–－]/g, '-')
          .split(/[\s,，;；、/|]+/)
          .map((phone) => phone.trim())
          .filter(Boolean),
      ),
    ),
  ];
}
function splitDestinations(value) {
  const texts = Array.isArray(value) ? value : [value];
  return [
    ...new Set(
      texts.flatMap((item) =>
        asText(item)
          .split(/[,，;；、|\n]+/)
          .map((place) => place.trim())
          .filter(Boolean),
      ),
    ),
  ];
}
function validCheckedAt(value) {
  if (!value) return true;
  const date = new Date(`${value}T00:00:00Z`);
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}
function parseTsv(content) {
  const table = [],
    record = [];
  let cell = '',
    quoted = false;
  for (let index = 0; index < content.length; index++) {
    const char = content[index];
    if (char === '"') {
      if (quoted && content[index + 1] === '"') {
        cell += '"';
        index++;
      } else if (quoted || !cell) quoted = !quoted;
      else cell += char;
    } else if (char === '\t' && !quoted) {
      record.push(cell);
      cell = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && content[index + 1] === '\n') index++;
      record.push(cell);
      cell = '';
      if (record.some((value) => value.trim())) table.push([...record]);
      record.length = 0;
    } else cell += char;
  }
  if (quoted) throw new Error('表格中的引号未成对，请检查复制内容。');
  record.push(cell);
  if (record.some((value) => value.trim())) table.push(record);
  const headers = (table.shift() || []).map((value) => value.trim());
  if (!['站点名称', '街道地址', '联系电话', '经营线路'].every((header) => headers.includes(header)))
    throw new Error('表头需包含：站点名称、街道地址、联系电话、经营线路；列之间请保留 Tab。');
  return table.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] || ''])),
  );
}
function previewRow(record, index) {
  const phones = splitPhones([
    ...splitPhones(pick(record, ['phone', '主电话'])),
    ...splitPhones(pick(record, ['phones', '联系电话', '电话'])),
  ]);
  return {
    id: asText(record.id) || `directory-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 9)}`,
    selected: true,
    name: asText(pick(record, ['name', 'stationName', '站名', '站点名称', '网点名称'])),
    province: asText(record.province) || '山东省',
    city: asText(record.city) || '菏泽市',
    district:
      asText(pick(record, ['district', '区县'])) || defaultDistrict.value.trim() || '待核对',
    address: asText(pick(record, ['address', '街道地址', '详细地址', '地址'])),
    contactName: asText(pick(record, ['contactName', '联系人'])),
    phonesText: phones.join('，'),
    destinationsText: splitDestinations(
      pick(record, ['destinations', '经营线路', '经营目的地']),
    ).join('，'),
    hours: asText(record.hours) || '请电话确认',
    services: Array.isArray(record.services)
      ? record.services.map(asText).filter(Boolean)
      : ['站点寄件', '电话咨询'],
    sourceName:
      asText(pick(record, ['sourceName', '来源名称', '资料来源名称'])) ||
      defaultSourceName.value.trim(),
    sourceUrl: asText(pick(record, ['sourceUrl', '来源链接'])) || defaultSourceUrl.value.trim(),
    sourceDate:
      asText(pick(record, ['sourceDate', '资料日期', '资料发布日期', '来源日期'])) ||
      defaultSourceDate.value.trim(),
    checkedAt:
      asText(pick(record, ['checkedAt', '查询日期', '资料查询日期'])) ||
      defaultCheckedAt.value.trim(),
    sourceNote: asText(pick(record, ['sourceNote', '来源备注'])),
  };
}
function normalizeRow(row) {
  const phones = splitPhones(row.phonesText);
  return {
    id: row.id,
    name: row.name.trim(),
    province: row.province.trim(),
    city: row.city.trim(),
    district: row.district.trim() || '待核对',
    address: row.address.trim(),
    contactName: row.contactName.trim(),
    phone: phones[0] || '',
    phones,
    destinations: splitDestinations(row.destinationsText),
    hours: row.hours.trim() || '请电话确认',
    services: row.services,
    servicesText: row.services.join('，'),
    sourceName: row.sourceName.trim(),
    sourceUrl: row.sourceUrl.trim(),
    sourceDate: row.sourceDate.trim(),
    checkedAt: row.checkedAt.trim(),
    sourceNote: row.sourceNote.trim(),
    directoryOnly: true,
  };
}
function rowErrors(station) {
  const errors = [];
  if (!station.name || station.name.length > 80) errors.push('站点名称必填，最多80字');
  if (!station.address || station.address.length > 160) errors.push('街道地址必填，最多160字');
  if (station.district.length > 30 || station.province.length > 30 || station.city.length > 30)
    errors.push('省市区最多30字');
  if (
    !station.phones.length || station.phones.length > 20 ||
    station.phones.some((phone) => !directoryPhonePattern.test(phone))
  ) errors.push('请填写1至20个可拨打的中国大陆手机号或带0530区号的座机');
  if (station.destinations.length > 100 || station.destinations.some((place) => place.length > 160))
    errors.push('经营方向最多100项，每项不超过160字');
  if (station.id.length > 80) errors.push('站点编号最多80字');
  if (!isStationSourceUrl(station.sourceUrl) || station.sourceUrl.length > 2048)
    errors.push('来源链接格式不正确');
  if (station.sourceName.length > 80) errors.push('来源名称最多80字');
  if (station.services.length > 10 || station.services.some((service) => service.length > 30))
    errors.push('服务最多10项，每项不超过30字');
  if (!validCheckedAt(station.checkedAt)) errors.push('查询日期需为有效的 YYYY-MM-DD 日期');
  if (
    station.contactName.length > 30 ||
    station.hours.length > 60 ||
    station.sourceDate.length > 40 ||
    station.sourceNote.length > 1000
  )
    errors.push('联系人、日期或备注超出长度');
  return errors;
}
const reviewedRows = computed(() => {
  const seenKeys = new Set(props.stations.map(stationDirectoryKey));
  const seenIds = new Set(props.stations.map((station) => station.id));
  return rows.value.map((row, index) => {
    const station = normalizeRow(row),
      key = stationDirectoryKey(station),
      duplicate = seenKeys.has(key) || seenIds.has(station.id),
      errors = rowErrors(station);
    if (row.selected && !duplicate && !errors.length) {
      seenKeys.add(key);
      seenIds.add(station.id);
    }
    const warnings = [];
    if (station.district === '待核对') warnings.push('区县待核对');
    if (!station.destinations.length) warnings.push('经营方向待确认');
    if (!station.sourceUrl) warnings.push('未填写来源链接');
    return { row, index, station, duplicate, warnings, errors };
  });
});
const readyRows = computed(() =>
  reviewedRows.value.filter(
    (entry) => entry.row.selected && !entry.duplicate && !entry.errors.length,
  ),
);
const duplicateCount = computed(() => reviewedRows.value.filter((entry) => entry.duplicate).length);
const reviewCount = computed(
  () => reviewedRows.value.filter((entry) => entry.errors.length || entry.warnings.length).length,
);
const pageCount = computed(() => Math.max(1, Math.ceil(rows.value.length / pageSize)));
const pageRows = computed(() =>
  reviewedRows.value.slice(page.value * pageSize, (page.value + 1) * pageSize),
);
const overLimit = computed(() => props.stations.length + readyRows.value.length > 2000);
function toggleRow(row) {
  if (!props.disabled) row.selected = !row.selected;
}
function parseInput() {
  if (props.disabled) return;
  parseError.value = '';
  success.value = '';
  page.value = 0;
  rows.value = [];
  try {
    const content = raw.value.trim().replace(/^\uFEFF/, '');
    if (!content) throw new Error('请先粘贴要导入的资料。');
    if (content.length > 1000000) throw new Error('内容过长，请分批导入。');
    const records = content.startsWith('[') ? JSON.parse(content) : parseTsv(content);
    if (!Array.isArray(records) || !records.length)
      throw new Error('请提供非空 JSON 数组或表格记录。');
    if (records.length > 2000) throw new Error('一次最多导入2000条，请分批整理。');
    if (records.some((record) => !record || typeof record !== 'object' || Array.isArray(record)))
      throw new Error('每条记录必须是包含站点名称和地址的对象。');
    rows.value = records.map(previewRow);
  } catch (e) {
    parseError.value = e.message || '内容格式不正确，请检查。';
  }
}
function appendRows() {
  if (props.disabled || overLimit.value || !readyRows.value.length) return;
  const stations = readyRows.value.map((entry) => entry.station);
  emit('append', stations);
  success.value = `已加入 ${stations.length} 个站点。请核对后点击“保存全部网点”，当前还未发布。`;
  rows.value = [];
}
</script>

<style scoped>
.station-importer {
  margin: 20px 0;
  border: 1px solid #dce5ed;
  border-radius: 14px;
  background: #f8fafc;
}
.import-toggle {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px;
  background: transparent;
  color: #25425d;
  font-size: 16px;
  font-weight: 600;
  text-align: left;
}
.import-content {
  padding: 4px 18px 20px;
}
.import-description,
.import-note {
  display: block;
  color: #5b7085;
  font-size: 14px;
  line-height: 1.8;
  margin: 8px 0 14px;
}
.import-defaults,
.preview-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.import-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  font-size: 14px;
  color: #3e566d;
}
.wide {
  grid-column: 1 / -1;
}
.import-input {
  width: 100%;
  min-height: 44px;
  height: 44px;
  background: white;
  border: 1px solid #d9e2eb;
  border-radius: 8px;
  padding: 9px 12px;
  font-size: 14px;
}
.import-textarea {
  display: block;
  width: 100%;
  height: 180px;
  padding: 12px;
  margin: 18px 0 14px;
  border: 1px solid #d9e2eb;
  border-radius: 8px;
  background: white;
  color: #29435a;
  font-size: 14px;
  line-height: 1.6;
}
.import-button {
  min-height: 44px;
  padding: 11px 16px;
  background: white;
  border: 1px solid #d5e0e9;
  color: #314b63;
  font-size: 14px;
  font-weight: 600;
}
.import-button.primary {
  background: #ed702c;
  border-color: #ed702c;
  color: white;
}
.import-summary {
  font-size: 16px;
  font-weight: 600;
  margin-top: 22px;
  line-height: 1.8;
}
.import-error,
.preview-warning,
.import-success {
  display: block;
  padding: 10px 12px;
  font-size: 14px;
  line-height: 1.7;
  margin: 12px 0;
  border-radius: 7px;
}
.import-error {
  background: #fff0ed;
  color: #a83a28;
}
.preview-warning {
  background: #fff4dc;
  color: #895b17;
}
.import-success {
  background: #edf8f1;
  color: #2a724b;
}
.preview-row {
  padding: 18px;
  margin-top: 16px;
  border: 1px solid #e0e6ed;
  border-radius: 12px;
  background: white;
}
.preview-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.preview-choice {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 16px;
  cursor: pointer;
  min-height: 40px;
}
.import-check {
  font-size: 23px;
  color: #d86121;
}
.duplicate-label {
  background: #edf0f4;
  color: #64758a;
  font-size: 13px;
  padding: 5px 10px;
  border-radius: 6px;
}
.import-pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 18px;
  margin: 22px 0;
  font-size: 14px;
}
.append-button {
  width: 100%;
}
@media (max-width: 700px) {
  .import-defaults,
  .preview-fields {
    grid-template-columns: 1fr;
  }
  .preview-row {
    padding: 14px;
  }
  .import-content {
    padding: 4px 12px 18px;
  }
}
</style>
