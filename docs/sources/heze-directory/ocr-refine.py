from pathlib import Path
import json,sys,cv2,numpy as np
sys.path.insert(0,str(Path('.local-share/ocr').resolve()))
from rapidocr_onnxruntime import RapidOCR
folder=Path('docs/sources/heze-directory');engine=RapidOCR(intra_op_num_threads=2,inter_op_num_threads=2)
for path in sorted(folder.glob('*-ocr.json')):
 if (folder/(path.stem+'-v2.json')).exists():continue
 doc=json.loads(path.read_text(encoding='utf-8'));image=cv2.imdecode(np.fromfile(folder/doc['image'],dtype=np.uint8),cv2.IMREAD_COLOR);crops=[]
 for item in doc['results']:
  x0,y0,x1,y1=item['box'];crop=image[y0:y1,x0:x1].copy();mask=(cv2.cvtColor(crop,cv2.COLOR_BGR2GRAY)<100).astype(np.uint8)
  points=cv2.findNonZero(mask)
  if points is not None:
   x,y,w,h=cv2.boundingRect(points);crop=crop[max(0,y-2):min(crop.shape[0],y+h+2),max(0,x-2):min(crop.shape[1],x+w+2)]
  crop=cv2.copyMakeBorder(crop,4,4,4,4,cv2.BORDER_CONSTANT,value=(255,255,255));crops.append(crop)
 results,elapsed=engine.text_rec(crops)
 for definition,result in zip(doc['results'],results):definition.update({'text':result[0],'score':float(result[1])})
 out=folder/(path.stem+'-v2.json');out.write_text(json.dumps(doc,ensure_ascii=False,indent=2),encoding='utf-8');print(out.name,len(crops),elapsed,flush=True)
