"""Per-word release shaping: preserve primary speech, gently end weak terminal release.
Silero speech activity is a boundary cross-check, not a pronunciation grader.
"""
from pathlib import Path
import argparse,hashlib,io,json,re,struct
import numpy as np,soundfile as sf,parselmouth,torch
from scipy.signal import resample_poly
from silero_vad import load_silero_vad,get_speech_timestamps
ROOT=Path(__file__).resolve().parents[1];REV='word-release-v3'
MANUAL={
 '大|dà':('7d0e7c205045277faa7cc9dfc41fbcd52ee18d82a9d55821a4acc7c718f1eff7',.615,.640),
 '给|gěi':('b08f281e672bdfc22d2384cfa7d83baf5664afb7017440765b28053f0c21eb46',.6225,.6475),
}
def wav(samples,sr):
 b=io.BytesIO();sf.write(b,samples,sr,format='WAV',subtype='PCM_24');return b.getvalue()
def pcm(wave):
 offset=12
 while offset+8<=len(wave):
  name,size=struct.unpack_from('<4sI',wave,offset);offset+=8
  if name==b'data':return wave[offset:offset+size]
  offset+=size+(size%2)
 raise ValueError('Missing PCM')
def make_plan(key,r,y,sr,model):
 frames=np.lib.stride_tricks.sliding_window_view(np.pad(y,(240,240)),480)[::120];rms=np.sqrt(np.mean(frames**2,axis=1));relative=20*np.log10(np.maximum(rms,1e-12)/rms.max());times=np.arange(len(rms))*.005
 pitch=parselmouth.Sound(y,sr).to_pitch_ac(time_step=.005,pitch_floor=65,pitch_ceiling=650,voicing_threshold=.45,silence_threshold=.005)
 pt=pitch.xs();pf=pitch.selected_array['frequency'];strength=pitch.selected_array['strength'];levels=np.interp(pt,times,relative)
 stable=(pf>0)&(strength>=.65)&(levels>=-35);voiced=float(pt[np.flatnonzero(stable)[-1]]) if stable.any() else 0
 energy=float(times[np.flatnonzero(relative>=-24)[-1]]);protected=max(voiced,energy)
 start=round((protected+.005)*sr)/sr;end=round((start+.025)*sr)/sr
 audio=torch.tensor(np.r_[resample_poly(y,2,3),np.zeros(8000)],dtype=torch.float32)
 ranges=get_speech_timestamps(audio,model,sampling_rate=16000,threshold=.4,min_speech_duration_ms=80,min_silence_duration_ms=80,speech_pad_ms=0,return_seconds=False)
 vad=ranges[-1]['end']/16000 if ranges else None
 sha=hashlib.sha256((ROOT/r['src']).read_bytes()).hexdigest();decision='automatic-protected-end';issue=None
 if key in MANUAL:
  expected,start,end=MANUAL[key];assert sha==expected,key;decision='reviewed-manual-boundary'
 elif vad is None:issue='no-vad-boundary'
 elif vad-end>.080001:issue='speech-boundary-disagreement'
 if start<.25 or end>=len(y)/sr-.02:issue='insufficient-terminal-room'
 retention=float(np.sum(y[:round(start*sr)]**2)/np.sum(y**2))
 if retention<.995:issue='energy-review-required'
 return {'key':key,'sourceSrc':r['src'],'sourceSha256':sha,'sourceDuration':len(y)/sr,'fadeStart':start,'trimEnd':end,'protectedEnd':protected,'voicedEnd':voiced,'energyEnd':energy,'vadEnd':vad,'retainedEnergyFraction':retention,'decision':decision,'issue':issue}
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--apply',action='store_true');args=parser.parse_args()
 manifest=ROOT/'src/data/speech-manifest.js';m=json.loads(re.search(r'= (\{.*\});',manifest.read_text(),re.S)[1])
 if any(r.get('terminalRelease') for r in m.values()):raise SystemExit('Release shaping is already present; do not process twice.')
 out=ROOT/'artifacts/terminal-release-v3';out.mkdir(parents=True,exist_ok=True);torch.set_num_threads(2);model=load_silero_vad();rows=[]
 for key,r in m.items():
  y,sr=sf.read(ROOT/r['src']);assert sr==24000 and y.ndim==1;rows.append(make_plan(key,r,y,sr,model))
 (out/'final-plan.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2));problems=[r for r in rows if r['issue']]
 print(json.dumps({'inspected':len(rows),'ready':len(rows)-len(problems),'problems':problems},ensure_ascii=False),flush=True)
 if not args.apply:return
 if problems:raise SystemExit('Review unresolved boundaries before applying')
 backup=ROOT/'音声解析/terminal-release-v3';backup.mkdir(parents=True,exist_ok=True);(backup/'manifest-before.json').write_text(json.dumps(m,ensure_ascii=False,indent=2))
 for row in rows:
  r=m[row['key']];source=ROOT/r['src'];y,sr=sf.read(source);n=round(row['fadeStart']*sr);end=round(row['trimEnd']*sr)
  changed=y[:end].copy();changed[n:]*=np.cos(np.linspace(0,np.pi/2,end-n))**2;changed=np.r_[changed,np.zeros(960)];assert np.array_equal(changed[:n],y[:n])
  encoded=wav(changed,sr);prefix=pcm(wav(y[:n],sr));assert pcm(encoded)[:n*3]==prefix
  filename='release-'+hashlib.sha256(encoded).hexdigest()[:24]+'.wav';target=ROOT/'assets/speech'/filename;target.write_bytes(encoded);decoded,rate=sf.read(target);error=float(np.max(abs(decoded[:n]-y[:n])));assert error<=2**-23+1e-12
  # Keep each prior edit's output for regression tests and already-open clients.
  if r.get('fricationCleanup',{}).get('applied'):r['fricationCleanup'].update(resultSrc=r['src'],resultDuration=r['duration'])
  elif r['tailCleanup']['applied']:r['tailCleanup'].update(resultSrc=r['src'],resultDuration=r['duration'])
  r['terminalRelease']={k:v for k,v in row.items() if k not in ['key','issue']};r['terminalRelease'].update(revision=REV,applied=True,paddingSeconds=.04,preservedFrames=n,preservedPrefixSha256=hashlib.sha256(prefix).hexdigest(),prefixMaxAbsoluteError=error)
  r.update(src='./assets/speech/'+filename,duration=len(decoded)/sr)
 manifest.write_text('// Chinese-only speech; per-word terminal release shaping.\nexport const SPEECH_MANIFEST = '+json.dumps(m,ensure_ascii=False,indent=2)+';\n')
 p=ROOT/'assets/speech/provenance.json';meta=json.loads(p.read_text());meta['wordReleaseShaping']={'revision':REV,'date':'2026-12-08','inspected':len(rows),'processed':len(rows),'manualExceptions':list(MANUAL),'fadeMs':25,'postSilenceMs':40,'method':'Per-word protected primary speech boundary from amplitude/periodicity, cross-checked by SileroVAD 6.3; PCM24 prefix retained. Two SHA-bound late-artifact exceptions.','validationScope':'Terminal release editing, not a global pronunciation certificate.'};meta['format']={'codec':'PCM24 WAV (active catalogue)','sampleRate':24000,'channels':1,'bitrate':576000};meta['audioBytes']=sum((ROOT/r['src']).stat().st_size for r in m.values());meta['minDuration']=min(r['duration'] for r in m.values());meta['maxDuration']=max(r['duration'] for r in m.values());p.write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n');print(json.dumps({'processed':len(m),'activeAudioBytes':meta['audioBytes']}),flush=True)
if __name__=='__main__':main()
