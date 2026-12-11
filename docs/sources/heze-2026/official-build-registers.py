"""Archive the official Heze registers without inventing missing phone numbers.

Run from the repository root. Requires xlrd. These files are research evidence,
not a direct replacement for operational station data.
"""

from collections import Counter
from pathlib import Path
import hashlib
import json

import xlrd


ROOT = Path(__file__).resolve().parent
CHECKED_AT = "2026-10-31"
SPECS = [
    {
        "key": "terminal",
        "title": "菏泽市末端网点信息表",
        "url": "https://sd.spb.gov.cn/sdsyzglj/c103715/202512/1f2a3115f80642ef8be2a2fbb8d4f3b8.shtml",
        "fields": ["sourceSerial", "registrationId", "name", "brand", "address", "district"],
    },
    {
        "key": "branches",
        "title": "菏泽市快递企业分支机构名录",
        "url": "https://sd.spb.gov.cn/sdsyzglj/c103715/202512/e87cfdfac07f48f5a4f4e283f2328a95.shtml",
        "fields": ["sourceSerial", "companyName", "name", "registrationId", "address", "brand"],
    },
    {
        "key": "corporations",
        "title": "菏泽市快递企业法人信息名录",
        "url": "https://sd.spb.gov.cn/sdsyzglj/c103715/202512/2797f52092ea4301905ffc26d9acde00.shtml",
        "fields": ["sourceSerial", "name", "address", "brand", "city"],
    },
]


def clean(value):
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def main():
    summaries = []
    for spec in SPECS:
        stem = f"official-spb-{spec['key']}-20251217"
        source = ROOT / f"{stem}.xls"
        sheet = xlrd.open_workbook(str(source)).sheet_by_index(0)
        rows = []
        for i in range(2, sheet.nrows):
            values = [clean(value) for value in sheet.row_values(i)]
            if not any(values):
                continue
            item = dict(zip(spec["fields"], values))
            item.update({
                "sourceSheetRow": i + 1,
                "sourceTitle": spec["title"],
                "sourceUrl": spec["url"],
                "sourceDate": "2025-12-17",
                "checkedAt": CHECKED_AT,
                "phone": None,
                "missingFields": ["phone"],
                "canImportAsCallableStation": False,
                "evidenceType": "official-government-register",
            })
            rows.append(item)
        payload = {
            "sourceTitle": spec["title"],
            "publisher": "菏泽市邮政管理局（山东省邮政管理局网站）",
            "sourceUrl": spec["url"],
            "sourceDate": "2025-12-17",
            "checkedAt": CHECKED_AT,
            "sourceFile": source.name,
            "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
            "sourceHeaders": [clean(v) for v in sheet.row_values(1)],
            "recordCount": len(rows),
            "notes": [
                "发布日期是2025-12-17；2026-10-31是本次检索/下载日期。",
                "原表没有联系电话列，未添加总部热线或第三方历史电话。",
                "属于备案/登记资料，不证明2026年持续营业、现场收寄或运输线路。",
                "全部记录因缺电话单列，供后续与官方实时网点资料核对；未写入业务库。",
            ],
            "records": rows,
        }
        (ROOT / f"{stem}.json").write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        summaries.append({
            "key": spec["key"],
            "sourceTitle": spec["title"],
            "sourceDate": "2025-12-17",
            "recordCount": len(rows),
            "withPhoneCount": 0,
            "missingPhoneCount": len(rows),
            "districtCounts": dict(Counter(r.get("district") for r in rows if r.get("district"))),
            "json": f"{stem}.json",
        })
    (ROOT / "official-register-summary.json").write_text(
        json.dumps({"checkedAt": CHECKED_AT, "sources": summaries}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(summaries, ensure_ascii=True))


if __name__ == "__main__":
    main()
