"""Resumeable, local-only full-book ASR; no audio is uploaded."""
import argparse
import json
import time
from pathlib import Path
import mlx_whisper

parser=argparse.ArgumentParser()
parser.add_argument('--output',type=Path,default=Path('音声解析/full'))
parser.add_argument('--language',choices=['ja','zh','auto'],default='auto')
parser.add_argument('--start',type=int,default=1)
parser.add_argument('--end',type=int,default=94)
args=parser.parse_args();args.output.mkdir(parents=True,exist_ok=True)
root=Path('音声投入/音声')
for n in range(args.start,args.end+1):
    file=root/f'{n:03}.mp3';output=args.output/f'{n:03}-{args.language}.json'
    if output.exists():
        continue
    started=time.monotonic();options={'task':'transcribe'}
    if args.language!='auto':options['language']=args.language
    result=mlx_whisper.transcribe(str(file),path_or_hf_repo='mlx-community/whisper-turbo',
        condition_on_previous_text=False,word_timestamps=True,temperature=0.0,
        initial_prompt='中国語・日本語の単語教材。中文简体字、日本語の意味。',verbose=None,**options)
    result['source']={'file':str(file),'model':'mlx-community/whisper-turbo','reviewed':False}
    temporary=output.with_suffix('.partial');temporary.write_text(json.dumps(result,ensure_ascii=False,indent=2));temporary.replace(output)
    print(json.dumps({'track':n,'language':args.language,'seconds':round(time.monotonic()-started,1),'segments':len(result['segments'])}),flush=True)
