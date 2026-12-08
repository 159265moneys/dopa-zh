"""Inspect every voice; attenuate only a separated late lobe in a reviewed quiet gap.
No global duration trim, pitch shift, normalization, leading trim, or main-speech denoising.
"""
import argparse,hashlib,io,json,re,struct,subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts/audio-tail-fix-2026-12-08';OUT.mkdir(parents=True,exist_ok=True)
BACKUP=ROOT/'音声解析/tail-fix-v1';BACKUP.mkdir(parents=True,exist_ok=True)
REV='isolated-tail-v1'
# Individually inspected rhotic final; the complete main rhotic region precedes this gap.
REVIEWED_RHOTIC={('哪儿|nǎr','523c001e649bcdda21025a85fe6caf53b9adb41d27ccf980d5e724f05ee09fe9'):(.6375,.6525)}

def catalogue():return json.loads(re.search(r'= (\{.*\});',(ROOT/'src/data/speech-manifest.js').read_text(),re.S)[1])
def rms(y,sr):
 frame=int(sr*.02);hop=int(sr*.005);frames=np.lib.stride_tricks.sliding_window_view(np.pad(y,(frame//2,frame//2)),frame)[::hop]
 db=20*np.log10(np.maximum(np.sqrt(np.mean(frames**2,axis=1)),1e-12));return np.arange(len(db))*hop/sr,db

def plan(key,record,y,sr):
 t,db=rms(y,sr);peak=float(db.max());main=float(t[np.flatnonzero(db>=peak-20)[-1]])
 tail=t>main+.08
 ti=int(np.argmax(np.where(tail,db,-999)));late=float(db[ti]);between=(t>main+.02)&(t<t[ti]-.015)
 vi=int(np.argmin(np.where(between,db,999))) if between.any() else ti
 gap=float(db[vi]);tonecodes=re.findall('[1-5]',record['phonemes'])
 candidate=bool(tail.any() and late-peak>-50 and late-gap>=8)
 row={'key':key,'src':record['src'],'originalDuration':len(y)/sr,'originalSha256':hashlib.sha256((ROOT/record['src']).read_bytes()).hexdigest(),
  'syllables':len(tonecodes),'mainEnvelopeEnd':main,'latePeakTime':float(t[ti]),'lateRelativeDb':late-peak,'gapRelativeDb':gap-peak,'gapRiseDb':late-gap,'candidate':candidate,'applied':False,'reason':'no-separated-late-component'}
 if not candidate:return row
 row['reason']='needs-review'
 reviewed_rhotic=REVIEWED_RHOTIC.get((key,row['originalSha256']))
 if len(tonecodes)!=1 or ('R' in record['phonemes'] and not reviewed_rhotic):row['reason']='complex-final-review';return row
 safe=(t>=main+.045)&(t<=t[ti]-.035)
 if not safe.any():row['reason']='insufficient-gap-review';return row
 vi=int(np.argmin(np.where(safe,db,999)))
 fade_start=int(round((float(t[vi])-.0075)*sr));trim_end=fade_start+int(round(.015*sr))
 quiet=(t>=t[vi]-.015)&(t<=t[vi]+.015)
 if main<.25 or t[vi]-main<.04 or t[ti]<len(y)/sr-.2 or t[ti]-t[vi]<.035 or np.max(db[quiet])>peak-36:
  row['reason']='insufficient-gap-review';return row
 if np.max(abs(y[fade_start:trim_end]))>np.max(abs(y))*.035:row['reason']='gap-impulse-review';return row
 if reviewed_rhotic and (abs(fade_start/sr-reviewed_rhotic[0])>1/sr or abs(trim_end/sr-reviewed_rhotic[1])>1/sr):row['reason']='reviewed-boundary-mismatch';return row
 row.update(applied=True,reason='reviewed-rhotic-gap' if reviewed_rhotic else 'separate-late-lobe',fadeStart=fade_start/sr,trimEnd=trim_end/sr,paddingSeconds=.04,preservedFrames=fade_start,
  retainedEnergyFraction=float(np.sum(y[:fade_start]**2)/np.sum(y**2)))
 return row

def wave_bytes(y,sr):
 b=io.BytesIO();sf.write(b,y,sr,format='WAV',subtype='PCM_24');return b.getvalue()
def pcm_chunk(data):
 pos=12
 while pos+8<=len(data):
  label,size=struct.unpack_from('<4sI',data,pos);pos+=8
  if label==b'data':return data[pos:pos+size]
  pos+=size+(size%2)
 raise ValueError('No PCM chunk')

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');args=parser.parse_args();m=catalogue()
 if any('tailCleanup' in r for r in m.values()):raise SystemExit('Already processed. Use the saved original manifest for a separately reviewed revision.')
 rows=[]
 for key,record in m.items():
  y,sr=sf.read(ROOT/record['src']);assert sr==24000 and y.ndim==1
  rows.append(plan(key,record,y,sr))
 (OUT/'plan.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
 summary={'inspected':len(rows),'candidates':sum(r['candidate'] for r in rows),'approved':sum(r['applied'] for r in rows),'review':[r for r in rows if r['candidate'] and not r['applied']]}
 (OUT/'plan-summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2));print(json.dumps(summary,ensure_ascii=False,indent=2),flush=True)
 if not args.apply:return
 if summary['review']:raise SystemExit('Unresolved candidates: do not publish an incomplete pass')
 baseline=BACKUP/'original-manifest.json'
 if not baseline.exists():baseline.write_text(json.dumps(m,ensure_ascii=False,indent=2))
 changed=[]
 for row in rows:
  record=m[row['key']];source=ROOT/record['src'];original=source.read_bytes();saved=BACKUP/source.name
  if not saved.exists():saved.write_bytes(original)
  assert hashlib.sha256(saved.read_bytes()).hexdigest()==row['originalSha256']
  cleanup={'revision':REV,'applied':row['applied'],'originalDuration':row['originalDuration'],'originalSrc':record['src'],'originalSha256':row['originalSha256'],
   'fadeStart':None,'trimEnd':None,'paddingSeconds':0}
  if row['applied']:
   y,sr=sf.read(io.BytesIO(original));start=row['preservedFrames'];end=int(round(row['trimEnd']*sr));padding=int(round(row['paddingSeconds']*sr))
   result=y[:end].copy();result[start:end]*=np.cos(np.linspace(0,np.pi/2,end-start))**2
   result=np.concatenate([result,np.zeros(padding)])
   assert np.array_equal(result[:start],y[:start])
   data=wave_bytes(result,sr);original_prefix=pcm_chunk(wave_bytes(y[:start],sr));assert pcm_chunk(data)[:start*3]==original_prefix
   name='tail-'+hashlib.sha256(data).hexdigest()[:24]+'.wav';destination=ROOT/'assets/speech'/name;destination.write_bytes(data)
   decoded,rate=sf.read(destination);assert rate==sr and len(decoded)==len(result);maxerror=float(np.max(abs(decoded[:start]-y[:start])));assert maxerror<=2**-23+1e-12
   cleanup.update(fadeStart=start/sr,trimEnd=end/sr,paddingSeconds=padding/sr,preservedFrames=start,preservedPrefixSha256=hashlib.sha256(original_prefix).hexdigest(),prefixMaxAbsoluteError=maxerror)
   record.update(src='./assets/speech/'+name,duration=len(decoded)/sr)
   changed.append({'original':str(source),'replacement':str(destination)})
  record['tailCleanup']=cleanup
 (OUT/'applied-ledger.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
 (ROOT/'src/data/speech-manifest.js').write_text('// Chinese-only synthesis; separated late artifacts individually cleaned.\nexport const SPEECH_MANIFEST = '+json.dumps(m,ensure_ascii=False,indent=2)+';\n')
 # Keep old URLs during updates so an already-open client cannot lose audio.
 # The current catalogue exclusively selects the cleaned replacements.
 provenance=ROOT/'assets/speech/provenance.json';p=json.loads(provenance.read_text());p['tailCleanup']={'revision':REV,'date':'2026-12-08','inspected':len(rows),'processed':len(changed),'unchanged':len(rows)-len(changed),'method':'Per-file separated late lobe; 15ms fade in quiet gap; 40ms silence; original pre-fade PCM preserved at PCM24 precision.','legacyCompatibilityFiles':len(changed),'processedFormat':{'codec':'PCM_24 WAV','sampleRate':24000,'channels':1},'allFilesHumanListeningReviewed':False}
 p['format']['codec']='MP3 or PCM24 WAV';p['format']['bitrate']='MP3: 64000; WAV: 576000';p['audioBytes']=sum((ROOT/r['src']).stat().st_size for r in m.values());p['minDuration']=min(r['duration'] for r in m.values());p['maxDuration']=max(r['duration'] for r in m.values());provenance.write_text(json.dumps(p,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({'processed':len(changed),'unchanged':len(m)-len(changed),'audioBytes':p['audioBytes']}))
if __name__=='__main__':main()
