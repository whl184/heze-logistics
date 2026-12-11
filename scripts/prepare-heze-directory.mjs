import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { uniqueItems, stationSchema } from '../server/network.js';

// Keep the full OCR evidence in records.json; publish only the reviewed subset.
const records = JSON.parse(
  await readFile(new URL('../data-import/import-ready-records.json', import.meta.url), 'utf8'),
);
const stations = records.map((record) => {
  if (record.phones?.length !== 1)
    throw new Error(`${record.name} 的联系电话尚待核对，不能自动导入`);
  const identity = [record.name, record.address, record.phones[0]].join('|');
  const sourceNote = [
    record.sourceNote,
    record.notes,
    record.destinationReviewRequired ? '部分经营地点尚待核对，公开目录已略去存疑文字。' : '',
    '完整证据见 data-import/records.json。',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    id: `heze-directory-${createHash('sha256').update(identity).digest('hex').slice(0, 16)}`,
    name: record.name,
    province: '山东省',
    city: '菏泽市',
    district: '待核对',
    address: record.address,
    contactName: record.contactName || '',
    phone: record.phones[0],
    phones: record.phones,
    destinations: record.destinations || [],
    sourceUrl: record.sourceUrl,
    sourceDate: record.sourceDate,
    sourceNote: sourceNote.slice(0, 1000),
    directoryOnly: true,
    hours: '请电话确认',
    services: ['电话咨询'],
  };
});
const validated = uniqueItems(stationSchema, 2000).parse(stations);
await writeFile(
  new URL('../data-import/heze-stations.json', import.meta.url),
  `${JSON.stringify(validated, null, 2)}\n`,
  'utf8',
);
console.log(
  `已生成 ${validated.length} 条可导入历史通讯录记录；多号码分歧和残缺号码保留在待核文件，未列入公开目录。`,
);
