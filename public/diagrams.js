import {setText, setAttributeText} from './i18n.js';
import {NOTES, chordNotes, guitarShape} from './music.js';
const ns = 'http://www.w3.org/2000/svg';
function svgElement(name, attrs = {}, text) {
  const el = document.createElementNS(ns,name);
  for (const [key,value] of Object.entries(attrs)) setAttributeText(el,key,value);
  if (text !== undefined) setText(el,text);
  return el;
}
export function diagram(chord, instrument) {
  const svg = svgElement('svg',{viewBox:instrument === 'guitar' ? '0 0 160 170' : '0 0 280 150',role:'img','aria-label':`Diagram ${instrument === 'guitar' ? 'gitar' : 'piano'} ${chord}`});
  if (chord === 'N' || chord === '—') {
    svg.append(svgElement('text',{x:80,y:85,fill:'#a0b1b9','text-anchor':'middle','font-size':12},'Tidak ada chord'));
    return svg;
  }
  if (instrument === 'guitar') {
    const shape = guitarShape(chord);
    if (!shape) return svg;
    for (let i=0;i<6;i++) svg.append(svgElement('line',{x1:35+i*18,x2:35+i*18,y1:35,y2:145,stroke:'#718b92','stroke-width':1}));
    for (let i=0;i<6;i++) svg.append(svgElement('line',{x1:35,x2:125,y1:35+i*22,y2:35+i*22,stroke:'#718b92','stroke-width':i===0&&shape.base===1?3:1}));
    if (shape.base>1) svg.append(svgElement('text',{x:14,y:51,fill:'#a0b1b9','font-size':11},`${shape.base}`));
    if (shape.barre) svg.append(svgElement('rect',{x:28,y:39,width:104,height:14,rx:7,fill:'#87d9c3',opacity:.65}));
    shape.frets.forEach((fret,string) => {
      const x=35+string*18;
      if (fret<=0) svg.append(svgElement('text',{x,y:23,fill:'#a0b1b9','text-anchor':'middle','font-size':13},fret===0?'○':'×'));
      else svg.append(svgElement('circle',{cx:x,cy:46+(fret-shape.base)*22,r:6,fill:'#87d9c3'}));
    });
    ['E','A','D','G','B','e'].forEach((label,i)=>svg.append(svgElement('text',{x:35+i*18,y:164,fill:'#a0b1b9','text-anchor':'middle','font-size':10},label)));
  } else {
    const active=chordNotes(chord), whites=[0,2,4,5,7,9,11];
    whites.forEach((note,i)=>{
      svg.append(svgElement('rect',{x:9+i*37,y:20,width:35,height:106,rx:3,fill:active.includes(note)?'#87d9c3':'#e4ebed',stroke:'#53656b'}));
      svg.append(svgElement('text',{x:26+i*37,y:114,fill:'#17322c','text-anchor':'middle','font-size':10},NOTES[note]));
    });
    [[1,0],[3,1],[6,3],[8,4],[10,5]].forEach(([note,i])=>svg.append(svgElement('rect',{x:33+i*37,y:20,width:23,height:65,rx:2,fill:active.includes(note)?'#409d86':'#142027',stroke:'#142027'})));
  }
  return svg;
}
