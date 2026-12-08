"""Apply two individually reviewed terminal-frication boundaries; never blanket-trim speech."""
from pathlib import Path
import hashlib,io,json,re,struct
import numpy as np,soundfile as sf
ROOT=Path(__file__).resolve().parents[1]
REV='terminal-frication-v2'
REVIEWED={
 '难|nán':('4244cc20dbdcca76dcb2b9eb8902d59dd04fe201c750a67aa7fada970465805a',.640,.665,'aperiodic-frication-after-nasal'),
 '明白|míng bai':('343602acc7ad0703a0218225a478c3de0a7dcafbed3ae851f3bb29c895e549e5',.800,.830,'weak-terminal-decay'),
}
def pcm(wave):
 offset=12
 while offset+8<=len(wave):
  name,size=struct.unpack_from('<4sI',wave,offset);offset+=8
  if name==b'data':return wave[offset:offset+size]
  offset+=size+(size%2)
 raise ValueError('No WAVE data')
def wav(y,sr):
 b=io.BytesIO();sf.write(b,y,sr,format='WAV',subtype='PCM_24');return b.getvalue()
def main():
 path=ROOT/'src/data/speech-manifest.js';catalogue=json.loads(re.search(r'= (\{.*\});',path.read_text(),re.S)[1])
 for key,(expected,start,end,reason) in REVIEWED.items():
  r=catalogue[key]
  if r.get('fricationCleanup',{}).get('revision')==REV:r['fricationCleanup']['applied']=True;continue
  original=ROOT/r['src'];source=original.read_bytes();assert hashlib.sha256(source).hexdigest()==expected,key
  y,sr=sf.read(io.BytesIO(source));assert sr==24000 and y.ndim==1
  n=int(round(start*sr));stop=int(round(end*sr));result=y[:stop].copy();result[n:]*=np.cos(np.linspace(0,np.pi/2,stop-n))**2;result=np.concatenate([result,np.zeros(int(.04*sr))]);assert np.array_equal(result[:n],y[:n])
  data=wav(result,sr);preserved=pcm(wav(y[:n],sr));assert pcm(data)[:n*3]==preserved
  filename='frication-'+hashlib.sha256(data).hexdigest()[:24]+'.wav';output=ROOT/'assets/speech'/filename;output.write_bytes(data)
  decoded,rate=sf.read(output);err=float(np.max(abs(decoded[:n]-y[:n])));assert err<=2**-23+1e-12
  r['fricationCleanup']={'revision':REV,'applied':True,'sourceSrc':r['src'],'sourceSha256':expected,'sourceDuration':len(y)/sr,'fadeStart':start,'trimEnd':end,'paddingSeconds':.04,'preservedFrames':n,'preservedPrefixSha256':hashlib.sha256(preserved).hexdigest(),'prefixMaxAbsoluteError':err,'reason':reason}
  r['src']='./assets/speech/'+filename;r['duration']=len(result)/sr
 path.write_text('// Chinese-only synthesis; individually cleaned end components.\nexport const SPEECH_MANIFEST = '+json.dumps(catalogue,ensure_ascii=False,indent=2)+';\n')
 p=ROOT/'assets/speech/provenance.json';meta=json.loads(p.read_text());meta['terminalFricationCleanup']={'revision':REV,'date':'2026-12-08','inspected':1002,'additionalFiles':len(REVIEWED),'method':'Individually reviewed cosine fades after voiced/nasal content. Main waveform preserved at PCM24 precision.','speechNoiseMixGuardMs':200};meta['audioBytes']=sum((ROOT/r['src']).stat().st_size for r in catalogue.values());meta['minDuration']=min(r['duration'] for r in catalogue.values());meta['maxDuration']=max(r['duration'] for r in catalogue.values());p.write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
 print('Applied terminal frication edits:',len(REVIEWED))
if __name__=='__main__':main()
