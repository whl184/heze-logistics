import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { stationSchema, uniqueItems } from '../server/network.js';

const { values } = parseArgs({ options: { 'checked-at': { type: 'string' } } });
const checkedAt =
  values['checked-at'] ||
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
if (!/^\d{4}-\d{2}-\d{2}$/.test(checkedAt)) throw new Error('查询日期请使用 YYYY-MM-DD');
const sourceUrl = 'https://www.deppon.com/network?source=header&menu=NETWORK';
// This public request and its fields were observed in the official network search UI.
const endpoint = 'https://www.deppon.com/gwapi/queryService/eco/query/branch/queryDeptNet';
const base = {
  cityCode: '371700',
  cityName: '菏泽市',
  provinceCode: '370000',
  provinceName: '山东省',
};
const evidence = [];
async function query(payload) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: sourceUrl },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const body = await response.json();
  if (!response.ok || body.status !== 'success' || !Array.isArray(body.result?.netResponses))
    throw new Error(`官网查询失败：HTTP ${response.status}`);
  evidence.push({ request: payload, responseDate: response.headers.get('date'), response: body });
  return body.result;
}
const index = await query({ ...base, level: 3, pageIndex: 1, pageSize: 6 });
const counties = index.netResponses;
if (!counties.length || counties.some((row) => !row.countyCode || !row.countyName))
  throw new Error('官网未返回可核对的菏泽区县列表');
const rawStations = [];
for (const county of counties) {
  let pageIndex = 1,
    totalRows,
    fetched = 0;
  do {
    const result = await query({
      ...base,
      level: 4,
      pageIndex,
      pageSize: 6,
      countyCode: county.countyCode,
      countyName: county.countyName,
    });
    totalRows = Number(result.totalRows);
    if (!Number.isInteger(totalRows) || totalRows < 0 || totalRows > 500)
      throw new Error(`${county.countyName} 返回的网点总数异常`);
    if (!result.netResponses.length && fetched < totalRows)
      throw new Error(`${county.countyName} 分页不完整`);
    rawStations.push(...result.netResponses);
    fetched += result.netResponses.length;
    pageIndex += 1;
  } while (fetched < totalRows);
  if (fetched !== totalRows) throw new Error(`${county.countyName} 分页计数不一致`);
  console.log(`${county.countyName}：${fetched} 个官网现行网点`);
}
const seen = new Set(),
  stations = [],
  needsReview = [];
for (const raw of rawStations) {
  const id = String(raw.unifiedCode || raw.code || '');
  if (!id || seen.has(id)) throw new Error('官网返回缺失或重复网点编号');
  seen.add(id);
  const originalPhone = String(raw.contactway || '');
  const phones = [
    ...new Set(
      (originalPhone.match(/1[3-9]\d{9}|0530[-/\s]?\d{7,8}/g) || []).map((phone) =>
        phone.replace(/^0530[-/\s]?/, '0530-'),
      ),
    ),
  ];
  const services = String(raw.businessType || '')
    .split(/\s+/)
    .filter(Boolean);
  if (!services.includes('发货') || !phones.length || !raw.name || !raw.address) {
    needsReview.push({
      reason: !services.includes('发货')
        ? '官网未列发货服务，未加入寄件点'
        : '名称、地址或完整电话缺失',
      raw,
    });
    continue;
  }
  const normalized = {
    id: `deppon-${id}`,
    name: `德邦快递 · ${raw.name.replace(/^【H】/, '')}`,
    province: raw.provinceName,
    city: raw.cityName,
    district: raw.countyName,
    address: raw.address,
    contactName: '',
    phone: phones[0],
    phones,
    destinations: [],
    hours: '请电话确认',
    services,
    directoryOnly: true,
    sourceName: '德邦快递官网',
    sourceUrl,
    checkedAt,
    sourceNote: `官网网点编号 ${id}；原联系电话：${originalPhone}；官网服务：${raw.businessType}。查询日 ${checkedAt}，官网未给出资料发布日期，未进行电话核验。外部直营网点仅供电话联系，不代表已接入本系统下单或轨迹。完整响应见 docs/sources/heze-2026/deppon-current.json。`,
  };
  // Retain raw coordinates in the archive; the provider uses several coordinate systems.
  stations.push(normalized);
}
const parsed = uniqueItems(stationSchema, 2000).parse(stations);
if (parsed.some((row) => row.checkedAt !== checkedAt || row.sourceName !== '德邦快递官网'))
  throw new Error('站点 schema 需要先支持 sourceName 和 checkedAt，以免查询日期丢失');
const directory = resolve('docs/sources/heze-2026');
await mkdir(directory, { recursive: true });
await writeFile(
  resolve(directory, 'deppon-current.json'),
  JSON.stringify(
    {
      sourceUrl,
      endpoint,
      checkedAt,
      sourceDate: null,
      publishedDateKnown: false,
      countyCount: counties.length,
      rawStationCount: rawStations.length,
      eligibleStationCount: parsed.length,
      needsReview,
      evidence,
    },
    null,
    2,
  ) + '\n',
  'utf8',
);
await writeFile(
  resolve('data-import/heze-stations-current.json'),
  JSON.stringify(parsed, null, 2) + '\n',
  'utf8',
);
console.log(
  `共查询 ${rawStations.length} 个现行网点；生成 ${parsed.length} 条含发货服务及完整电话的目录，另 ${needsReview.length} 条待核。`,
);
