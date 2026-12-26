import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const output=process.argv[2];
const startup=process.argv[3]==='windows'?readFileSync('windows/start.js','utf8'):'';
const read=file=>readFileSync(join('flight',file),'utf8');
const sprites=read('art.svg');
const island=Buffer.from(read('island.svg')).toString('base64');
const page=read('index.html')
  .replace('<link rel="stylesheet" href="/flight/style.css">',()=>'<style>'+read('style.css')+'</style>')
  .replace('<script src="/flight/play.js" defer></script>','')
  .replace('<script src="/flight/manage.js" defer></script>','')
  .replace('/flight/island.svg','data:image/svg+xml;base64,'+island)
  .replace('<body>',()=>'<body>'+sprites.replace('<svg ','<svg style="position:absolute;width:0;height:0" '))
  .replace('</body>',()=>'<script>'+startup+'\n'+read('play.js')+'\n'+read('manage.js')+'</script></body>')
  .replaceAll('/flight/art.svg#','#');
if(page.includes('/flight/')) throw Error('Unbundled resource in desktop game');
writeFileSync(join(output,'board.html'),page);

const plane=sprites.match(/<symbol id="plane"[^>]*>([\s\S]*?)<\/symbol>/)[1];
writeFileSync(join(output,'Pilot.svg'),`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 100 100">
  <defs><linearGradient id="sea" x2=".3" y2="1">
    <stop stop-color="#66e8ff"/><stop offset="1" stop-color="#0868da"/>
  </linearGradient></defs>
  <rect x="6" y="6" width="88" height="88" rx="20" fill="url(#sea)"/>
  <path fill="white" opacity=".8" d="M7 38 Q9 30 17 30 Q24 14 36 30 Q43 29 45 38Z M61 75Q62 68 69 68 Q78 56 85 68 Q91 68 92 75Z"/>
  <path stroke="white" stroke-width="2.8" stroke-linecap="round" d="M16 84l14-14M17 73l8-8M26 84l8-8"/>
  <g transform="translate(1 0) scale(.98)">${plane}</g>
</svg>`);
