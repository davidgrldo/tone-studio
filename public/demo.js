// Generates a real WAV, then the ordinary upload pipeline analyzes it.
export function demoWav() {
  const rate = 22050, seconds = 16, length = rate*seconds;
  const buffer = new ArrayBuffer(44 + length*2), view = new DataView(buffer);
  const text = (at,s) => [...s].forEach((c,i) => view.setUint8(at+i,c.charCodeAt(0)));
  text(0,'RIFF'); view.setUint32(4,36+length*2,true); text(8,'WAVE'); text(12,'fmt ');
  view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate*2,true); view.setUint16(32,2,true); view.setUint16(34,16,true);
  text(36,'data'); view.setUint32(40,length*2,true);
  const progression = [[48,52,55], [55,59,62], [57,60,64], [53,57,60]];
  for (let i=0;i<length;i++) {
    const time=i/rate, local=time%4;
    const envelope=Math.min(1,local/.03,(4-local)/.15)*.8;
    let value=0;
    for (const note of progression[Math.floor(time/4)]) {
      const hz=440*2**((note-69)/12);
      value += Math.sin(2*Math.PI*hz*time)*.2 + Math.sin(4*Math.PI*hz*time)*.045;
    }
    view.setInt16(44+i*2,Math.round(value*envelope*32767),true);
  }
  return new Blob([buffer], {type:'audio/wav'});
}
