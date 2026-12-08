"""Verify all released word files against their retained source waveforms."""
from pathlib import Path
import concurrent.futures,hashlib,json,re,subprocess,struct
import numpy as np,soundfile as sf
ROOT=Path(__file__).resolve().parents[1]
def main():
 m=json.loads(re.search(r'= (\{.*\});',(ROOT/'src/data/speech-manifest.js').read_text(),re.S)[1]);rows=[]
 for key,r in m.items():
  e=r['terminalRelease'];source=ROOT/e['sourceSrc'];target=ROOT/r['src'];assert hashlib.sha256(source.read_bytes()).hexdigest()==e['sourceSha256']
  a,sr=sf.read(source);b,rate=sf.read(target);n=e['preservedFrames'];assert sr==rate==24000 and a.ndim==b.ndim==1
  error=float(np.max(abs(a[:n]-b[:n])));assert error<=2**-23+1e-12
  assert len(b)==round((e['trimEnd']+.04)*sr);assert np.count_nonzero(b[-960:])==0;assert np.max(abs(b))<=np.max(abs(a))+2**-23
  assert np.sum(b**2)<=np.sum(a**2)+1e-6
  rows.append({'key':key,'prefixMaxAbsoluteError':error,'duration':len(b)/sr,'fadeStart':e['fadeStart'],'decision':e['decision']})
 def decode(r):
  result=subprocess.run(['ffmpeg','-nostdin','-v','error','-i',str(ROOT/r['src']),'-f','null','-'],capture_output=True);assert result.returncode==0,(r['src'],result.stderr.decode());return 1
 with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:decoded=sum(pool.map(decode,m.values()))
 summary={'checked':len(rows),'decoded':decoded,'manual':sum(r['decision']=='reviewed-manual-boundary' for r in rows),'maxPrefixError':max(r['prefixMaxAbsoluteError'] for r in rows),'allTrailing40msSilent':True}
 out=ROOT/'artifacts/terminal-release-v3';out.mkdir(parents=True,exist_ok=True);(out/'verification.json').write_text(json.dumps({'summary':summary,'rows':rows},ensure_ascii=False,indent=2));print(json.dumps(summary,indent=2))
if __name__=='__main__':main()
