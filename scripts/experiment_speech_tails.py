"""Controlled local-only voice/punctuation comparisons, never changes shipped assets."""
from pathlib import Path
import os,json,re
os.environ['HF_HUB_DISABLE_TELEMETRY']='1'
os.environ['HF_HUB_OFFLINE']='1'
import torch,numpy as np,soundfile as sf
from kokoro import KPipeline
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'artifacts/audio-audit-2026-12-08/experiments';OUT.mkdir(parents=True,exist_ok=True)
manifest=json.loads(re.search(r'= (\{.*\});',(ROOT/'src/data/speech-manifest.js').read_text(),re.S)[1])
keys=['脸|liǎn','做|zuò','干|gàn','说|shuō','说话|shuō huà','药|yào','要|yào','看|kàn','读|dú','念|niàn','来|lái','干|gān','几|jǐ','多少|duō shao']
torch.set_num_threads(4);pipeline=KPipeline(lang_code='z',repo_id='hexgrad/Kokoro-82M-v1.1-zh',device='cpu');rows=[]
existing=json.loads((OUT/'manifest.json').read_text()) if (OUT/'manifest.json').exists() else []
units=[(f'word-{i:02}',key,manifest[key]['phonemes']) for i,key in enumerate(keys)]
units +=[(f'ma-{tone}',f'ma tone {tone}',f'ㄇㄚ{tone}.') for tone in range(1,5)]
for name,key,phonemes in units:
 for voice,punctuation in [('zf_001','period'),('zf_001','none'),('zm_010','period')]:
  phones=phonemes if punctuation=='period' else phonemes.rstrip('.')
  old=next((r for r in existing if r['key']==key and r['voice']==voice and r['punctuation']==punctuation),None)
  if old and (ROOT/old['path']).exists():rows.append(old);continue
  torch.manual_seed(420);result=next(pipeline.generate_from_tokens(phones,voice=voice,speed=1.0));audio=result.audio.detach().cpu().numpy();path=OUT/f'{name}-{voice}-{punctuation}.wav';sf.write(path,audio,24000,subtype='PCM_24')
  durations=result.pred_dur.tolist();tokens=['BOS',*phones,'EOS'];cum=np.cumsum([0,*durations])/40
  rows.append({'key':key,'voice':voice,'punctuation':punctuation,'phonemes':phones,'path':str(path.relative_to(ROOT)),'duration':len(audio)/24000,'predictedTokens':[{'token':token,'from':float(cum[i]),'to':float(cum[i+1])} for i,token in enumerate(tokens)]})
  print(key,voice,punctuation,len(audio)/24000,flush=True)
(OUT/'manifest.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
