from pathlib import Path
import json,re
folder=Path('docs/sources/heze-directory');out=Path('data-import')
urls={1:'https://mp.weixin.qq.com/s/TfRRFSUQVeuVIyqB--hPtw',2:'https://mp.weixin.qq.com/s/WogJ-3HNkJ9Ku3oeFUxb7w'}
dates={1:'2024-05-10',2:'2024-04-17'}
parks={1:'亿联停车场',2:'李庄停车场',3:'商品城停车场',4:'康庄物流中心北区',5:'康庄物流中心东区'}
name_corrections={
 ('article-1-image-03.jpg',12,0):'顺链物流',('article-1-image-03.jpg',14,0):'郓南物流',('article-1-image-03.jpg',54,0):'郓东物流',('article-1-image-03.jpg',56,0):'冉堌专线',
 ('article-1-image-04.jpg',24,0):'顺链物流',('article-1-image-04.jpg',38,0):'一家物流',
 ('article-2-image-01.jpg',1,7):'二向物流',('article-2-image-01.jpg',1,9):'冉堌专线',('article-2-image-01.jpg',3,3):'郓东物流',('article-2-image-01.jpg',4,3):'郓南物流',('article-2-image-01.jpg',6,9):'顺链物流',('article-2-image-01.jpg',10,4):'三春物流',('article-2-image-01.jpg',11,4):'堌阳雨诺',('article-2-image-01.jpg',12,6):'顺链物流',('article-2-image-01.jpg',14,1):'一家物流',('article-2-image-01.jpg',24,1):'一航物流',('article-2-image-01.jpg',27,3):'一鸣物流',
}
# Only explicit visual corrections are applied; original text remains in the OCR archive.
first_dest_corrections={
 1:'吴店、天庙、白虎、吕集、高庄、李村、李庄集',
 2:'刘寨、小留、什集、马村、舜城、关庙李、黄堽',
 3:'辛集、皇镇、安兴、许垓、穆谢庄、新兴、沙土',
 4:'小田集路口、冉堌、成武',
 5:'都司、马垓、胡集、黄安、徐垓、于楼、唐庙、陈长、三屯、武安、华营、双桥、鄄城、安兴、徐垓、穆谢庄、新兴、太平、五道街',
 6:'冉堌、成武、小田集、陈集、杜堂、伯乐',
 7:'定陶、南王店、曹县、倪集、十三村、砖庙、大杨庄',
 8:'保宁、东王店、姑庵、汶上、宝峰、大田集、王集、刘楼',
 9:'游集、黄店、南鲁、党集、党集化工园',
 10:'辛集、皇镇、沙土、观集、李集、双庙、龙堌、董官屯、大义、章缝、营里、昌邑、大谢集',
 11:'马岭岗、王浩屯、大黄集、庄寨、桃源、韩集、常乐集',
 12:'舜王城、马寨、郑营、富春、什集、白集、梁屯、临卜、双庙、董口、葛庄',
 13:'田桥、龙堌、李集、皇镇、沙土、新城、大义、葛店、大谢集、陶庙、羊山',
 14:'贾坊、吕陵、姚寨、陆圈、王官屯路口、六厂、赵官营、东明',
 15:'陈集、半堤、孟海、柳林、万丰、章缝',
 16:'定陶、邓集、张湾、力本屯、马集、金堤、何楼、佃户屯',
 17:'彭楼、闫什口、大埝、吉山、陈良、左营、李进士、凤凰、赵庄桥',
}
def table_park(row):
 if row<=7:return '商品城停车场'
 if row<=9:return '亿联停车场'
 if row<=17:return '康庄物流中心北区'
 if row<=20:return '康庄物流中心东区'
 if row<=26:return '李庄停车场'
 return '建材市场（黄河路）'
def phone_normalize(value):
 value=re.sub(r'\s+','',value)
 if re.fullmatch(r'1[3-9]\d{9}',value):return value
 if re.fullmatch(r'0530\d{7}',value):return value[:4]+'-'+value[4:]
 return None
def key_name(value):
 return value.replace('壹','一').replace('—','一').replace(' ','')
