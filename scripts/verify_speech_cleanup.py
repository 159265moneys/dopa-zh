"""Full independent decode and retained-prefix checks using the local original backup."""
import concurrent.futures,hashlib,importlib.util,json,subprocess
from pathlib import Path
import numpy as np,soundfile as sf
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'artifacts/audio-tail-fix-2026-12-08'
spec=importlib.util.spec_from_file_location('cleanup',ROOT/'scripts/clean_speech_tails.py');c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
m=c.catalogue()
if any(r.get('terminalRelease') for r in m.values()):
 import sys
 raise SystemExit(subprocess.run([sys.executable,str(ROOT/'scripts/verify_word_release.py')]).returncode)
baseline=json.loads((ROOT/'音声解析/tail-fix-v1/original-manifest.json').read_text());rows=[]
for key,record in m.items():
 edit=record['tailCleanup'];path=ROOT/record['src'];y,sr=sf.read(path);old=ROOT/'音声解析/tail-fix-v1'/Path(edit['originalSrc']).name;before,oldsr=sf.read(old)
 assert sr==oldsr==24000 and np.isfinite(y).all()
 assert record['phonemes']==baseline[key]['phonemes'] and record['pinyin']==baseline[key]['pinyin']
 assert hashlib.sha256(old.read_bytes()).hexdigest()==edit['originalSha256']
 effective=record.get('fricationCleanup') or edit
 if effective['applied']:
  n=effective['preservedFrames'];err=float(np.max(np.abs(y[:n]-before[:n])));assert err<=2**-23+1e-12;corr=float(np.corrcoef(y[:n],before[:n])[0,1]);assert corr>.999999999
 else:
  err=0;corr=1;assert path.read_bytes()==old.read_bytes()
 after=c.plan(key,record,y,sr);assert not after['candidate'],f'Remaining separated component: {key}'
 rows.append({'key':key,'applied':effective['applied'],'prefixMaxError':err,'prefixCorrelation':corr,'remainingSeparatedTail':after['candidate']})
def decode(src):
 r=subprocess.run(['ffmpeg','-nostdin','-v','error','-i',str(ROOT/src),'-f','null','-'],capture_output=True)
 assert r.returncode==0,(src,r.stderr.decode());return src
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:decoded=list(pool.map(decode,[r['src'] for r in m.values()]))
summary={'checked':len(rows),'processed':sum(r['applied'] for r in rows),'unchanged':sum(not r['applied'] for r in rows),'ffmpegDecoded':len(decoded),'remainingCandidates':sum(r['remainingSeparatedTail'] for r in rows),'maxPrefixError':max(r['prefixMaxError'] for r in rows),'minPrefixCorrelation':min(r['prefixCorrelation'] for r in rows),'humanListeningVerified':False}
(OUT/'verification.json').write_text(json.dumps({'summary':summary,'rows':rows},ensure_ascii=False,indent=2));print(json.dumps(summary,indent=2))
