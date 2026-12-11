from pathlib import Path
import json,re,sys
import cv2,numpy as np
sys.path.insert(0,str(Path('.local-share/ocr').resolve()))
from rapidocr_onnxruntime import RapidOCR
folder=Path('docs/sources/heze-directory')
def groups(values):
 result=[]
 for value in values:
  if not result or value-result[-1][-1]>1:result.append([int(value)])
  else:result[-1].append(int(value))
 return [int(round(sum(g)/len(g))) for g in result]
def line_ys(gray,x0=0,x1=None):
 if x1 is None:x1=gray.shape[1]
 return groups(np.where((gray[:,x0:x1]<160).sum(axis=1)>(x1-x0)*.7)[0])
engine=RapidOCR(intra_op_num_threads=2,inter_op_num_threads=2)
for path in sorted(folder.glob('article-*-image-*.jpg')):
 if path.name.startswith('article-1') and (folder/(path.stem+'-ocr.json')).exists():continue
 image=cv2.imdecode(np.fromfile(path,dtype=np.uint8),cv2.IMREAD_COLOR)
 gray=cv2.cvtColor(image,cv2.COLOR_BGR2GRAY);h,w=gray.shape
 binary=(gray<100).astype(np.uint8)*255
 vert=cv2.morphologyEx(binary,cv2.MORPH_OPEN,np.ones((max(40,h//8),1),np.uint8))
 xs=groups(np.where((vert>0).sum(axis=0)>h*.5)[0]);ys=line_ys(gray) if path.name.startswith('article-1') else groups(np.where((gray<100).sum(axis=1)>w*.7)[0])
 if path.name.startswith('article-1'):
  step=int(np.median(np.diff(ys)))
  if h-ys[-1]>step*.75:ys.append(min(h-1,ys[-1]+step))
  leftys=line_ys(gray,2,xs[1]-2)
  if leftys[-1]<ys[-1]:leftys.append(ys[-1])
  defs=[];crops=[]
  for row in range(2,len(ys)-1):
   top,bottom=ys[row:row+2];mid=(top+bottom)/2
   ltop=max((v for v in leftys if v<=mid),default=top)
   lbottom=min((v for v in leftys if v>mid),default=bottom)
   for key,box in [('name',[xs[0]+3,ltop+3,xs[1]-3,lbottom-3]),('phone',[xs[1]+3,top+3,xs[2]-3,bottom-3]),('destinations',[xs[2]+3,top+3,xs[3]-3,bottom-3])]:
    x0,y0,x1,y1=box
    crops.append(image[y0:y1,x0:x1].copy());defs.append({'row':row-1,'field':key,'box':box})
 else:
  defs=[];crops=[]
  for row in range(len(ys)-1):
   top,bottom=ys[row:row+2]
   for col in range(len(xs)-1):
    if (row in [0,7,9,17,20,26] and col<2) or (row==16 and col>=6) or(row==25 and col>=7):continue
    for key,y0,y1 in [('name',top+3,top+29),('phone',top+28,bottom-3)]:
     box=[xs[col]+3,y0,xs[col+1]-3,y1]
     crops.append(image[y0:y1,box[0]:box[2]].copy());defs.append({'row':row+1,'col':col+1,'field':key,'box':box})
 results,elapsed=engine.text_rec(crops)
 for definition,result in zip(defs,results):definition.update({'text':result[0],'score':float(result[1])})
 (folder/(path.stem+'-ocr.json')).write_text(json.dumps({'image':path.name,'xs':xs,'ys':ys,'results':defs},ensure_ascii=False,indent=2),encoding='utf-8')
 print(path.name,len(defs),elapsed,flush=True)
