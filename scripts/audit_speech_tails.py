"""Read-only acoustic screening of shipped voices; flags are not phonetic verdicts."""
from pathlib import Path
import json,re,hashlib
import numpy as np
import soundfile as sf
import parselmouth
from scipy.signal import stft
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts/audio-audit-2026-12-08';OUT.mkdir(parents=True,exist_ok=True)
manifest=json.loads(re.search(r'= (\{.*\});', (ROOT/'src/data/speech-manifest.js').read_text(),re.S)[1])

def measures(path):
    y,sr=sf.read(path);y=np.asarray(y,dtype=float)
    if y.ndim>1:y=y.mean(axis=1)
    pitch=parselmouth.Sound(y,sr).to_pitch_ac(time_step=.005,pitch_floor=65,pitch_ceiling=650,voicing_threshold=.45,silence_threshold=.015)
    ts=pitch.xs();freq=pitch.selected_array['frequency'];strength=pitch.selected_array['strength']
    half=int(sr*.015)
    rms=np.array([np.sqrt(np.mean(y[max(0,int(t*sr)-half):min(len(y),int(t*sr)+half)]**2)) for t in ts])
    db=20*np.log10(np.maximum(rms,1e-12));peakdb=float(db.max());threshold=max(-55,peakdb-35)
    active=db>threshold;voiced=(freq>0)&active
    vi=np.flatnonzero(voiced);ai=np.flatnonzero(active)
    lastvoice=float(ts[vi[-1]]) if len(vi) else None
    lastactive=float(ts[ai[-1]]) if len(ai) else None
    tail=max(0,lastactive-lastvoice) if lastvoice is not None else None
    # Separate post-voicing energy is screening evidence only. Includes naturally devoiced rhyme.
    trailing=active & (ts>(lastvoice or 0))
    f,t,z=stft(y,sr,nperseg=512,noverlap=392,boundary=None)
    power=abs(z)**2;flat=np.exp(np.mean(np.log(np.maximum(power,1e-20)),axis=0))/np.maximum(np.mean(power,axis=0),1e-20)
    high=power[f>3000].sum(axis=0)/np.maximum(power.sum(axis=0),1e-20)
    tailmask=(t>(lastvoice or 0)+.02)&(t<=(lastactive or 0))
    bodymask=(t>=(lastvoice or 0)-.15)&(t<=(lastvoice or 0)-.03)
    def mean(v,mask):return round(float(np.mean(v[mask])),4) if mask.any() else None
    row={'duration':round(len(y)/sr,4),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'peakRmsDbfs':round(peakdb,2),'activityThresholdDbfs':round(threshold,2),
         'lastVoicedSec':round(lastvoice,4) if lastvoice else None,'lastActiveSec':round(lastactive,4) if lastactive else None,'postVoicingActiveMs':round(tail*1000,1) if tail is not None else None,
         'activeUnvoicedTailMs':round(trailing.sum()*.005*1000,1),'tailMeanDbfs':round(float(db[trailing].mean()),2) if trailing.any() else None,
         'tailFlatness':mean(flat,tailmask),'bodyFlatness':mean(flat,bodymask),'tailHighFrequencyRatio':mean(high,tailmask),'bodyHighFrequencyRatio':mean(high,bodymask)}
    return row,(y,sr,ts,freq,db)

rows=[];details={}
for key,rec in manifest.items():
    row,detail=measures(ROOT/rec['src']);tones=re.findall('[1-5]',rec['phonemes'])
    row.update(key=key,src=rec['src'],tone=int(tones[-1]) if tones else 0,syllables=len(tones));rows.append(row)
    if key in ['去|qù','大|dà','在|zài','是|shì','看|kàn','干|gàn','干|gān','还|huán','还|hái','来|lái','谁|shéi','头|tóu']:details[key]=detail

def group_summary(items):
    result={}
    for tone in range(1,6):
        group=[r for r in items if r['tone']==tone];tails=[r['postVoicingActiveMs'] for r in group if r['postVoicingActiveMs'] is not None]
        result[str(tone)]={'n':len(group),'medianPostVoicingMs':round(float(np.median(tails)),1) if tails else None,'tailAtLeast80ms':sum(v>=80 for v in tails),'tailAtLeast120ms':sum(v>=120 for v in tails),'tailAtLeast180ms':sum(v>=180 for v in tails)}
    return result
summary={'files':len(rows),'method':'Praat autocorrelation pitch 65–650 Hz; 5 ms hop; active RMS > max(-55 dBFS, peakRMS-35dB); tail is last active minus last voiced. Screening, not breath or extra-syllable diagnosis.', 'all':group_summary(rows),'monosyllables':group_summary([r for r in rows if r['syllables']==1]),'selected':[r for r in rows if r['key'] in details]}
(OUT/'metrics.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2))
(OUT/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2))
# Show raw amplitude, harmonics and pitch together. No suppression or trimming.
sets=[['去|qù','来|lái','干|gàn','干|gān'],['是|shì','谁|shéi','看|kàn','还|huán'],['在|zài','头|tóu','大|dà','还|hái']]
for batch,keys in enumerate(sets,1):
    fig,axs=plt.subplots(3,4,figsize=(16,8),sharex='col',height_ratios=[1,2,1]);fig.patch.set_facecolor('white')
    for col,key in enumerate(keys):
        y,sr,ts,freq,db=details[key];r=next(v for v in rows if v['key']==key);title=key.split('|')[1]+f" (tone {r['tone']})"
        axs[0,col].plot(np.arange(len(y))/sr,y,lw=.5,color='#1766a3');axs[0,col].set_title(title);axs[0,col].set_ylim(-.6,.6)
        f,t,z=stft(y,sr,nperseg=512,noverlap=456,boundary=None);spec=20*np.log10(np.maximum(abs(z),1e-8));axs[1,col].pcolormesh(t,f,spec,shading='auto',cmap='magma',vmin=-85,vmax=-25);axs[1,col].set_ylim(0,8000)
        fv=np.where(freq>0,freq,np.nan);axs[2,col].plot(ts,fv,'.-',ms=2,lw=.5,color='#d04c24');axs[2,col].set_ylim(50,650);axs[2,col].set_xlabel('Time (s)')
        for ax in axs[:,col]:
            ax.set_xlim(0,len(y)/sr)
            if r['lastVoicedSec']:ax.axvline(r['lastVoicedSec'],c='#24a88a',lw=1,ls='--')
        axs[2,col].text(.98,.9,f"tail screen: {r['postVoicingActiveMs']:.0f} ms",ha='right',transform=axs[2,col].transAxes,fontsize=9)
    axs[0,0].set_ylabel('Amplitude');axs[1,0].set_ylabel('Frequency (Hz)');axs[2,0].set_ylabel('F0 (Hz)')
    fig.suptitle('Shipped audio: waveform / spectrogram / F0\nDashed line: last voiced frame; not a trimming recommendation',fontsize=14);fig.tight_layout();fig.savefig(OUT/f'comparison-{batch}.png',dpi=150);plt.close(fig)
print(json.dumps({k:v for k,v in summary.items() if k!='selected'},ensure_ascii=False,indent=2))
print(json.dumps(summary['selected'],ensure_ascii=False,indent=2))