def uniq(values):return list(dict.fromkeys(values))
rows=[];reviews=[];excluded=[]
for path in sorted(folder.glob('*-ocr-v2.json')):
 doc=json.loads(path.read_text(encoding='utf-8'));old=json.loads(path.with_name(path.name.replace('-v2','')).read_text(encoding='utf-8'));oldby={(r['row'],r.get('col',0),r['field']):r for r in old['results']}
 fields={}
 for r in doc['results']:fields.setdefault((r['row'],r.get('col',0)),{})[r['field']]=r
 article=1 if doc['image'].startswith('article-1') else 2;image_index=int(doc['image'][-6:-4]);address=parks.get(image_index) if article==1 else None
 for (row,col),values in fields.items():
  ident=(doc['image'],row,col);raw_name=values['name']['text'];name=name_corrections.get(ident,raw_name);phone=values['phone']['text'];park=address or table_park(row)
  location=f'第{row}行'+(f'第{col}格' if col else '')
  source={'sourceUrl':urls[article],'sourceDate':dates[article],'sourceImage':str(folder/doc['image']).replace('\\','/'),'sourceLocation':location,'sourceSnippet':f'{raw_name} | {phone}','ocrConfidence':{'name':values['name']['score'],'phone':values['phone']['score']}}
  if article==2 and (row,col) in [(7,10),(27,9)]:
   excluded.append({'name':raw_name,'rawPhone':phone,**source,'reason':'原图空格，无物流联系人' if row==7 else '仅为黄河路地址字样，无可核实公司名称和电话号码'})
   continue
  if not name or not re.search(r'[\u4e00-\u9fff0-9]',name):
   reviews.append({'type':'name','name':name,'address':park,'rawPhone':phone,**source,'reason':'公司名称无法可靠辨认，未导入'})
   continue
  destinations=[];dest_review=False;raw_dest=values.get('destinations',{}).get('text','')
  if article==1:
   dest=first_dest_corrections.get(row) if image_index==1 else None
   if dest is None:
    dest=raw_dest
    # These repeated glyphs were checked on the source's enlarged table images.
    dest=dest.replace('龙烟','龙堌').replace('龙堰','龙堌').replace('冉烟','冉堌').replace('冉堰','冉堌')
    previous=oldby[(row,col,'destinations')]['text']
    dest_review=values['destinations']['score']<.985 or previous!=raw_dest or any(token in re.split('[、，,]',dest) for token in ['龙','冉','城','郸城','郵城'])
   if image_index==1 and row==5:dest_review=True
   candidates=[word.strip() for word in re.split('[、，,]',dest) if word.strip()]
   # Do not publish partial OCR glyphs as destination names.
   destinations=uniq([word for word in candidates if word not in ['龙','冉','城','郸城','郵城'] and '公众号' not in word and '物流通' not in word])
   source['sourceSnippet']+=f' | 途经地址OCR：{raw_dest}'
   if dest_review:reviews.append({'type':'destinations','name':name,'address':park,'rawPhone':phone,'rawDestinations':raw_dest,'suggestedDestinations':destinations,**source,'reason':'途经地存在OCR分歧、低置信或截断；不表示车辆有序经停，需按原图核对'})
  normalized=phone_normalize(phone)
  notes=['2024年历史通讯录，联系人、号码和营业状态尚未实时核实；园区名为原图地址分组，未补街道门牌。']
  if article==1:notes.append('途经地址按原图经营方向整理，不代表司机、车辆、班次或有序经停路线。')
  if dest_review:notes.append('部分途经地文字待核对，详见needs-review.json和原图。')
  record={'name':name,'address':park,'phones':[normalized] if normalized else [],'destinations':destinations,**source,'sourceNote':f'{doc["image"]} {location}；原文：{name} | {phone}'+(f' | 途经地址OCR：{raw_dest}' if raw_dest else ''),'notes':' '.join(notes),'_rawPhone':phone,'_destReview':dest_review,'_article':article}
  if normalized is None:
   reviews.append({'type':'phone','name':name,'address':park,'rawPhone':phone,**source,'reason':'原图为7位号码或不完整号码，不擅自补区号或数字；待与运营方核实'})
  rows.append(record)
# Merge within the same source park using an exact/typographical name or an exact published number.
stations=[]
for item in rows:
 hit=None
 for current in stations:
  if current['address']!=item['address']:continue
  same_name=key_name(item['name']) in [key_name(n) for n in current['_names']]
  same_phone=bool(set(item['phones']) & set(current['phones']))
  local_matches=bool(re.fullmatch(r'\d{7}',item['_rawPhone']) and any(p.endswith(item['_rawPhone']) for p in current['phones']))
  if same_name or same_phone or local_matches:hit=current;break
 if hit is None:
  hit={**item,'_names':[item['name']],'_rawPhones':[item['_rawPhone']],'_sources':[item]};stations.append(hit)
 else:
  hit['phones']=uniq(hit['phones']+item['phones']);hit['destinations']=uniq(hit['destinations']+item['destinations']);hit['_names']=uniq(hit['_names']+[item['name']]);hit['_rawPhones']=uniq(hit['_rawPhones']+[item['_rawPhone']]);hit['_sources'].append(item)
 # Handle a complete older number matching a seven-digit newer source.
 if not hit['phones'] and item['phones']:hit['phones']=item['phones']
