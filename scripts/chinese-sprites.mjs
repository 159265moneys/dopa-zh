import fs from 'node:fs/promises';
import sharp from 'sharp';
await fs.mkdir('assets/chinese',{recursive:true});
const ink='#21103b';
const svg=(width,height,body)=>`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;
const save=(name,width,height,body)=>sharp(Buffer.from(svg(width,height,body))).png().toFile(`assets/chinese/${name}.png`);
function lettering(text,width,height,size) {
  const attr=`x="${width/2}" y="${height*.7}" text-anchor="middle" font-family="Hiragino Sans,Hiragino Sans GB,Arial Black,sans-serif" font-size="${size}" font-weight="900" font-style="italic" stroke-linejoin="round" paint-order="stroke"`;
  return `<defs><linearGradient id="gold" x2="0" y2="1"><stop stop-color="#fffbb0"/><stop offset=".48" stop-color="#ffdf45"/><stop offset="1" stop-color="#ff8155"/></linearGradient></defs><g transform="rotate(-4 ${width/2} ${height/2})"><text ${attr} transform="translate(0 10)" fill="${ink}" stroke="${ink}" stroke-width="25">${text}</text><text ${attr} fill="url(#gold)" stroke="#fff9e7" stroke-width="15">${text}</text><text ${attr} fill="url(#gold)" stroke="${ink}" stroke-width="5">${text}</text></g>`;
}
await save('logo',700,220,lettering('ドパ中文',700,220,137));
await save('dragon-rush',700,220,lettering('金龍 RUSH!',700,220,105));
await save('panda-shot',700,220,lettering('PANDA SHOT',700,220,82));
await save('lantern',180,300,`<path d="M90 8v38" stroke="${ink}" stroke-width="10"/><path d="M90 8v38" stroke="#ffdf45" stroke-width="4"/><ellipse cx="90" cy="135" rx="72" ry="91" fill="#ff536e" stroke="${ink}" stroke-width="9"/><path d="M69 49C34 83 35 175 69 222M111 49c35 34 34 126 0 173" fill="none" stroke="#bb2856" stroke-width="7"/><ellipse cx="90" cy="135" rx="22" ry="87" fill="#ff8b74"/><path d="M48 47h84v22H48zm0 150h84v22H48z" fill="#ffdc45" stroke="${ink}" stroke-width="8" stroke-linejoin="round"/><path d="M89 221v63m-13-62-3 51m29-51 5 51" stroke="#ffcc40" stroke-width="9" stroke-linecap="round"/><path d="M85 102h11v67H85" fill="#fff2bc"/>`);
await save('jade-cloud',320,150,`<path d="M38 122C4 120 2 72 38 67c-2-42 52-55 73-25 32-41 94-12 87 29 33-21 72-8 77 17 47-5 48 38 8 38Z" fill="#57dfbf" stroke="${ink}" stroke-width="10" stroke-linejoin="round"/><path d="M52 101c-20-19 12-42 30-23 11-33 48-28 54-1 25-18 60-4 53 19 21-12 43-3 43 12" fill="none" stroke="#b3ffde" stroke-width="10" stroke-linecap="round"/><path d="M63 128h177" stroke="#178d94" stroke-width="10" stroke-linecap="round"/>`);
await save('gold-ingot',280,180,`<path d="m16 37 66 16c28-30 88-30 117 0l65-16-38 103c-30 36-145 36-175 0Z" fill="#ffbd31" stroke="${ink}" stroke-width="10" stroke-linejoin="round"/><path d="m16 37 45 89c54 24 114 24 158 0l45-89c-18 36-62 48-75 33-18-29-81-29-101 0C67 89 35 67 16 37Z" fill="#ffe67b" stroke="${ink}" stroke-width="8" stroke-linejoin="round"/><ellipse cx="140" cy="67" rx="50" ry="24" fill="#ffcf3b" stroke="${ink}" stroke-width="7"/><path d="m62 131 26 13m18 6 21 2" stroke="#fff6b6" stroke-width="9" stroke-linecap="round"/>`);
await save('fortune-coin',180,180,`<circle cx="90" cy="90" r="77" fill="#ffcf37" stroke="${ink}" stroke-width="10"/><circle cx="90" cy="90" r="61" fill="none" stroke="#ffeeb3" stroke-width="8"/><rect x="63" y="63" width="54" height="54" rx="7" fill="#4c255e" stroke="${ink}" stroke-width="8"/><path d="M34 56a66 66 0 0 1 38-29" fill="none" stroke="white" stroke-width="9" stroke-linecap="round"/>`);
console.log('Created seven original Chinese arcade label/decoration sprites.');
