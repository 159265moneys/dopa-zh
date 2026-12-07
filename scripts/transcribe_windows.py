"""Short overlapping local re-recognition for unresolved spans."""
import argparse,json,subprocess
from pathlib import Path
import numpy as np
import mlx_whisper
parser=argparse.ArgumentParser();parser.add_argument('spans',nargs='+',help='TRACK:START:END');parser.add_argument('--window',type=float,default=10);parser.add_argument('--language',default='zh');args=parser.parse_args()
out=Path('音声解析/windows');out.mkdir(parents=True,exist_ok=True)
durations={r['file']:r['seconds'] for r in json.loads(Path('音声解析/inventory.json').read_text())}
for span in args.spans:
    track,start,end=span.split(':');start=float(start);end=float(end);track=f'{int(track):03}';end=min(end,durations[f'{track}.mp3'])
    dest=out/f'{track}-{args.language}.json';rows=json.loads(dest.read_text()) if dest.exists() else []
    position=start
    while position<end:
        stop=min(end,position+args.window)
        if not any(r['start']==position and r['end']==stop for r in rows):
            raw=subprocess.check_output(['ffmpeg','-nostdin','-v','error','-ss',str(position),'-i',f'音声投入/音声/{track}.mp3','-t',str(stop-position),'-f','f32le','-ac','1','-ar','16000','pipe:1'])
            if not raw:break
            result=mlx_whisper.transcribe(np.frombuffer(raw,dtype=np.float32),path_or_hf_repo='mlx-community/whisper-turbo',task='transcribe',language=args.language,temperature=(0.0,.2,.4),condition_on_previous_text=False,word_timestamps=True,verbose=None)
            row={'start':position,'end':stop,'text':result['text'],'segments':result['segments']};rows.append(row)
            print(json.dumps({'track':track,**{k:row[k] for k in ['start','end','text']}},ensure_ascii=False),flush=True)
        position+=args.window-1
    rows.sort(key=lambda r:r['start']);temp=dest.with_suffix('.tmp');temp.write_text(json.dumps(rows,ensure_ascii=False,indent=2));temp.replace(dest)