records=[];import_ready=[];phone_conflicts=[]
for station in stations:
 if not station['phones']:continue
 sources=station.pop('_sources');names=station.pop('_names');rawphones=station.pop('_rawPhones')
 station.pop('_rawPhone',None);station.pop('_destReview',None);station.pop('_article',None)
 station['aliases']=[name for name in names if name!=station['name']]
 station['sourceEvidence']=[{key:s[key] for key in ['sourceUrl','sourceDate','sourceImage','sourceLocation','sourceSnippet']} for s in sources]
 station['verificationStatus']='historical_unverified'
 station['destinationReviewRequired']=any(s['_destReview'] for s in sources)
 station['sourceNote']='；'.join(f'{Path(s["sourceImage"]).name} {s["sourceLocation"]}：{s["name"]} | {s["_rawPhone"]}' for s in sources)
 if len(station['sourceNote'])>1800:station['sourceNote']=station['sourceNote'][:1790]+'（见来源档案）'
 if len(station['phones'])>1:
  station['verificationStatus']='phone_conflict'
  reviews.append({'type':'multiple_phones','name':station['name'],'address':station['address'],'phones':station['phones'],'sources':station['sourceEvidence'],'reason':'同名同园区存在多号码或不同历史版本号码，不擅判有效号码；均保留原始来源，运营需核对'})
  phone_conflicts.append(station)
 else:
  publish={**station}
  # A review flag applies to the source row, so do not publish uncertain destinations from that row.
  publish['destinations']=uniq([destination for s in sources if not s['_destReview'] for destination in s['destinations']])
  if station['destinationReviewRequired']:
   publish['notes']+=' 有疑点的来源行目的地未进入可导入文件，原文保留在records.json及审核档案。'
  import_ready.append(publish)
 records.append(station)
# Human inspection of the 17 rows in image 1 and 30 selected grid cells is recorded separately.
records.sort(key=lambda r:(r['address'],r['name'],r['phones'][0]))
(out/'records.json').write_text(json.dumps(records,ensure_ascii=False,indent=2),encoding='utf-8')
(out/'import-ready-records.json').write_text(json.dumps(sorted(import_ready,key=lambda r:(r['address'],r['name'])),ensure_ascii=False,indent=2),encoding='utf-8')
(out/'phone-conflicts.json').write_text(json.dumps(sorted(phone_conflicts,key=lambda r:(r['address'],r['name'])),ensure_ascii=False,indent=2),encoding='utf-8')
(out/'needs-review.json').write_text(json.dumps(reviews,ensure_ascii=False,indent=2),encoding='utf-8')
(folder/'excluded.json').write_text(json.dumps(excluded+[{'name':'制版电话','rawPhone':'19153079799','sourceUrl':urls[2],'sourceDate':dates[2],'reason':'版面制作联系号码，不是物流站点，不导入'},{'name':'公众号查询微信号','rawPhone':'a15335304070','sourceUrl':urls[2],'sourceDate':dates[2],'reason':'公众号客服查询微信号，不是物流站点电话，不导入'}],ensure_ascii=False,indent=2),encoding='utf-8')
summary={'rawPhoneRows':len(rows),'source1PhoneRows':sum(r['_article']==1 for r in rows),'source2PhoneCells':sum(r['_article']==2 for r in rows),'stationsAfterMerge':len(records),'publishedCompletePhones':sum(len(r['phones']) for r in records),'needsReviewItems':len(reviews),'byPark':{park:sum(r['address']==park for r in records) for park in sorted(set(r['address'] for r in records))},'note':'仅转录公开历史资料，未逐号电话核实。名称/电话已双次OCR辅助和重点原图复核；目的地未全部人工核对，疑点保留needs-review。'}
summary.update({'importReadyStations':len(import_ready),'phoneConflictStations':len(phone_conflicts),'phoneConflictCandidates':sum(len(r['phones']) for r in phone_conflicts),'reviewCounts':{kind:sum(r['type']==kind for r in reviews) for kind in sorted(set(r['type'] for r in reviews))},'importReadyNote':'import-ready-records.json 只保留无完整号码分歧的站点，且剔除有疑点来源行的目的地。仍是历史转录数据，未电话核验。phone-conflicts.json 不应作为当前有效号码自动导入。'})
assert all(re.fullmatch(r'(1[3-9]\d{9}|0530-\d{7})',p) for r in records for p in r['phones'])
assert not any('19153079799' in r['phones'] for r in records)
assert all(len(r['phones'])==1 for r in import_ready)
assert len(import_ready)+len(phone_conflicts)==len(records)
assert len({(r['address'],key_name(r['name'])) for r in records})==len(records)
(folder/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf-8')
print(json.dumps({key:value for key,value in summary.items() if key not in ['byPark','note']}))
