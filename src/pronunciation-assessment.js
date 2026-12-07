// Provider-neutral boundary. No provider key is embedded in the web/native bundle.
export class PronunciationAssessment {
  constructor({endpoint=null,tokenProvider=null}={}) {this.endpoint=endpoint;this.tokenProvider=tokenProvider;}
  get available() {return Boolean(this.endpoint&&this.tokenProvider);}
  async assess({audio,hanzi,pinyin,signal}) {
    if(!this.available)throw new Error('assessment-not-configured');
    const token=await this.tokenProvider();const body=new FormData();body.append('audio',audio,'pronunciation');body.append('hanzi',hanzi);body.append('pinyin',pinyin);
    const response=await fetch(this.endpoint,{method:'POST',headers:{Authorization:`Bearer ${token}`},body,signal});
    if(!response.ok)throw new Error('assessment-unavailable');
    const result=await response.json();
    if(!Number.isFinite(result.accuracy)||result.accuracy<0||result.accuracy>100)throw new Error('invalid-assessment');
    return result;
  }
}
