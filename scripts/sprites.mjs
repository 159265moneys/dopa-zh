import fs from 'node:fs/promises';
import sharp from 'sharp';
await fs.mkdir('assets/sprites',{recursive:true});
const ink = '#21103b';
const palette = [ ['#fffbb0','#ffc337','#ff6647'], ['#c9ffff','#39e7ff','#7872ff'], ['#ffffff','#cbdded','#8f9edc'], ['#fffbc1','#ffe43f','#ff8f28'], ['#fff470','#ff60dc','#6fffea'] ];
const svg = (w,h,body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const write = async (name,w,h,body) => sharp(Buffer.from(svg(w,h,body))).png().toFile(`assets/sprites/${name}.png`);
function textArt(text,w,h,colors,size=100,tilt=-4) {
  const grad = `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${colors[0]}"/><stop offset=".48" stop-color="${colors[1]}"/><stop offset="1" stop-color="${colors[2]}"/></linearGradient></defs>`;
  const common = `x="${w/2}" y="${h*.7}" text-anchor="middle" font-family="Hiragino Sans,Arial Black,Arial,sans-serif" font-size="${size}" font-weight="900" font-style="italic" stroke-linejoin="round" paint-order="stroke"`;
  return grad + `<g transform="rotate(${tilt} ${w/2} ${h/2})"><text ${common} transform="translate(0 9)" fill="${ink}" stroke="${ink}" stroke-width="23">${text}</text><text ${common} fill="url(#g)" stroke="white" stroke-width="13">${text}</text><text ${common} fill="url(#g)" stroke="${ink}" stroke-width="5">${text}</text></g>`;
}
for(let i=0;i<5;i++) {
  await write(`combo-${i}`,600,170,textArt('COMBO!',600,170,palette[i],106));
  await write(`plus-${i}`,140,150,textArt('+',140,150,palette[i],110,0));
  await write(`rush-${i}`,690,215,textArt(i===4?'虹 RUSH!!':'確変 RUSH!',690,215,palette[i],108));
  await write(`digits-${i}`,1000,150,`<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${palette[i][0]}"/><stop offset="1" stop-color="${palette[i][1]}"/></linearGradient></defs>`+Array.from({length:10},(_,n)=>`<text x="${n*100+50}" y="119" text-anchor="middle" font-family="Arial Black,Arial" font-size="126" font-weight="900" font-style="italic" fill="url(#g)" stroke="${ink}" stroke-width="8" paint-order="stroke">${n}</text>`).join(''));
}
for(const [name,text,colors,size] of [
 ['logo','ドパTOEIC',palette[0],108],['nice','NICE!!',palette[0],120],['perfect','PERFECT!!',palette[4],95],
 ['miss','MISS…',['#c9c3dd','#9892aa','#716982'],120],['go','GO!!',palette[0],150],
 ['continue','継 続!!',palette[3],130],['rush-end','RUSH END',['#fff','#cec4e3','#81728d'],94],
 ['silver','SILVER SHOT',palette[2],80],['gold','GOLD SHOT',palette[3],90],
 ['rainbow','虹色 SHOT!!',palette[4],94],['finish','TIME UP!',palette[1],110],
 ['result','RESULT!',palette[0],114],['ready','READY?',palette[1],115],
 ['jackpot','JACKPOT!!',palette[3],97],['chance','CHANCE!',palette[0],110],
 ['new-best','NEW BEST!',palette[4],92],['word-rush','WORD RUSH',palette[4],84],
]) await write(name,700,220,textArt(text,700,220,colors,size));
await write('burst',600,600,`<path d="M300 8 347 135 450 41 435 188 580 153 489 269 598 347 450 372 484 526 359 447 300 597 246 453 112 542 147 383 5 350 118 274 17 155 168 182 148 38 253 137Z" fill="#ffdb45" stroke="${ink}" stroke-width="10"/><path d="M300 77 330 198 427 120 400 239 520 219 422 294 520 363 397 357 422 479 330 403 300 520 274 405 176 487 198 365 79 367 177 299 78 224 199 242 178 123 268 202Z" fill="#ff8747"/>`);
await write('star',100,100,`<path d="m50 5 13 28 31 5-23 23 5 33-26-16-29 16 6-33L5 38l32-5Z" fill="#ffdf3e" stroke="${ink}" stroke-width="6"/>`);
await write('spark',100,100,`<path d="m50 2 11 35 37 13-37 11-11 37-13-37L2 50l35-13Z" fill="#fffde2" stroke="#ffdb45" stroke-width="4"/>`);
await write('lightning',130,280,`<path d="M60 6h58L83 111h40L14 272l27-119H7Z" fill="#8cfff2" stroke="${ink}" stroke-width="9"/><path d="m64 28 30 0-34 108H83L41 206l16-77H35Z" fill="white"/>`);
await write('ring',300,300,`<circle cx="150" cy="150" r="125" fill="none" stroke="${ink}" stroke-width="28"/><circle cx="150" cy="150" r="125" fill="none" stroke="#fff47f" stroke-width="17" stroke-dasharray="80 15 15 15"/><circle cx="150" cy="150" r="96" fill="none" stroke="#ff5cc8" stroke-width="7" stroke-dasharray="28 14"/>`);
await write('impact',240,240,`<path d="m122 5 21 69 63-37-36 68 65 23-69 19 38 61-64-31-20 59-22-65-64 32 36-65-63-18 66-23-34-61 64 39Z" fill="white" stroke="#ffbf34" stroke-width="8"/><circle cx="120" cy="120" r="33" fill="#ff7656"/>`);
await write('bullet',120,50,`<path d="M10 10h75q50 15 0 30H10Z" fill="#fff6b2" stroke="#ffbc30" stroke-width="6"/><path d="M0 25h78" stroke="white" stroke-width="8"/>`);
await write('crosshair',100,100,`<circle cx="50" cy="50" r="27" fill="none" stroke="#fff" stroke-width="5"/><path d="M50 5v25m0 40v25M5 50h25m40 0h25" stroke="#ffdf45" stroke-width="7"/>`);
await write('heart',100,100,`<path d="M50 88 12 49C-10 12 38-5 50 24 64-5 111 12 88 49Z" fill="#ff548b" stroke="${ink}" stroke-width="7"/>`);
await write('minus',140,150,textArt('−',140,150,['#ddd6e5','#b2a8bf','#8c7e9b'],100,0));
await write('crown',160,120,`<path d="m20 25 40 31 20-45 21 45 40-31-15 77H35Z" fill="#ffe842" stroke="${ink}" stroke-width="8"/><path d="M40 83h80" stroke="#ff8747" stroke-width="9"/><circle cx="80" cy="69" r="12" fill="#ff548b"/>`);
const icon = svg(512,512,`<rect width="512" height="512" rx="110" fill="${ink}"/><circle cx="256" cy="256" r="187" fill="#ffdc43"/><path d="m284 82-132 207h86l-15 142 147-226h-96Z" fill="#ff5a9b" stroke="${ink}" stroke-width="18"/><path d="m67 111 16 24 26 9-25 15-8 29-15-23-28-7 22-20Z" fill="#55e3e1"/>`);
for (const s of [192,512,180]) await sharp(Buffer.from(icon)).resize(s,s).png().toFile(`assets/icon-${s}.png`);
console.log('Created 41 original cartoon sprite assets and app icons.');
