"""Read-only F0/envelope screening. A flag is not a pronunciation verdict."""
from pathlib import Path
import json,re
import numpy as np,soundfile as sf,parselmouth
from scipy.ndimage import median_filter
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'音声解析/pinyin-corpus/pitch-audit';OUT.mkdir(parents=True,exist_ok=True)
manifest=json.loads((ROOT/'assets/pinyin-speech/audio-provenance.json').read_text())
rows=[]

def analyze(key,record):
 y,sr=sf.read(ROOT/record['src']);y=y.mean(axis=1)if y.ndim>1 else y
 pitch=parselmouth.Sound(y,sr).to_pitch_ac(time_step=.005,pitch_floor=65,pitch_ceiling=650,silence_threshold=.025,voicing_threshold=.5)
 t=pitch.xs();f=pitch.selected_array['frequency'];strength=pitch.selected_array['strength'];half=int(sr*.0125)
 energy=np.array([np.sqrt(np.mean(y[max(0,int(x*sr)-half):min(len(y),int(x*sr)+half)]**2))for x in t]);peak=max(energy.max(),1e-12)
 voiced=(f>0)&(energy>peak*.04)&(strength>.5);indices=np.flatnonzero(voiced);tones=re.search(r'-([1-4])$',key);tone=int(tones[1])if tones else None;flags=[]
 info={'id':key,'tone':tone,'duration':len(y)/sr,'voicedFrames':len(indices),'source':record['provenanceId'],'src':record['src']}
 if len(indices)>=12:
  hz=f[indices];semitones=12*np.log2(hz);smooth=median_filter(semitones,size=5,mode='nearest');head=max(3,len(smooth)//5)
  delta=float(np.median(smooth[-head:])-np.median(smooth[:head]));span=float(np.percentile(smooth,95)-np.percentile(smooth,5));median=float(np.median(hz))
  info.update(firstHz=float(2**(np.median(smooth[:head])/12)),lastHz=float(2**(np.median(smooth[-head:])/12)),medianHz=median,endpointChangeSemitones=delta,centralSpanSemitones=span)
  if tone==1 and(abs(delta)>4 or span>8):flags.append('tone1-wide-contour')
  if tone==2 and delta< -2.5:flags.append('tone2-descending-endpoints')
  if tone==4 and delta>2.5:flags.append('tone4-rising-endpoints')
  if median<80 or median>550:flags.append('unusual-median-f0')
 else:flags.append('insufficient-reliable-f0')
 # Look for two substantial lobes separated by a >=120ms quiet interval.
 # Weak final noise is reported separately; this criterion does not trim audio.
 frame=max(1,int(sr*.01));e=np.array([np.sqrt(np.mean(y[i:i+frame]**2))for i in range(0,len(y),frame)]);maxe=max(e.max(),1e-12);active=e>maxe*.03
 gaps=[];start=None
 for j,a in enumerate(active):
  if not a and start is None:start=j
  if a and start is not None:
   if start>0 and j-start>=12 and active[:start].any():
    before=float(e[:start].max());after=float(e[j:].max());gaps.append({'start':start*.01,'end':j*.01,'seconds':(j-start)*.01,'beforeRelativeDb':20*np.log10(max(before/maxe,1e-12)),'afterRelativeDb':20*np.log10(max(after/maxe,1e-12))})
   start=None
 strong=[g for g in gaps if min(g['beforeRelativeDb'],g['afterRelativeDb'])> -18]
 if strong:flags.append('two-strong-lobes-after-quiet-gap')
 info.update(gaps=gaps,strongGaps=strong,flags=flags)
 return info,(y,sr,t,np.where(voiced,f,np.nan),energy)

for i,(key,record)in enumerate(manifest.items()):
 row,_=analyze(key,record);rows.append(row)
 if(i+1)%300==0:print('screened',i+1,flush=True)
(OUT/'metrics.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2)+'\n')
counts={flag:sum(flag in row['flags']for row in rows)for flag in sorted(set(f for r in rows for f in r['flags']))}
summary={'files':len(rows),'method':'Praat autocorrelation 65–650Hz,5ms hop; energetic reliable voiced frames; median-smoothed endpoints and percentile range; RMS strong-lobe screen. These are screening candidates, not tone/phone correctness judgments.','flagCounts':counts,'flaggedFiles':sum(bool(r['flags'])for r in rows),'humanListeningReviewed':False,'selected':[r for r in rows if r['flags']]}
(OUT/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
# Candidate overview; avoid assuming that creaky T3 or weak devoiced endings are faulty.
selected=sorted([r for r in rows if r['strongGaps']],key=lambda r:-max(min(g['beforeRelativeDb'],g['afterRelativeDb'])for g in r['strongGaps']))[:8]
selected+= [r for r in rows if r['flags']and not r['strongGaps']][:8]
for batch in range((len(selected)+7)//8):
 portion=selected[batch*8:(batch+1)*8];fig,axs=plt.subplots(4,2,figsize=(14,12));
 for ax,row in zip(axs.flat,portion):
  r,(y,sr,t,f,e)=analyze(row['id'],manifest[row['id']]);ax.plot(np.arange(len(y))/sr,y,color='#1a648a',lw=.5);ax.set_title(row['id']+' · '+', '.join(row['flags']),fontsize=9);ax.set_xlim(0,len(y)/sr);ax.set_xlabel('seconds')
  for g in r['gaps']:ax.axvspan(g['start'],g['end'],color='orange',alpha=.2)
  second=ax.twinx();second.plot(t,f,'.',color='#b54040',ms=1.5);second.set_ylim(60,650);second.set_ylabel('F0 Hz')
 for ax in axs.flat[len(portion):]:ax.axis('off')
 fig.suptitle('Screening candidates: waveform and F0 (not automatic failure labels)');fig.tight_layout();fig.savefig(OUT/f'candidates-{batch+1}.png',dpi=140);plt.close(fig)
fig,axs=plt.subplots(2,2,figsize=(12,7))
for ax,key in zip(axs.flat,['py-san-1','py-bang-4','py-zhu-2','py-zhu-4']):
 row,(y,sr,t,f,e)=analyze(key,manifest[key]);ax.plot(np.arange(len(y))/sr,y,color='#1a648a',lw=.6);ax.set_title(key+' · '+manifest[key]['provenanceId']);ax.set_xlim(0,len(y)/sr);second=ax.twinx();second.plot(t,f,'.',color='#b54040',ms=2);second.set_ylim(60,650);second.set_ylabel('F0 Hz');ax.set_xlabel('seconds')
fig.suptitle('Separately licensed replacement recordings: waveform and estimated F0');fig.tight_layout();fig.savefig(OUT/'replacements.png',dpi=150);plt.close(fig)
print(json.dumps({'files':len(rows),'flagCounts':counts,'flagged':summary['flaggedFiles'],'strongGapIds':[r['id']for r in rows if r['strongGaps']]},ensure_ascii=False),flush=True)
