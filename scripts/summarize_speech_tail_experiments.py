"""Late-energy comparisons: descriptive measurements, never automatic trimming."""
import json,re
from pathlib import Path
import numpy as np,soundfile as sf
from scipy.signal import stft
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
ROOT=Path(__file__).resolve().parents[1];OUT=ROOT/'artifacts/audio-audit-2026-12-08'
m=json.loads(re.search(r'= (\{.*\});',(ROOT/'src/data/speech-manifest.js').read_text(),re.S)[1]);ex=json.loads((OUT/'experiments/manifest.json').read_text())

def measure(path):
 y,sr=sf.read(path);hop=120;frame=480
 padded=np.pad(y,(frame//2,frame//2));rms=np.sqrt(np.mean(np.lib.stride_tricks.sliding_window_view(padded,frame)[::hop]**2,axis=1));t=np.arange(len(rms))*hop/sr;db=20*np.log10(np.maximum(rms,1e-12));peak=float(db.max());mainlast=int(np.flatnonzero(db>=peak-20)[-1]);end=float(t[mainlast]);tailmask=t>end+.08
 tailpeak=float(db[tailmask].max()) if tailmask.any() else -120
 ti=int(np.argmax(np.where(tailmask,db,-999)))
 mid=(t>end+.02)&(t<t[ti]-.015);gap=float(db[mid].min()) if mid.any() else tailpeak
 # Reporting indices only; -20dB envelope does not define the complete speech boundary.
 return {'duration':round(len(y)/sr,4),'mainEnvelopeEnd':round(end,3),'bodyPeakRmsDbfs':round(peak,1),'latePeakTime':round(float(t[ti]),3),'latePeakRmsDbfs':round(tailpeak,1),'lateRelativeDb':round(tailpeak-peak,1),'gapToLateRiseDb':round(tailpeak-gap,1)},(y,sr,t,db)

rows=[]
for key,r in m.items():
 a,_=measure(ROOT/r['src']);tones=re.findall('[1-5]',r['phonemes']);a.update(key=key,tone=int(tones[-1]),syllables=len(tones),src=r['src']);rows.append(a)
(OUT/'late-energy-metrics.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
summary={}
for mono in [False,True]:
 group={}
 for tone in range(1,6):
  selected=[r for r in rows if r['tone']==tone and (not mono or r['syllables']==1)]
  group[tone]={'n':len(selected),'lateEnergyAboveMinus40DbAndRises10Db':sum(r['lateRelativeDb']>-40 and r['gapToLateRiseDb']>10 for r in selected),'medianLateRelativeDb':round(float(np.median([r['lateRelativeDb'] for r in selected])),1) if selected else None}
 summary['mono' if mono else 'all']=group
(OUT/'late-energy-summary.json').write_text(json.dumps(summary,indent=2));print(json.dumps(summary,indent=2))
keylist=['脸|liǎn','做|zuò','干|gàn','说|shuō','说话|shuō huà','药|yào','要|yào','看|kàn','读|dú','念|niàn','几|jǐ','多少|duō shao','来|lái']
comparisons=[]
for key in keylist:
 r=next(r for r in rows if r['key']==key);print(json.dumps({k:r[k] for k in ['key','mainEnvelopeEnd','latePeakTime','lateRelativeDb','gapToLateRiseDb']},ensure_ascii=False));comparison={'key':key,'shipped':r}
 for e in ex:
  if e['key']!=key:continue
  a,_=measure(ROOT/e['path']);comparison[e['voice']+'_'+e['punctuation']]=a
 comparisons.append(comparison)
(OUT/'controlled-comparison.json').write_text(json.dumps(comparisons,ensure_ascii=False,indent=2))
# Figure uses three close readings and a clearly cut rising comparison.
keys=['脸|liǎn','干|gàn','几|jǐ','药|yào']
fig,axs=plt.subplots(3,4,figsize=(16,9),sharex=False)
for col,key in enumerate(keys):
 paths=[('Shipped MP3',ROOT/m[key]['src'])]+[(v+' / '+p,ROOT/next(e['path'] for e in ex if e['key']==key and e['voice']==v and e['punctuation']==p)) for v,p in [('zf_001','none'),('zm_010','period')]]
 for row,(label,path) in enumerate(paths):
  a,(y,sr,t,db)=measure(path);f,st,z=stft(y,sr,nperseg=512,noverlap=456,boundary=None);spect=20*np.log10(np.maximum(abs(z),1e-9));ax=axs[row,col];ax.pcolormesh(st,f,spect,shading='auto',cmap='magma',vmin=-95,vmax=-25);ax.set_ylim(0,8000);ax.set_xlim(0,1);ax.set_title(f"{key.split('|')[1]} · {label}",fontsize=11);ax.set_xlabel('Time (s)');ax.text(.98,.94,f"late / body {a['lateRelativeDb']} dB",color='white',ha='right',va='top',transform=ax.transAxes,fontsize=9)
  if col==0:ax.set_ylabel('Frequency (Hz)')
fig.suptitle('Word ending comparison: same reading, punctuation and voice changed\nLate signal is measured after a conservative envelope boundary; not a phonetic cutoff',fontsize=14);fig.tight_layout();fig.savefig(OUT/'controlled-comparison.png',dpi=150);plt.close(fig)
fig,axs=plt.subplots(2,2,figsize=(12,7))
for ax,key in zip(axs.flat,['脸|liǎn','干|gàn','几|jǐ','来|lái']):
 a,(y,sr,t,db)=measure(ROOT/m[key]['src']);ax.plot(t,db,color='#135c89',lw=2);ax.set_ylim(-100,-10);ax.set_xlim(0,1);ax.axvspan(a['mainEnvelopeEnd']+.08,len(y)/sr,color='#ee9743',alpha=.2);ax.set_title(key.split('|')[1],fontsize=16);ax.set_xlabel('Time (s)');ax.set_ylabel('RMS amplitude (dBFS)');ax.grid(alpha=.2)
fig.suptitle('Separate late sound after the main word: three reported examples vs. rising-tone lai\nOrange: inspection region, not an automatic cut point',fontsize=14);fig.tight_layout();fig.savefig(OUT/'reported-word-tails.png',dpi=160);plt.close(fig)
