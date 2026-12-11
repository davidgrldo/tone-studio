// Retain only chord evidence, never microphone samples. Confidence is a template
// fit score, not a calibrated probability. Timing uses the monotonic UI clock.
export class MicStability {
  constructor(){this.reset();}
  reset(){this.chord='N';this.candidate='';this.since=0;this.count=0;this.supportedAt=null;}
  update(event,now){
    const label=event?.chord||'N';
    const reliable=label==='N'||Number.isFinite(event?.confidence)&&event.confidence>=.72;
    const candidate=reliable?label:'?';
    if(candidate!==this.candidate){this.candidate=candidate;this.since=now;this.count=1;}else this.count++;
    if(candidate===this.chord)this.supportedAt=now;
    const seventh=candidate.includes('7'),hold=candidate==='N'?350:seventh?1050:700;
    const required=candidate==='N'?2:seventh?4:3;
    if(candidate!=='?'&&this.count>=required&&now-this.since>=hold){this.chord=candidate;this.supportedAt=now;}
    // Unclear/changing evidence must not leave an old chord on screen forever.
    if(this.chord!=='N'&&this.supportedAt!==null&&now-this.supportedAt>=1400)this.chord='N';
    return {chord:this.chord,pending:candidate!==this.chord,weak:!reliable};
  }
}
